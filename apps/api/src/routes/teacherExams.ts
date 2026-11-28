import { Router, type Response } from "express";
import type { Prisma } from "@prisma/client";
import {
  AuditAction,
  ExamStatus,
  createExamSchema,
  createQuestionSchema,
  gradeAttemptQuestionSchema,
  importQuestionsSchema,
  isSubjectiveQuestionType,
  publishExamResultsSchema,
  reorderQuestionsSchema,
  teacherExamsQuerySchema,
  teacherRequestRetakeReviewSchema,
  updateExamGradingPolicySchema,
  updateExamSchema,
  updateQuestionSchema,
  validateQuestionIntegrity,
  type ApiSuccessResponse,
  type ExamAttemptSummaryDto,
  type ExamDetailDto,
  type ExamRetakeReviewRequestDto,
  type ExamSummaryDto,
  type PaginatedResult,
  type QuestionDto,
  type QuestionImportResultDto,
  type QuestionType,
  type TeacherStudentAttemptOverviewDto,
} from "@pariksha/shared";
import { writeAuditLog } from "../lib/audit.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { getPrismaClient } from "../lib/prisma.js";
import { requireAuth, requireCsrf, requireRoles } from "../middleware/auth.js";
import { validateBody, validateQuery } from "../middleware/errorAndValidation.js";
import {
  deriveDefaultRetakePolicyForExam,
  getRetakeAuthorizationStatus,
} from "../services/examEligibility.js";
import {
  exportExamResultsCsv,
  exportExamResultsPdf,
  getAttemptGradingDetail,
  getExamAnalytics,
  getExamGradingOverview,
  getTeacherCourseAnalytics,
  gradeAttemptQuestion,
  publishExamResults,
  recalculateAllExamResults,
} from "../services/examGrading.js";
import {
  isValidUuid,
  recalculateExamTotalMarks,
  toExamAttemptSummaryDto,
  toExamDetailDto,
  toExamRetakeReviewRequestDto,
  toExamSummaryDto,
  toIntegrityEventDto,
  toQuestionDto,
} from "../services/examSerialization.js";
import {
  QUESTION_CSV_TEMPLATE,
  QUESTION_JSON_TEMPLATE,
  exportQuestionsToCsv,
  exportQuestionsToJson,
  parseAndValidateQuestionsImport,
} from "../services/questionImportExport.js";

function sendSuccess<T>(res: Response, data: T, status = 200): void {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    data,
    requestId: res.locals.requestId as string | undefined,
  };
  res.status(status).json(payload);
}

const EDITABLE_EXAM_STATUSES = new Set<string>([ExamStatus.DRAFT, ExamStatus.REJECTED]);

const ADMIN_ONLY_RETAKE_FIELDS = [
  "allowRetakeAfterManualSubmit",
  "allowRetakeAfterExpiration",
  "allowRetakeAfterViolation",
  "allowRetakeAfterTermination",
  "requireAdminRetakeAuthorization",
  "retakeCooldownMinutes",
] as const;

function assertNoTeacherRetakeOverride(rawBody: unknown): void {
  if (!rawBody || typeof rawBody !== "object") return;
  const record = rawBody as Record<string, unknown>;
  for (const field of ADMIN_ONLY_RETAKE_FIELDS) {
    if (field in record) {
      throw forbidden(
        `Teachers cannot override institutional retake policy field "${field}" without administrator authorization.`,
        "TEACHER_RETAKE_OVERRIDE_FORBIDDEN",
      );
    }
  }
}

export function createTeacherExamsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireRoles("TEACHER"));

  async function loadOwnedExamOrThrow(rawExamId: string | undefined, teacherId: string) {
    if (!isValidUuid(rawExamId)) {
      throw badRequest("Invalid exam identifier", "INVALID_ID");
    }
    const prisma = getPrismaClient();
    const exam = await prisma.exam.findUnique({
      where: { id: rawExamId },
      include: {
        course: {
          select: {
            id: true,
            code: true,
            title: true,
            teacherId: true,
            isActive: true,
            teacher: { select: { id: true, fullName: true } },
          },
        },
        questions: {
          orderBy: { orderIndex: "asc" },
          include: { options: { orderBy: { orderIndex: "asc" } } },
        },
        proctoringPolicy: true,
        _count: { select: { attempts: true } },
      },
    });
    if (!exam) {
      throw notFound("Examination not found", "EXAM_NOT_FOUND");
    }
    if (exam.course.teacherId !== teacherId) {
      throw forbidden("You are not assigned to this course", "EXAM_ACCESS_DENIED");
    }
    return exam;
  }

  async function loadExamCounts(examId: string) {
    const prisma = getPrismaClient();
    const [attemptCount, activeAttemptCount, submissionCount] = await Promise.all([
      prisma.examAttempt.count({ where: { examId } }),
      prisma.examAttempt.count({
        where: { examId, status: { in: ["IN_PROGRESS", "PAUSED"] } },
      }),
      prisma.examSubmission.count({ where: { examId } }),
    ]);
    return { attemptCount, activeAttemptCount, submissionCount };
  }

  function assertExamEditable(exam: { status: string; _count: { attempts: number } }) {
    if (!EDITABLE_EXAM_STATUSES.has(exam.status)) {
      throw conflict(
        `Examination cannot be edited while in ${exam.status} status`,
        "EXAM_NOT_EDITABLE",
      );
    }
    if (exam._count.attempts > 0) {
      throw conflict(
        "Examination structure cannot be modified after student attempts exist",
        "EXAM_HAS_ATTEMPTS",
      );
    }
  }

  router.get("/analytics", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const analytics = await getTeacherCourseAnalytics(user.id);
      sendSuccess(res, analytics);
    } catch (error) {
      next(error);
    }
  });

  router.get("/templates/:format", (req, res, next) => {
    try {
      const format = String(req.params.format ?? "").toLowerCase();
      if (format === "csv") {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="questions-template.csv"');
        res.setHeader("Cache-Control", "no-store");
        res.status(200).send(QUESTION_CSV_TEMPLATE);
        return;
      }
      if (format === "json") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="questions-template.json"');
        res.setHeader("Cache-Control", "no-store");
        res.status(200).send(QUESTION_JSON_TEMPLATE);
        return;
      }
      throw badRequest("Template format must be csv or json", "INVALID_FORMAT");
    } catch (error) {
      next(error);
    }
  });

  router.get("/", validateQuery(teacherExamsQuerySchema), async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const query = res.locals.validatedQuery as {
        page: number;
        pageSize: number;
        search?: string;
        courseId?: string;
        status?: ExamStatus;
      };
      const prisma = getPrismaClient();

      const where: Prisma.ExamWhereInput = {
        course: { teacherId: user.id },
        ...(query.courseId ? { courseId: query.courseId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.search
          ? {
              OR: [
                { title: { contains: query.search, mode: "insensitive" } },
                { course: { code: { contains: query.search, mode: "insensitive" } } },
                { course: { title: { contains: query.search, mode: "insensitive" } } },
              ],
            }
          : {}),
      };

      const [total, exams] = await Promise.all([
        prisma.exam.count({ where }),
        prisma.exam.findMany({
          where,
          orderBy: [{ updatedAt: "desc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: {
            course: {
              select: {
                id: true,
                code: true,
                title: true,
                teacher: { select: { id: true, fullName: true } },
              },
            },
            _count: { select: { questions: true, attempts: true } },
          },
        }),
      ]);

      const examIds = exams.map((e) => e.id);
      const [activeGroups, submissionCounts] = examIds.length
        ? await Promise.all([
            prisma.examAttempt.groupBy({
              by: ["examId"],
              where: { examId: { in: examIds }, status: { in: ["IN_PROGRESS", "PAUSED"] } },
              _count: { _all: true },
            }),
            prisma.examSubmission.groupBy({
              by: ["examId"],
              where: { examId: { in: examIds } },
              _count: { _all: true },
            }),
          ])
        : [[], []];

      const activeMap = new Map<string, number>();
      for (const row of activeGroups) activeMap.set(row.examId, row._count._all);
      const submissionMap = new Map<string, number>();
      for (const row of submissionCounts) submissionMap.set(row.examId, row._count._all);

      const items: ExamSummaryDto[] = exams.map((exam) =>
        toExamSummaryDto(exam, {
          questionCount: exam._count.questions,
          attemptCount: exam._count.attempts,
          activeAttemptCount: activeMap.get(exam.id) ?? 0,
          submissionCount: submissionMap.get(exam.id) ?? 0,
        }),
      );

      const result: PaginatedResult<ExamSummaryDto> = {
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      };
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/",
    requireCsrf,
    (req, _res, next) => {
      try {
        assertNoTeacherRetakeOverride(req.body);
        next();
      } catch (err) {
        next(err);
      }
    },
    validateBody(createExamSchema),
    async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const body = req.body as {
        courseId: string;
        title: string;
        description?: string | null;
        instructions?: string | null;
        passingMarks: number;
        durationMinutes: number;
        windowStart: string;
        windowEnd: string;
        maxAttempts: number;
        isPracticeExam?: boolean;
        shuffleQuestions: boolean;
        shuffleOptions: boolean;
      };
      const prisma = getPrismaClient();

      const course = await prisma.course.findUnique({ where: { id: body.courseId } });
      if (!course) {
        throw notFound("Course not found", "COURSE_NOT_FOUND");
      }
      if (course.teacherId !== user.id) {
        throw forbidden("You may only create exams for courses assigned to you", "COURSE_FORBIDDEN");
      }
      if (!course.isActive) {
        throw conflict("Cannot create an exam in an archived course", "COURSE_ARCHIVED");
      }

      const defaultPolicy = await prisma.proctoringPolicy.findFirst({
        where: { isInstitutionalDefault: true, examId: null },
      });

      const derivedRetake = deriveDefaultRetakePolicyForExam({
        maxAttempts: body.maxAttempts,
        isPracticeExam: body.isPracticeExam,
      });

      const created = await prisma.$transaction(async (tx) => {
        const exam = await tx.exam.create({
          data: {
            courseId: body.courseId,
            createdById: user.id,
            title: body.title,
            description: body.description ?? null,
            instructions: body.instructions ?? null,
            status: ExamStatus.DRAFT,
            totalMarks: 0,
            passingMarks: body.passingMarks,
            durationMinutes: body.durationMinutes,
            windowStart: new Date(body.windowStart),
            windowEnd: new Date(body.windowEnd),
            maxAttempts: body.maxAttempts,
            ...derivedRetake,
            shuffleQuestions: body.shuffleQuestions,
            shuffleOptions: body.shuffleOptions,
            isEnabled: true,
            allowUnproctoredDev: false,
            version: 1,
          },
          include: {
            course: {
              select: {
                id: true,
                code: true,
                title: true,
                teacher: { select: { id: true, fullName: true } },
              },
            },
            questions: {
              orderBy: { orderIndex: "asc" },
              include: { options: { orderBy: { orderIndex: "asc" } } },
            },
            proctoringPolicy: true,
          },
        });

        await writeAuditLog(
          {
            actorId: user.id,
            actorRole: user.role,
            action: AuditAction.EXAM_CREATED,
            entityType: "Exam",
            entityId: exam.id,
            ipAddress: req.ip,
            userAgent: req.get("user-agent") ?? null,
            metadata: { courseId: exam.courseId, title: exam.title },
          },
          tx,
        );

        return exam;
      });

      sendSuccess<ExamDetailDto>(
        res,
        toExamDetailDto(created, defaultPolicy, {
          attemptCount: 0,
          activeAttemptCount: 0,
          submissionCount: 0,
        }),
        201,
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const prisma = getPrismaClient();
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const [counts, defaultPolicy] = await Promise.all([
        loadExamCounts(exam.id),
        prisma.proctoringPolicy.findFirst({
          where: { isInstitutionalDefault: true, examId: null },
        }),
      ]);
      sendSuccess(res, toExamDetailDto(exam, defaultPolicy, counts));
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId/preview", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const prisma = getPrismaClient();
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const [counts, defaultPolicy] = await Promise.all([
        loadExamCounts(exam.id),
        prisma.proctoringPolicy.findFirst({
          where: { isInstitutionalDefault: true, examId: null },
        }),
      ]);
      sendSuccess(res, toExamDetailDto(exam, defaultPolicy, counts));
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    "/:examId",
    requireCsrf,
    (req, _res, next) => {
      try {
        assertNoTeacherRetakeOverride(req.body);
        next();
      } catch (err) {
        next(err);
      }
    },
    validateBody(updateExamSchema),
    async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      assertExamEditable(exam);

      const body = req.body as {
        title?: string;
        description?: string | null;
        instructions?: string | null;
        passingMarks?: number;
        durationMinutes?: number;
        windowStart?: string;
        windowEnd?: string;
        maxAttempts?: number;
        isPracticeExam?: boolean;
        shuffleQuestions?: boolean;
        shuffleOptions?: boolean;
      };

      const nextWindowStart = body.windowStart ? new Date(body.windowStart) : exam.windowStart;
      const nextWindowEnd = body.windowEnd ? new Date(body.windowEnd) : exam.windowEnd;
      if (nextWindowEnd <= nextWindowStart) {
        throw badRequest("Availability window end must be after window start", "INVALID_WINDOW");
      }

      const nextMaxAttempts = body.maxAttempts ?? exam.maxAttempts;
      const nextIsPractice = body.isPracticeExam ?? exam.isPracticeExam;
      const derivedDraftRetake =
        body.maxAttempts !== undefined || body.isPracticeExam !== undefined
          ? deriveDefaultRetakePolicyForExam({
              maxAttempts: nextMaxAttempts,
              isPracticeExam: nextIsPractice,
            })
          : null;

      const prisma = getPrismaClient();
      const [updated, counts, defaultPolicy] = await Promise.all([
        prisma.$transaction(async (tx) => {
          const saved = await tx.exam.update({
            where: { id: exam.id },
            data: {
              ...(body.title !== undefined ? { title: body.title } : {}),
              ...(body.description !== undefined ? { description: body.description } : {}),
              ...(body.instructions !== undefined ? { instructions: body.instructions } : {}),
              ...(body.passingMarks !== undefined ? { passingMarks: body.passingMarks } : {}),
              ...(body.durationMinutes !== undefined
                ? { durationMinutes: body.durationMinutes }
                : {}),
              ...(body.windowStart !== undefined ? { windowStart: nextWindowStart } : {}),
              ...(body.windowEnd !== undefined ? { windowEnd: nextWindowEnd } : {}),
              ...(body.maxAttempts !== undefined ? { maxAttempts: body.maxAttempts } : {}),
              ...(derivedDraftRetake ? derivedDraftRetake : {}),
              ...(body.shuffleQuestions !== undefined
                ? { shuffleQuestions: body.shuffleQuestions }
                : {}),
              ...(body.shuffleOptions !== undefined ? { shuffleOptions: body.shuffleOptions } : {}),
            },
            include: {
              course: {
                select: {
                  id: true,
                  code: true,
                  title: true,
                  teacher: { select: { id: true, fullName: true } },
                },
              },
              questions: {
                orderBy: { orderIndex: "asc" },
                include: { options: { orderBy: { orderIndex: "asc" } } },
              },
              proctoringPolicy: true,
            },
          });

          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.EXAM_UPDATED,
              entityType: "Exam",
              entityId: exam.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: { updatedFields: Object.keys(body) },
            },
            tx,
          );

          return saved;
        }),
        loadExamCounts(exam.id),
        prisma.proctoringPolicy.findFirst({
          where: { isInstitutionalDefault: true, examId: null },
        }),
      ]);

      sendSuccess(res, toExamDetailDto(updated, defaultPolicy, counts));
    } catch (error) {
      next(error);
    }
  });

  router.post("/:examId/duplicate", requireCsrf, async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const source = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const prisma = getPrismaClient();
      const defaultPolicy = await prisma.proctoringPolicy.findFirst({
        where: { isInstitutionalDefault: true, examId: null },
      });

      const duplicated = await prisma.$transaction(async (tx) => {
        const created = await tx.exam.create({
          data: {
            courseId: source.courseId,
            createdById: user.id,
            title: `${source.title} (Copy)`.slice(0, 200),
            description: source.description,
            instructions: source.instructions,
            status: ExamStatus.DRAFT,
            totalMarks: source.totalMarks,
            passingMarks: source.passingMarks,
            durationMinutes: source.durationMinutes,
            windowStart: source.windowStart,
            windowEnd: source.windowEnd,
            maxAttempts: source.maxAttempts,
            shuffleQuestions: source.shuffleQuestions,
            shuffleOptions: source.shuffleOptions,
            isEnabled: true,
            allowUnproctoredDev: false,
            version: 1,
          },
        });

        for (const q of source.questions) {
          await tx.question.create({
            data: {
              examId: created.id,
              type: q.type,
              prompt: q.prompt,
              explanation: q.explanation,
              marks: q.marks,
              negativeMarks: q.negativeMarks,
              orderIndex: q.orderIndex,
              isRequired: q.isRequired,
              options: {
                create: q.options.map((o) => ({
                  label: o.label,
                  isCorrect: o.isCorrect,
                  orderIndex: o.orderIndex,
                })),
              },
            },
          });
        }

        await recalculateExamTotalMarks(tx, created.id);

        await writeAuditLog(
          {
            actorId: user.id,
            actorRole: user.role,
            action: AuditAction.EXAM_DUPLICATED,
            entityType: "Exam",
            entityId: created.id,
            ipAddress: req.ip,
            userAgent: req.get("user-agent") ?? null,
            metadata: { sourceExamId: source.id },
          },
          tx,
        );

        return tx.exam.findUniqueOrThrow({
          where: { id: created.id },
          include: {
            course: {
              select: {
                id: true,
                code: true,
                title: true,
                teacher: { select: { id: true, fullName: true } },
              },
            },
            questions: {
              orderBy: { orderIndex: "asc" },
              include: { options: { orderBy: { orderIndex: "asc" } } },
            },
            proctoringPolicy: true,
          },
        });
      });

      sendSuccess(
        res,
        toExamDetailDto(duplicated, defaultPolicy, {
          attemptCount: 0,
          activeAttemptCount: 0,
          submissionCount: 0,
        }),
        201,
      );
    } catch (error) {
      next(error);
    }
  });

  router.post("/:examId/submit-for-approval", requireCsrf, async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      assertExamEditable(exam);

      const totalMarks = Number(exam.totalMarks);
      const passingMarks = Number(exam.passingMarks);

      if (exam.questions.length === 0) {
        throw badRequest(
          "Add at least one question before submitting the exam for approval",
          "EXAM_EMPTY",
        );
      }
      if (totalMarks <= 0) {
        throw badRequest("Total marks must be greater than zero", "INVALID_MARKS");
      }
      if (passingMarks > totalMarks) {
        throw badRequest(
          "Passing marks cannot exceed total exam marks",
          "PASSING_MARKS_EXCEED_TOTAL",
        );
      }
      if (exam.windowEnd <= exam.windowStart) {
        throw badRequest("Exam window end must be after window start", "INVALID_WINDOW");
      }

      const prisma = getPrismaClient();
      const [updated, counts, defaultPolicy] = await Promise.all([
        prisma.$transaction(async (tx) => {
          const saved = await tx.exam.update({
            where: { id: exam.id },
            data: {
              status: ExamStatus.PENDING_APPROVAL,
              submittedForApprovalAt: new Date(),
              rejectionReason: null,
              rejectedAt: null,
            },
            include: {
              course: {
                select: {
                  id: true,
                  code: true,
                  title: true,
                  teacher: { select: { id: true, fullName: true } },
                },
              },
              questions: {
                orderBy: { orderIndex: "asc" },
                include: { options: { orderBy: { orderIndex: "asc" } } },
              },
              proctoringPolicy: true,
            },
          });

          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.EXAM_SUBMITTED_FOR_APPROVAL,
              entityType: "Exam",
              entityId: exam.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: { questionCount: exam.questions.length, totalMarks },
            },
            tx,
          );

          return saved;
        }),
        loadExamCounts(exam.id),
        prisma.proctoringPolicy.findFirst({
          where: { isInstitutionalDefault: true, examId: null },
        }),
      ]);

      sendSuccess(res, toExamDetailDto(updated, defaultPolicy, counts));
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId/attempts", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const prisma = getPrismaClient();

      const attempts = await prisma.examAttempt.findMany({
        where: { examId: exam.id },
        orderBy: [{ startedAt: "desc" }],
        include: {
          student: { select: { id: true, fullName: true, email: true, status: true } },
          submission: { select: { receiptCode: true } },
          answers: { select: { selectedOptionIds: true, subjectiveText: true } },
        },
      });

      const items: ExamAttemptSummaryDto[] = attempts.map((a) =>
        toExamAttemptSummaryDto(a, exam.questions.length),
      );
      sendSuccess(res, items);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId/student-attempt-history", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const prisma = getPrismaClient();
      const now = new Date();

      const [enrollments, attempts, retakeAuthorizations, reviewRequests] = await Promise.all([
        prisma.enrollment.findMany({
          where: { courseId: exam.courseId, status: "ACTIVE" },
          orderBy: { enrolledAt: "asc" },
          include: {
            student: { select: { id: true, fullName: true, email: true, status: true } },
          },
        }),
        prisma.examAttempt.findMany({
          where: { examId: exam.id },
          orderBy: [{ attemptNumber: "asc" }],
          include: {
            student: { select: { id: true, fullName: true, email: true, status: true } },
            submission: { select: { receiptCode: true } },
            answers: { select: { selectedOptionIds: true, subjectiveText: true } },
          },
        }),
        prisma.examRetakeAuthorization.findMany({
          where: { examId: exam.id },
          orderBy: { createdAt: "desc" },
        }),
        prisma.examRetakeReviewRequest.findMany({
          where: { examId: exam.id },
          orderBy: { createdAt: "desc" },
          include: {
            student: { select: { fullName: true, email: true } },
            requestedBy: { select: { fullName: true } },
            resolvedBy: { select: { fullName: true } },
          },
        }),
      ]);

      const studentMap = new Map<
        string,
        { id: string; fullName: string; email: string; status: string }
      >();
      for (const enr of enrollments) {
        studentMap.set(enr.student.id, enr.student);
      }
      for (const att of attempts) {
        if (!studentMap.has(att.student.id)) {
          studentMap.set(att.student.id, att.student);
        }
      }

      const attemptsByStudent = new Map<string, typeof attempts>();
      for (const att of attempts) {
        const list = attemptsByStudent.get(att.studentId) ?? [];
        list.push(att);
        attemptsByStudent.set(att.studentId, list);
      }

      const authsByStudent = new Map<string, typeof retakeAuthorizations>();
      for (const auth of retakeAuthorizations) {
        const list = authsByStudent.get(auth.studentId) ?? [];
        list.push(auth);
        authsByStudent.set(auth.studentId, list);
      }

      const pendingReqByStudent = new Map<string, string>();
      for (const reqItem of reviewRequests) {
        if (reqItem.status === "PENDING" && !pendingReqByStudent.has(reqItem.studentId)) {
          pendingReqByStudent.set(reqItem.studentId, reqItem.id);
        }
      }

      const overview: TeacherStudentAttemptOverviewDto[] = Array.from(studentMap.values()).map(
        (stu) => {
          const stuAttempts = attemptsByStudent.get(stu.id) ?? [];
          const stuAuths = authsByStudent.get(stu.id) ?? [];
          const activeAuths = stuAuths.filter(
            (a) => getRetakeAuthorizationStatus(a, now) === "ACTIVE",
          );
          const activeAuthorizedRemaining = activeAuths.reduce(
            (sum, a) => sum + Math.max(0, a.permittedAttempts - a.consumedAttempts),
            0,
          );

          const latest = stuAttempts.length > 0 ? stuAttempts[stuAttempts.length - 1]! : null;
          let finalizedAttempts = 0;
          let activeAttempts = 0;
          let manualSubmissions = 0;
          let automaticSubmissions = 0;
          let expiredSubmissions = 0;
          let terminatedSubmissions = 0;
          let totalViolations = 0;

          for (const a of stuAttempts) {
            totalViolations += a.violationCount;
            if (a.status === "IN_PROGRESS" || a.status === "PAUSED") {
              activeAttempts += 1;
            } else {
              finalizedAttempts += 1;
              if (a.status === "SUBMITTED" || a.finalizationReason === "MANUAL") {
                manualSubmissions += 1;
              } else if (
                a.status === "AUTO_SUBMITTED" ||
                a.finalizationReason === "VIOLATION_THRESHOLD"
              ) {
                automaticSubmissions += 1;
              } else if (
                a.status === "EXPIRED" ||
                a.finalizationReason === "TIMER_EXPIRED"
              ) {
                expiredSubmissions += 1;
              } else if (a.status === "TERMINATED") {
                terminatedSubmissions += 1;
              }
            }
          }

          return {
            student: {
              id: stu.id,
              fullName: stu.fullName,
              email: stu.email,
              status: stu.status as TeacherStudentAttemptOverviewDto["student"]["status"],
            },
            totalAttempts: stuAttempts.length,
            finalizedAttempts,
            activeAttempts,
            manualSubmissions,
            automaticSubmissions,
            expiredSubmissions,
            terminatedSubmissions,
            totalViolations,
            latestAttemptNumber: latest?.attemptNumber ?? null,
            latestStatus: (latest?.status as TeacherStudentAttemptOverviewDto["latestStatus"]) ?? null,
            latestReason:
              (latest?.finalizationReason as TeacherStudentAttemptOverviewDto["latestReason"]) ?? null,
            latestReceiptCode: latest?.submission?.receiptCode ?? null,
            hasActiveRetakeAuthorization: activeAuthorizedRemaining > 0,
            activeAuthorizedRemaining,
            pendingReviewRequestId: pendingReqByStudent.get(stu.id) ?? null,
            attempts: [...stuAttempts]
              .reverse()
              .map((a) => toExamAttemptSummaryDto(a, exam.questions.length)),
          };
        },
      );

      sendSuccess<{
        students: TeacherStudentAttemptOverviewDto[];
        reviewRequests: ExamRetakeReviewRequestDto[];
      }>(res, {
        students: overview,
        reviewRequests: reviewRequests.map(toExamRetakeReviewRequestDto),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:examId/retake-review-requests",
    requireCsrf,
    validateBody(teacherRequestRetakeReviewSchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        const body = req.body as { studentId: string; reason: string };
        const prisma = getPrismaClient();

        const enrollment = await prisma.enrollment.findUnique({
          where: { courseId_studentId: { courseId: exam.courseId, studentId: body.studentId } },
        });
        if (!enrollment || enrollment.status !== "ACTIVE") {
          throw badRequest(
            "Selected candidate must be actively enrolled in this course",
            "STUDENT_NOT_ENROLLED",
          );
        }

        const existingPending = await prisma.examRetakeReviewRequest.findFirst({
          where: {
            examId: exam.id,
            studentId: body.studentId,
            status: "PENDING",
          },
        });
        if (existingPending) {
          throw conflict(
            "A pending administrator retake review request already exists for this student.",
            "REVIEW_REQUEST_ALREADY_PENDING",
          );
        }

        const created = await prisma.$transaction(async (tx) => {
          const record = await tx.examRetakeReviewRequest.create({
            data: {
              examId: exam.id,
              studentId: body.studentId,
              requestedById: user.id,
              reason: body.reason,
              status: "PENDING",
            },
            include: {
              student: { select: { fullName: true, email: true } },
              requestedBy: { select: { fullName: true } },
              resolvedBy: { select: { fullName: true } },
            },
          });

          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.EXAM_RETAKE_REVIEW_REQUESTED,
              entityType: "ExamRetakeReviewRequest",
              entityId: record.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: {
                examId: exam.id,
                studentId: body.studentId,
                reason: body.reason,
              },
            },
            tx,
          );

          return record;
        });

        sendSuccess<ExamRetakeReviewRequestDto>(res, toExamRetakeReviewRequestDto(created), 201);
      } catch (error) {
        next(error);
      }
    },
  );

  // Explicit RBAC defense-in-depth: teachers cannot directly authorize retakes
  router.post("/:examId/retake-authorizations", requireCsrf, (_req, _res, next) => {
    next(
      forbidden(
        "Only institutional administrators may authorize examination retakes.",
        "TEACHER_RETAKE_OVERRIDE_FORBIDDEN",
      ),
    );
  });

  router.post(
    "/:examId/questions",
    requireCsrf,
    validateBody(createQuestionSchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        assertExamEditable(exam);

        const body = req.body as {
          type: QuestionType;
          prompt: string;
          explanation?: string | null;
          marks: number;
          negativeMarks: number;
          isRequired: boolean;
          options: Array<{ label?: string; text: string; isCorrect: boolean }>;
        };

        const prisma = getPrismaClient();
        const result = await prisma.$transaction(async (tx) => {
          const maxOrder = exam.questions.reduce(
            (max, q) => (q.orderIndex > max ? q.orderIndex : max),
            0,
          );

          const question = await tx.question.create({
            data: {
              examId: exam.id,
              type: body.type,
              prompt: body.prompt,
              explanation: body.explanation ?? null,
              marks: body.marks,
              negativeMarks: body.negativeMarks,
              orderIndex: maxOrder + 1,
              isRequired: body.isRequired,
              options: isSubjectiveQuestionType(body.type)
                ? undefined
                : {
                    create: body.options.map((opt, idx) => ({
                      label: opt.text.trim(),
                      isCorrect: opt.isCorrect,
                      orderIndex: idx + 1,
                    })),
                  },
            },
            include: { options: { orderBy: { orderIndex: "asc" } } },
          });

          const examTotalMarks = await recalculateExamTotalMarks(tx, exam.id);

          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.QUESTION_CREATED,
              entityType: "Question",
              entityId: question.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: {
                examId: exam.id,
                type: question.type,
                marks: Number(question.marks),
              },
            },
            tx,
          );

          return { question: toQuestionDto(question), examTotalMarks };
        });

        sendSuccess<{ question: QuestionDto; examTotalMarks: number }>(res, result, 201);
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    "/:examId/questions/reorder",
    requireCsrf,
    validateBody(reorderQuestionsSchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        assertExamEditable(exam);

        const { questionIds } = req.body as { questionIds: string[] };
        const existingIds = new Set(exam.questions.map((q) => q.id));
        const uniqueInput = new Set(questionIds);

        if (
          uniqueInput.size !== existingIds.size ||
          questionIds.length !== existingIds.size ||
          questionIds.some((id) => !existingIds.has(id))
        ) {
          throw badRequest(
            "questionIds must contain every question in the exam exactly once",
            "INVALID_REORDER_LIST",
          );
        }

        const prisma = getPrismaClient();
        const reordered = await prisma.$transaction(async (tx) => {
          // Use temporary high offset first to satisfy @@unique([examId, orderIndex])
          for (let i = 0; i < questionIds.length; i += 1) {
            await tx.question.update({
              where: { id: questionIds[i]! },
              data: { orderIndex: 10000 + i + 1 },
            });
          }
          for (let i = 0; i < questionIds.length; i += 1) {
            await tx.question.update({
              where: { id: questionIds[i]! },
              data: { orderIndex: i + 1 },
            });
          }

          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.QUESTIONS_REORDERED,
              entityType: "Exam",
              entityId: exam.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: { orderCount: questionIds.length },
            },
            tx,
          );

          return tx.question.findMany({
            where: { examId: exam.id },
            orderBy: { orderIndex: "asc" },
            include: { options: { orderBy: { orderIndex: "asc" } } },
          });
        });

        sendSuccess(res, reordered.map(toQuestionDto));
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    "/:examId/questions/:questionId",
    requireCsrf,
    validateBody(updateQuestionSchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        assertExamEditable(exam);

        const questionId = req.params.questionId;
        if (!isValidUuid(questionId)) {
          throw badRequest("Invalid question identifier", "INVALID_ID");
        }

        const existing = exam.questions.find((q) => q.id === questionId);
        if (!existing) {
          throw notFound("Question not found in this exam", "QUESTION_NOT_FOUND");
        }

        const body = req.body as {
          type?: QuestionType;
          prompt?: string;
          explanation?: string | null;
          marks?: number;
          negativeMarks?: number;
          isRequired?: boolean;
          options?: Array<{ label?: string; text: string; isCorrect: boolean }>;
        };

        const nextType = (body.type ?? existing.type) as QuestionType;
        const nextPrompt = body.prompt ?? existing.prompt;
        const nextMarks = body.marks ?? Number(existing.marks);
        const nextNegativeMarks = body.negativeMarks ?? Number(existing.negativeMarks);
        const nextOptions =
          body.options !== undefined
            ? body.options
            : isSubjectiveQuestionType(nextType)
              ? []
              : existing.options.map((o) => ({
                  text: o.label,
                  isCorrect: o.isCorrect,
                }));

        const integrityError = validateQuestionIntegrity({
          type: nextType,
          prompt: nextPrompt,
          marks: nextMarks,
          negativeMarks: nextNegativeMarks,
          options: nextOptions,
        });
        if (integrityError) {
          throw badRequest(integrityError, "INVALID_QUESTION_DEFINITION");
        }

        const prisma = getPrismaClient();
        const result = await prisma.$transaction(async (tx) => {
          if (body.options !== undefined || isSubjectiveQuestionType(nextType)) {
            await tx.questionOption.deleteMany({ where: { questionId: existing.id } });
          }

          const updated = await tx.question.update({
            where: { id: existing.id },
            data: {
              type: nextType,
              prompt: nextPrompt,
              ...(body.explanation !== undefined ? { explanation: body.explanation } : {}),
              marks: nextMarks,
              negativeMarks: nextNegativeMarks,
              ...(body.isRequired !== undefined ? { isRequired: body.isRequired } : {}),
              ...(body.options !== undefined && !isSubjectiveQuestionType(nextType)
                ? {
                    options: {
                      create: nextOptions.map((opt, idx) => ({
                        label: opt.text.trim(),
                        isCorrect: opt.isCorrect,
                        orderIndex: idx + 1,
                      })),
                    },
                  }
                : {}),
            },
            include: { options: { orderBy: { orderIndex: "asc" } } },
          });

          const examTotalMarks = await recalculateExamTotalMarks(tx, exam.id);

          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.QUESTION_UPDATED,
              entityType: "Question",
              entityId: existing.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: { examId: exam.id },
            },
            tx,
          );

          return { question: toQuestionDto(updated), examTotalMarks };
        });

        sendSuccess(res, result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post("/:examId/questions/:questionId/duplicate", requireCsrf, async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      assertExamEditable(exam);

      const questionId = req.params.questionId;
      if (!isValidUuid(questionId)) {
        throw badRequest("Invalid question identifier", "INVALID_ID");
      }
      const source = exam.questions.find((q) => q.id === questionId);
      if (!source) {
        throw notFound("Question not found", "QUESTION_NOT_FOUND");
      }

      const maxOrder = exam.questions.reduce(
        (max, q) => (q.orderIndex > max ? q.orderIndex : max),
        0,
      );

      const prisma = getPrismaClient();
      const result = await prisma.$transaction(async (tx) => {
        const clone = await tx.question.create({
          data: {
            examId: exam.id,
            type: source.type,
            prompt: `${source.prompt} (Copy)`,
            explanation: source.explanation,
            marks: source.marks,
            negativeMarks: source.negativeMarks,
            orderIndex: maxOrder + 1,
            isRequired: source.isRequired,
            options: {
              create: source.options.map((opt) => ({
                label: opt.label,
                isCorrect: opt.isCorrect,
                orderIndex: opt.orderIndex,
              })),
            },
          },
          include: { options: { orderBy: { orderIndex: "asc" } } },
        });

        const examTotalMarks = await recalculateExamTotalMarks(tx, exam.id);

        await writeAuditLog(
          {
            actorId: user.id,
            actorRole: user.role,
            action: AuditAction.QUESTION_CREATED,
            entityType: "Question",
            entityId: clone.id,
            ipAddress: req.ip,
            userAgent: req.get("user-agent") ?? null,
            metadata: { examId: exam.id, duplicatedFrom: source.id },
          },
          tx,
        );

        return { question: toQuestionDto(clone), examTotalMarks };
      });

      sendSuccess(res, result, 201);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:examId/questions/:questionId", requireCsrf, async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      assertExamEditable(exam);

      const questionId = req.params.questionId;
      if (!isValidUuid(questionId)) {
        throw badRequest("Invalid question identifier", "INVALID_ID");
      }
      const existing = exam.questions.find((q) => q.id === questionId);
      if (!existing) {
        throw notFound("Question not found", "QUESTION_NOT_FOUND");
      }

      const prisma = getPrismaClient();
      const examTotalMarks = await prisma.$transaction(async (tx) => {
        await tx.question.delete({ where: { id: questionId } });

        const remaining = await tx.question.findMany({
          where: { examId: exam.id },
          orderBy: { orderIndex: "asc" },
          select: { id: true },
        });
        for (let i = 0; i < remaining.length; i += 1) {
          await tx.question.update({
            where: { id: remaining[i]!.id },
            data: { orderIndex: 10000 + i + 1 },
          });
        }
        for (let i = 0; i < remaining.length; i += 1) {
          await tx.question.update({
            where: { id: remaining[i]!.id },
            data: { orderIndex: i + 1 },
          });
        }

        const total = await recalculateExamTotalMarks(tx, exam.id);

        await writeAuditLog(
          {
            actorId: user.id,
            actorRole: user.role,
            action: AuditAction.QUESTION_DELETED,
            entityType: "Question",
            entityId: questionId,
            ipAddress: req.ip,
            userAgent: req.get("user-agent") ?? null,
            metadata: { examId: exam.id },
          },
          tx,
        );

        return total;
      });

      sendSuccess(res, { deletedQuestionId: questionId, examTotalMarks });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:examId/questions/import",
    requireCsrf,
    validateBody(importQuestionsSchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        const body = req.body as {
          format: "csv" | "json";
          content: string;
          mode: "preview" | "import";
        };

        const { rows, parseError } = parseAndValidateQuestionsImport(body.format, body.content);
        if (parseError) {
          throw badRequest(parseError, "QUESTION_IMPORT_PARSE_ERROR");
        }

        const validCount = rows.filter((r) => r.valid).length;
        const invalidCount = rows.length - validCount;

        if (body.mode === "preview") {
          const previewResult: QuestionImportResultDto = {
            mode: "preview",
            totalRows: rows.length,
            validCount,
            invalidCount,
            importedCount: 0,
            rows,
            examTotalMarks: Number(exam.totalMarks),
          };
          sendSuccess(res, previewResult);
          return;
        }

        assertExamEditable(exam);

        if (invalidCount > 0) {
          throw badRequest(
            `${invalidCount} question row(s) failed validation. Fix all errors before importing.`,
            "QUESTION_IMPORT_VALIDATION_FAILED",
            { rows },
          );
        }

        const prisma = getPrismaClient();
        const examTotalMarks = await prisma.$transaction(async (tx) => {
          let nextOrder = exam.questions.reduce(
            (max, q) => (q.orderIndex > max ? q.orderIndex : max),
            0,
          );

          for (const row of rows) {
            if (!row.question) continue;
            nextOrder += 1;
            const q = row.question;
            await tx.question.create({
              data: {
                examId: exam.id,
                type: q.type,
                prompt: q.prompt,
                explanation: q.explanation,
                marks: q.marks,
                negativeMarks: q.negativeMarks,
                orderIndex: nextOrder,
                isRequired: q.isRequired,
                options:
                  q.options.length > 0
                    ? {
                        create: q.options.map((opt, idx) => ({
                          label: opt.text,
                          isCorrect: opt.isCorrect,
                          orderIndex: idx + 1,
                        })),
                      }
                    : undefined,
              },
            });
          }

          const total = await recalculateExamTotalMarks(tx, exam.id);

          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.QUESTIONS_IMPORTED,
              entityType: "Exam",
              entityId: exam.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: { format: body.format, importedCount: validCount },
            },
            tx,
          );

          return total;
        });

        const result: QuestionImportResultDto = {
          mode: "import",
          totalRows: rows.length,
          validCount,
          invalidCount: 0,
          importedCount: validCount,
          rows,
          examTotalMarks,
        };
        sendSuccess(res, result, 201);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/:examId/questions/export", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const format = String(req.query.format ?? "csv").toLowerCase();
      const questionDtos = exam.questions.map(toQuestionDto);

      res.setHeader("Cache-Control", "no-store");
      if (format === "json") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="exam-${exam.id}-questions.json"`,
        );
        res.status(200).send(exportQuestionsToJson(questionDtos));
        return;
      }

      if (format !== "csv") {
        throw badRequest("Export format must be csv or json", "INVALID_FORMAT");
      }

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="exam-${exam.id}-questions.csv"`,
      );
      res.status(200).send(exportQuestionsToCsv(questionDtos));
    } catch (error) {
      next(error);
    }
  });

  // Phase 5 — Read-only course-scoped integrity timeline for human review
  router.get("/:examId/integrity-events", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const prisma = getPrismaClient();

      const events = await prisma.integrityEvent.findMany({
        where: { examId: exam.id },
        orderBy: { occurredAt: "desc" },
        take: 250,
        include: {
          exam: { select: { title: true, course: { select: { code: true } } } },
          student: { select: { fullName: true, email: true } },
        },
      });
      sendSuccess(res, events.map(toIntegrityEventDto));
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId/attempts/:attemptId/events", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const attemptId = req.params.attemptId;
      if (!isValidUuid(attemptId)) {
        throw badRequest("Invalid attempt identifier", "INVALID_ID");
      }

      const prisma = getPrismaClient();
      const attempt = await prisma.examAttempt.findUnique({
        where: { id: attemptId },
        select: { id: true, examId: true },
      });
      if (!attempt || attempt.examId !== exam.id) {
        throw notFound("Exam attempt not found", "ATTEMPT_NOT_FOUND");
      }

      const events = await prisma.integrityEvent.findMany({
        where: { attemptId },
        orderBy: { occurredAt: "asc" },
        include: {
          exam: { select: { title: true, course: { select: { code: true } } } },
          student: { select: { fullName: true, email: true } },
        },
      });
      sendSuccess(res, events.map(toIntegrityEventDto));
    } catch (error) {
      next(error);
    }
  });

  // Phase 6 — Teacher Subjective Grading, Grade Revisions, Results Publication & Exam Analytics
  router.get("/:examId/grading", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const overview = await getExamGradingOverview(exam.id);
      sendSuccess(res, overview);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId/attempts/:attemptId/grading", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const attemptId = req.params.attemptId;
      if (!isValidUuid(attemptId)) {
        throw badRequest("Invalid attempt identifier", "INVALID_ID");
      }
      const detail = await getAttemptGradingDetail(exam.id, attemptId);
      sendSuccess(res, detail);
    } catch (error) {
      next(error);
    }
  });

  router.put(
    "/:examId/attempts/:attemptId/grades/:questionId",
    requireCsrf,
    validateBody(gradeAttemptQuestionSchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        const { attemptId, questionId } = req.params;
        if (!isValidUuid(attemptId) || !isValidUuid(questionId)) {
          throw badRequest("Invalid identifier", "INVALID_ID");
        }
        await gradeAttemptQuestion({
          examId: exam.id,
          attemptId,
          questionId,
          input: req.body,
          actorId: user.id,
          actorRole: user.role,
          ipAddress: req.ip,
          userAgent: req.get("user-agent") ?? null,
        });
        const updated = await getAttemptGradingDetail(exam.id, attemptId);
        sendSuccess(res, updated);
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    "/:examId/grading-policy",
    requireCsrf,
    validateBody(updateExamGradingPolicySchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        const body = req.body as {
          resultSelectionPolicy?: string;
          partialCreditEnabled?: boolean;
          negativeMarkingEnabled?: boolean;
          allowReview?: boolean;
        };
        const prisma = getPrismaClient();
        await prisma.$transaction(async (tx) => {
          await tx.exam.update({
            where: { id: exam.id },
            data: {
              ...(body.resultSelectionPolicy !== undefined
                ? { resultSelectionPolicy: body.resultSelectionPolicy }
                : {}),
              ...(body.partialCreditEnabled !== undefined
                ? { partialCreditEnabled: body.partialCreditEnabled }
                : {}),
              ...(body.negativeMarkingEnabled !== undefined
                ? { negativeMarkingEnabled: body.negativeMarkingEnabled }
                : {}),
              ...(body.allowReview !== undefined ? { allowReview: body.allowReview } : {}),
            },
          });
          await writeAuditLog(
            {
              actorId: user.id,
              actorRole: user.role,
              action: AuditAction.EXAM_GRADING_POLICY_UPDATED,
              entityType: "Exam",
              entityId: exam.id,
              ipAddress: req.ip,
              userAgent: req.get("user-agent") ?? null,
              metadata: body,
            },
            tx,
          );
        });
        await recalculateAllExamResults({
          examId: exam.id,
          actorId: user.id,
          actorRole: user.role,
          ipAddress: req.ip,
          userAgent: req.get("user-agent") ?? null,
        });
        const overview = await getExamGradingOverview(exam.id);
        sendSuccess(res, overview);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post("/:examId/results/recalculate", requireCsrf, async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      await recalculateAllExamResults({
        examId: exam.id,
        actorId: user.id,
        actorRole: user.role,
        ipAddress: req.ip,
        userAgent: req.get("user-agent") ?? null,
      });
      const overview = await getExamGradingOverview(exam.id);
      sendSuccess(res, overview);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/:examId/results/publish",
    requireCsrf,
    validateBody(publishExamResultsSchema),
    async (req, res, next) => {
      try {
        const user = req.auth!.user;
        const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
        const body = req.body as {
          remarks?: string;
          recalculateFirst?: boolean;
          allowIncomplete?: boolean;
          provisionalReason?: string;
        };
        const result = await publishExamResults({
          examId: exam.id,
          actorId: user.id,
          actorRole: user.role,
          remarks: body.remarks,
          recalculateFirst: body.recalculateFirst,
          allowIncomplete: body.allowIncomplete,
          provisionalReason: body.provisionalReason,
          ipAddress: req.ip,
          userAgent: req.get("user-agent") ?? null,
        });
        sendSuccess(res, result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/:examId/analytics", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const analytics = await getExamAnalytics(exam.id);
      sendSuccess(res, analytics);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:examId/results/export", async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const exam = await loadOwnedExamOrThrow(req.params.examId, user.id);
      const format = String(req.query.format ?? "csv").toLowerCase();

      await writeAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: AuditAction.RESULTS_EXPORTED,
        entityType: "Exam",
        entityId: exam.id,
        ipAddress: req.ip,
        userAgent: req.get("user-agent") ?? null,
        metadata: { format },
      });

      res.setHeader("Cache-Control", "no-store, private, must-revalidate");
      if (format === "pdf") {
        const pdf = await exportExamResultsPdf(exam.id);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="exam-${exam.id}-results.pdf"`,
        );
        res.status(200).send(pdf);
        return;
      }
      if (format !== "csv") {
        throw badRequest("Export format must be csv or pdf", "INVALID_FORMAT");
      }

      const csv = await exportExamResultsCsv(exam.id);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="exam-${exam.id}-results.csv"`,
      );
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
