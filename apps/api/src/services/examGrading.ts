import type { Prisma, UserRole } from "@prisma/client";
import {
  AttemptStatus,
  AuditAction,
  ExamStatus,
  OfficialResultPolicy,
  QuestionType,
  isObjectiveQuestionType,
  isSubjectiveQuestionType,
  type AdminInstitutionalAnalyticsDto,
  type AttemptQuestionGradeItemDto,
  type ExamAnalyticsDto,
  type ExamGradingOverviewDto,
  type ExamGradingStudentRowDto,
  type GradeAttemptQuestionInput,
  type HistoricalGradingBackfillReportDto,
  type StudentPerformanceAnalyticsDto,
  type StudentPublishedResultDetailDto,
  type SubmissionReason,
  type StudentPublishedResultItemDto,
  type StudentResultsDashboardDto,
  type TeacherAttemptGradingDetailDto,
  type TeacherCourseAnalyticsDto,
} from "@pariksha/shared";
import { writeAuditLog } from "../lib/audit.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { generateSimplePdf, sanitizeCsvCell } from "../lib/pdfGenerator.js";
import { getPrismaClient } from "../lib/prisma.js";
import {
  displayLetterForOrder,
  toExamGradingPolicyDto,
  type AnswerKeySnapshotItem,
  type QuestionSnapshotItem,
} from "./examSerialization.js";

const TERMINAL_STATUSES = [
  AttemptStatus.SUBMITTED,
  AttemptStatus.AUTO_SUBMITTED,
  AttemptStatus.EXPIRED,
  AttemptStatus.TERMINATED,
] as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface ObjectiveGradeCalculation {
  awardedMarks: number;
  reason: string;
}

export function calculateObjectiveQuestionScore(params: {
  type: QuestionType;
  maxMarks: number;
  negativeMarks: number;
  correctOptionIds: string[];
  selectedOptionIds: string[];
  partialCreditEnabled: boolean;
  negativeMarkingEnabled: boolean;
}): ObjectiveGradeCalculation {
  const selected = Array.from(new Set(params.selectedOptionIds));
  if (selected.length === 0) {
    return {
      awardedMarks: 0,
      reason: "Auto-graded: unanswered (0 marks).",
    };
  }

  const correctSet = new Set(params.correctOptionIds);
  const penalty = params.negativeMarkingEnabled ? -Math.abs(params.negativeMarks) : 0;

  if (
    params.type === QuestionType.MULTIPLE_CHOICE ||
    params.type === QuestionType.TRUE_FALSE
  ) {
    const isCorrect = selected.length === 1 && correctSet.has(selected[0]!);
    return {
      awardedMarks: isCorrect ? round2(params.maxMarks) : round2(penalty),
      reason: isCorrect
        ? "Auto-graded: exact objective match."
        : penalty < 0
          ? `Auto-graded: incorrect option (${round2(penalty)} negative marks).`
          : "Auto-graded: incorrect option (0 marks).",
    };
  }

  if (params.type === QuestionType.MULTIPLE_SELECT) {
    const totalCorrect = correctSet.size;
    let selectedCorrect = 0;
    let selectedWrong = 0;
    for (const id of selected) {
      if (correctSet.has(id)) selectedCorrect += 1;
      else selectedWrong += 1;
    }

    if (selectedWrong === 0 && selectedCorrect === totalCorrect && totalCorrect > 0) {
      return {
        awardedMarks: round2(params.maxMarks),
        reason: "Auto-graded: all correct options selected.",
      };
    }

    if (
      params.partialCreditEnabled &&
      selectedWrong === 0 &&
      selectedCorrect > 0 &&
      totalCorrect > 0
    ) {
      const partial = round2((selectedCorrect / totalCorrect) * params.maxMarks);
      return {
        awardedMarks: partial,
        reason: `Auto-graded: partial credit (${selectedCorrect}/${totalCorrect} correct options, no wrong selections).`,
      };
    }

    return {
      awardedMarks: round2(penalty),
      reason:
        penalty < 0
          ? `Auto-graded: incorrect multiple-select response (${round2(penalty)} negative marks).`
          : "Auto-graded: incorrect multiple-select response (0 marks).",
    };
  }

  return {
    awardedMarks: 0,
    reason: "Subjective question requires manual evaluation.",
  };
}

const VALID_QUESTION_TYPES = new Set<string>(Object.values(QuestionType));

/**
 * Strictly parses and validates an attempt's frozen `answerKeySnapshotJson`.
 * Finalized historical attempts MUST NEVER silently fall back to mutable live `Question` rows.
 * Returns `null` when missing, empty, or structurally malformed.
 */
export function parseFrozenAnswerKeySnapshot(rawSnapshot: unknown): AnswerKeySnapshotItem[] | null {
  if (!Array.isArray(rawSnapshot) || rawSnapshot.length === 0) {
    return null;
  }

  const parsed: AnswerKeySnapshotItem[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawSnapshot) {
    if (!raw || typeof raw !== "object") {
      return null;
    }
    const item = raw as Record<string, unknown>;
    const questionId = typeof item.questionId === "string" ? item.questionId.trim() : "";
    const type = typeof item.type === "string" ? item.type : "";
    const marks = Number(item.marks);
    const negativeMarks = item.negativeMarks === undefined ? 0 : Number(item.negativeMarks);

    if (
      !questionId ||
      seenIds.has(questionId) ||
      !VALID_QUESTION_TYPES.has(type) ||
      !Number.isFinite(marks) ||
      marks < 0 ||
      !Number.isFinite(negativeMarks) ||
      negativeMarks < 0
    ) {
      return null;
    }

    if (
      isObjectiveQuestionType(type as QuestionType) &&
      (!Array.isArray(item.correctOptionIds) ||
        item.correctOptionIds.some((id) => typeof id !== "string" || id.trim().length === 0))
    ) {
      return null;
    }

    seenIds.add(questionId);
    parsed.push({
      questionId,
      type: type as QuestionType,
      marks,
      negativeMarks,
      isRequired: Boolean(item.isRequired),
      correctOptionIds: Array.isArray(item.correctOptionIds)
        ? item.correctOptionIds.map((id) => String(id))
        : [],
    });
  }

  return parsed;
}

/**
 * Automatically grades all objective questions for a finalized attempt using ONLY its immutable
 * `answerKeySnapshotJson` and immutable answer snapshot, writes GradeRevision audit rows, and
 * recalculates the student's Result inside the same transaction.
 * Refuses to fall back to live exam questions if the frozen snapshot is missing or malformed.
 */
export async function autoGradeAttemptInsideTx(
  tx: Prisma.TransactionClient,
  attemptId: string,
  actorId: string | null = null,
  options?: {
    actorRole?: UserRole | null;
    allowUpdatePublished?: boolean;
  },
): Promise<{
  gradedCount: number;
  obtainedMarks: number;
  unreliableSnapshot?: boolean;
}> {
  const attempt = await tx.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      answers: true,
      grades: true,
      submission: { select: { snapshotAnswersJson: true } },
      exam: {
        select: {
          id: true,
          partialCreditEnabled: true,
          negativeMarkingEnabled: true,
        },
      },
    },
  });

  if (!attempt) {
    throw notFound("Exam attempt not found", "ATTEMPT_NOT_FOUND");
  }

  const keyItems = parseFrozenAnswerKeySnapshot(attempt.answerKeySnapshotJson);
  if (!keyItems) {
    return {
      gradedCount: 0,
      obtainedMarks: 0,
      unreliableSnapshot: true,
    };
  }

  const snapshotSelectedByQuestion = new Map<string, string[]>();
  if (Array.isArray(attempt.submission?.snapshotAnswersJson)) {
    for (const raw of attempt.submission.snapshotAnswersJson) {
      const entry = raw as { questionId?: unknown; selectedOptionIds?: unknown };
      if (typeof entry.questionId === "string" && Array.isArray(entry.selectedOptionIds)) {
        snapshotSelectedByQuestion.set(entry.questionId, entry.selectedOptionIds.map(String));
      }
    }
  }

  const answerByQuestion = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const existingGradeByQuestion = new Map(attempt.grades.map((g) => [g.questionId, g]));

  let gradedCount = 0;

  for (const keyItem of keyItems) {
    if (!isObjectiveQuestionType(keyItem.type)) continue;

    const existing = existingGradeByQuestion.get(keyItem.questionId);
    // Preserve manual overrides if a teacher/admin already manually graded this question
    if (existing && !existing.isAutoGraded) continue;

    const answer = answerByQuestion.get(keyItem.questionId);
    const snapshotIds = snapshotSelectedByQuestion.get(keyItem.questionId);
    const selectedOptionIds = snapshotIds
      ? snapshotIds
      : answer && Array.isArray(answer.selectedOptionIds)
        ? answer.selectedOptionIds
        : [];

    const calc = calculateObjectiveQuestionScore({
      type: keyItem.type,
      maxMarks: keyItem.marks,
      negativeMarks: keyItem.negativeMarks,
      correctOptionIds: keyItem.correctOptionIds,
      selectedOptionIds,
      partialCreditEnabled: attempt.exam.partialCreditEnabled,
      negativeMarkingEnabled: attempt.exam.negativeMarkingEnabled,
    });

    if (!existing) {
      const created = await tx.grade.create({
        data: {
          attemptId: attempt.id,
          questionId: keyItem.questionId,
          gradedById: actorId,
          awardedMarks: calc.awardedMarks,
          maxMarks: keyItem.marks,
          isAutoGraded: true,
          feedback: calc.reason,
        },
      });
      await tx.gradeRevision.create({
        data: {
          gradeId: created.id,
          attemptId: attempt.id,
          questionId: keyItem.questionId,
          editorId: actorId,
          previousMarks: null,
          newMarks: calc.awardedMarks,
          previousFeedback: null,
          newFeedback: calc.reason,
          isAutoGraded: true,
          reason: calc.reason,
        },
      });
      gradedCount += 1;
    } else if (Number(existing.awardedMarks) !== calc.awardedMarks) {
      const prevMarks = Number(existing.awardedMarks);
      const prevFeedback = existing.feedback;
      await tx.grade.update({
        where: { id: existing.id },
        data: {
          awardedMarks: calc.awardedMarks,
          maxMarks: keyItem.marks,
          feedback: calc.reason,
          gradedAt: new Date(),
        },
      });
      await tx.gradeRevision.create({
        data: {
          gradeId: existing.id,
          attemptId: attempt.id,
          questionId: keyItem.questionId,
          editorId: actorId,
          previousMarks: prevMarks,
          newMarks: calc.awardedMarks,
          previousFeedback: prevFeedback,
          newFeedback: calc.reason,
          isAutoGraded: true,
          reason: "Re-evaluated objective score against policy",
        },
      });
      gradedCount += 1;
    }
  }

  if (gradedCount > 0) {
    await writeAuditLog(
      {
        actorId,
        actorRole: options?.actorRole ?? null,
        action: AuditAction.EXAM_AUTO_GRADED,
        entityType: "ExamAttempt",
        entityId: attempt.id,
        metadata: {
          examId: attempt.examId,
          studentId: attempt.studentId,
          gradedCount,
        },
      },
      tx,
    );
  }

  const calcResult = await recalculateStudentExamResultInsideTx(tx, {
    examId: attempt.examId,
    studentId: attempt.studentId,
    actorId,
    allowUpdatePublished: options?.allowUpdatePublished ?? false,
  });

  return {
    gradedCount,
    obtainedMarks: calcResult ? calcResult.obtainedMarks : 0,
  };
}

function summarizeAttemptScore(params: {
  attempt: {
    id: string;
    attemptNumber: number;
    status: string;
    startedAt: Date;
    submittedAt: Date | null;
    grades: Array<{
      questionId: string;
      awardedMarks: Prisma.Decimal | number;
      isAutoGraded: boolean;
    }>;
  };
  questions: Array<{ id: string; type: string; marks: Prisma.Decimal | number }>;
  totalMarks: number;
}) {
  const gradeMap = new Map(params.attempt.grades.map((g) => [g.questionId, g]));
  let autoGradedMarks = 0;
  let manualGradedMarks = 0;
  let pendingSubjectiveCount = 0;

  for (const q of params.questions) {
    const g = gradeMap.get(q.id);
    if (g) {
      const m = Number(g.awardedMarks);
      if (g.isAutoGraded) autoGradedMarks += m;
      else manualGradedMarks += m;
    } else if (isSubjectiveQuestionType(q.type as QuestionType)) {
      pendingSubjectiveCount += 1;
    }
  }

  const obtainedMarks = round2(Math.max(0, autoGradedMarks + manualGradedMarks));
  const percentage =
    params.totalMarks > 0 ? round2((obtainedMarks / params.totalMarks) * 100) : 0;

  return {
    attemptId: params.attempt.id,
    attemptNumber: params.attempt.attemptNumber,
    obtainedMarks,
    autoGradedMarks: round2(autoGradedMarks),
    manualGradedMarks: round2(manualGradedMarks),
    percentage,
    pendingSubjectiveCount,
  };
}

/**
 * Recalculates the official Result row for (examId, studentId) under exam.resultSelectionPolicy
 * without overwriting any historical ExamAttempt, ExamSubmission, or per-attempt Grade rows.
 */
export async function recalculateStudentExamResultInsideTx(
  tx: Prisma.TransactionClient,
  params: {
    examId: string;
    studentId: string;
    actorId?: string | null;
    allowUpdatePublished?: boolean;
  },
): Promise<{
  resultId: string;
  attemptId: string;
  obtainedMarks: number;
  percentage: number;
  passed: boolean;
} | null> {
  const exam = await tx.exam.findUnique({
    where: { id: params.examId },
    include: {
      questions: { select: { id: true, type: true, marks: true } },
    },
  });
  if (!exam) return null;

  const finalizedAttempts = await tx.examAttempt.findMany({
    where: {
      examId: params.examId,
      studentId: params.studentId,
      status: { in: [...TERMINAL_STATUSES] },
    },
    orderBy: { attemptNumber: "asc" },
    include: {
      grades: true,
    },
  });

  if (finalizedAttempts.length === 0) return null;

  const totalMarks = Number(exam.totalMarks);
  const passingMarks = Number(exam.passingMarks);
  const policy = exam.resultSelectionPolicy as OfficialResultPolicy;

  const summaries: Array<ReturnType<typeof summarizeAttemptScore> & { totalMarks: number }> = [];
  for (const att of finalizedAttempts) {
    const frozenKeys = parseFrozenAnswerKeySnapshot(att.answerKeySnapshotJson);
    if (!frozenKeys) {
      // Never synthesize scores for attempts with missing or malformed frozen answer-key snapshots
      continue;
    }
    const frozenTotalMarks = round2(frozenKeys.reduce((acc, item) => acc + item.marks, 0));
    const effectiveTotal = frozenTotalMarks > 0 ? frozenTotalMarks : totalMarks;
    const summary = summarizeAttemptScore({
      attempt: att,
      questions: frozenKeys.map((k) => ({ id: k.questionId, type: k.type, marks: k.marks })),
      totalMarks: effectiveTotal,
    });
    summaries.push({ ...summary, totalMarks: effectiveTotal });
  }

  if (summaries.length === 0) return null;

  let chosen = summaries[summaries.length - 1]!;
  let obtainedMarks = chosen.obtainedMarks;
  let autoGradedMarks = chosen.autoGradedMarks;
  let manualGradedMarks = chosen.manualGradedMarks;
  let pendingSubjectiveCount = chosen.pendingSubjectiveCount;

  if (policy === OfficialResultPolicy.FIRST_ATTEMPT) {
    chosen = summaries[0]!;
    obtainedMarks = chosen.obtainedMarks;
    autoGradedMarks = chosen.autoGradedMarks;
    manualGradedMarks = chosen.manualGradedMarks;
    pendingSubjectiveCount = chosen.pendingSubjectiveCount;
  } else if (policy === OfficialResultPolicy.LATEST_ATTEMPT) {
    chosen = summaries[summaries.length - 1]!;
    obtainedMarks = chosen.obtainedMarks;
    autoGradedMarks = chosen.autoGradedMarks;
    manualGradedMarks = chosen.manualGradedMarks;
    pendingSubjectiveCount = chosen.pendingSubjectiveCount;
  } else if (policy === OfficialResultPolicy.HIGHEST_SCORE) {
    chosen = summaries.reduce((best, cur) => {
      if (cur.obtainedMarks > best.obtainedMarks) return cur;
      if (cur.obtainedMarks === best.obtainedMarks && cur.attemptNumber > best.attemptNumber) {
        return cur;
      }
      return best;
    }, summaries[0]!);
    obtainedMarks = chosen.obtainedMarks;
    autoGradedMarks = chosen.autoGradedMarks;
    manualGradedMarks = chosen.manualGradedMarks;
    pendingSubjectiveCount = chosen.pendingSubjectiveCount;
  } else if (policy === OfficialResultPolicy.AVERAGE_SCORE) {
    chosen = summaries[summaries.length - 1]!;
    obtainedMarks = round2(
      summaries.reduce((acc, s) => acc + s.obtainedMarks, 0) / summaries.length,
    );
    autoGradedMarks = round2(
      summaries.reduce((acc, s) => acc + s.autoGradedMarks, 0) / summaries.length,
    );
    manualGradedMarks = round2(
      summaries.reduce((acc, s) => acc + s.manualGradedMarks, 0) / summaries.length,
    );
    pendingSubjectiveCount = summaries.reduce((acc, s) => acc + s.pendingSubjectiveCount, 0);
  }

  const effectiveResultTotalMarks =
    policy === OfficialResultPolicy.AVERAGE_SCORE
      ? round2(summaries.reduce((acc, s) => acc + s.totalMarks, 0) / summaries.length)
      : chosen.totalMarks;
  const percentage =
    effectiveResultTotalMarks > 0 ? round2((obtainedMarks / effectiveResultTotalMarks) * 100) : 0;
  const passed = obtainedMarks >= passingMarks;
  const now = new Date();

  const existing = await tx.result.findUnique({
    where: {
      examId_studentId: {
        examId: params.examId,
        studentId: params.studentId,
      },
    },
  });

  // Never allow automatic post-submission recalculation to silently mutate an already-published official result.
  // Published scores can only be updated by explicit authorized teacher/admin actions (correction, policy change, re-publish).
  if (existing && existing.isPublished && !params.allowUpdatePublished) {
    return {
      resultId: existing.id,
      attemptId: existing.attemptId,
      obtainedMarks: Number(existing.obtainedMarks),
      percentage: Number(existing.percentage),
      passed: existing.passed,
    };
  }

  const saved = existing
    ? await tx.result.update({
        where: { id: existing.id },
        data: {
          attemptId: chosen.attemptId,
          obtainedMarks,
          totalMarks: effectiveResultTotalMarks,
          percentage,
          passed,
          selectionPolicy: policy,
          autoGradedMarks,
          manualGradedMarks,
          pendingSubjectiveCount,
          calculatedAt: now,
        },
      })
    : await tx.result.create({
        data: {
          examId: params.examId,
          attemptId: chosen.attemptId,
          studentId: params.studentId,
          obtainedMarks,
          totalMarks: effectiveResultTotalMarks,
          percentage,
          passed,
          selectionPolicy: policy,
          autoGradedMarks,
          manualGradedMarks,
          pendingSubjectiveCount,
          calculatedAt: now,
          isPublished: false,
          publishedAt: null,
          publishedById: null,
        },
      });

  return {
    resultId: saved.id,
    attemptId: saved.attemptId,
    obtainedMarks: Number(saved.obtainedMarks),
    percentage: Number(saved.percentage),
    passed: saved.passed,
  };
}

export async function recalculateAllExamResults(params: {
  examId: string;
  actorId: string;
  actorRole: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const prisma = getPrismaClient();
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    select: { id: true },
  });
  if (!exam) {
    throw notFound("Examination not found", "EXAM_NOT_FOUND");
  }

  const finalizedAttempts = await prisma.examAttempt.findMany({
    where: { examId: params.examId, status: { in: [...TERMINAL_STATUSES] } },
    select: { id: true, studentId: true },
    orderBy: { attemptNumber: "asc" },
  });

  const studentIds = Array.from(new Set(finalizedAttempts.map((a) => a.studentId)));

  await prisma.$transaction(async (tx) => {
    for (const att of finalizedAttempts) {
      await autoGradeAttemptInsideTx(tx, att.id, params.actorId, {
        actorRole: params.actorRole,
        allowUpdatePublished: true,
      });
    }
    for (const studentId of studentIds) {
      await recalculateStudentExamResultInsideTx(tx, {
        examId: params.examId,
        studentId,
        actorId: params.actorId,
        allowUpdatePublished: true,
      });
    }

    await writeAuditLog(
      {
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: AuditAction.EXAM_RESULTS_RECALCULATED,
        entityType: "Exam",
        entityId: params.examId,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        metadata: {
          attemptsProcessed: finalizedAttempts.length,
          studentsUpdated: studentIds.length,
        },
      },
      tx,
    );
  });
}

export async function gradeAttemptQuestion(params: {
  examId: string;
  attemptId: string;
  questionId: string;
  input: GradeAttemptQuestionInput;
  actorId: string;
  actorRole: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    // Row-lock attempt so concurrent grading writes serialize cleanly
    await tx.$queryRaw`
      SELECT id FROM "ExamAttempt" WHERE id = ${params.attemptId}::uuid FOR UPDATE
    `;
    const attempt = await tx.examAttempt.findUnique({
      where: { id: params.attemptId },
      include: {
        exam: {
          select: { id: true, negativeMarkingEnabled: true },
        },
      },
    });
    if (!attempt || attempt.examId !== params.examId) {
      throw notFound("Exam attempt not found", "ATTEMPT_NOT_FOUND");
    }
    if (!(TERMINAL_STATUSES as readonly string[]).includes(attempt.status)) {
      throw conflict(
        "Only finalized attempts can be graded or regraded",
        "ATTEMPT_NOT_FINALIZED",
      );
    }

    const question = await tx.question.findFirst({
      where: { id: params.questionId, examId: params.examId },
    });
    const frozenKeys = parseFrozenAnswerKeySnapshot(attempt.answerKeySnapshotJson);
    const frozenQuestion = frozenKeys?.find((k) => k.questionId === params.questionId);
    if (!question && !frozenQuestion) {
      throw notFound("Question not found in this examination", "QUESTION_NOT_FOUND");
    }

    const maxMarks = frozenQuestion ? frozenQuestion.marks : Number(question!.marks);
    const rawNegMarks = frozenQuestion
      ? frozenQuestion.negativeMarks
      : Number(question!.negativeMarks);
    const minAllowed = attempt.exam.negativeMarkingEnabled ? -Math.abs(rawNegMarks) : 0;
    const awarded = round2(params.input.awardedMarks);

    if (awarded > maxMarks || awarded < minAllowed) {
      throw badRequest(
        `Awarded marks must be between ${minAllowed} and ${maxMarks}`,
        "INVALID_AWARDED_MARKS",
      );
    }

    const existing = await tx.grade.findUnique({
      where: {
        attemptId_questionId: {
          attemptId: attempt.id,
          questionId: params.questionId,
        },
      },
    });

    const reason = params.input.reason?.trim() || "Manual evaluation by instructor";
    const nextFeedback = params.input.feedback ?? null;
    const now = new Date();

    const savedGrade = existing
      ? await tx.grade.update({
          where: { id: existing.id },
          data: {
            awardedMarks: awarded,
            maxMarks,
            isAutoGraded: false,
            feedback: nextFeedback,
            gradedById: params.actorId,
            gradedAt: now,
          },
        })
      : await tx.grade.create({
          data: {
            attemptId: attempt.id,
            questionId: params.questionId,
            awardedMarks: awarded,
            maxMarks,
            isAutoGraded: false,
            feedback: nextFeedback,
            gradedById: params.actorId,
            gradedAt: now,
          },
        });

    await tx.gradeRevision.create({
      data: {
        gradeId: savedGrade.id,
        attemptId: attempt.id,
        questionId: params.questionId,
        editorId: params.actorId,
        previousMarks: existing ? Number(existing.awardedMarks) : null,
        newMarks: awarded,
        previousFeedback: existing ? existing.feedback : null,
        newFeedback: nextFeedback,
        isAutoGraded: false,
        reason,
      },
    });

    await writeAuditLog(
      {
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: AuditAction.EXAM_QUESTION_GRADED,
        entityType: "Grade",
        entityId: savedGrade.id,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        metadata: {
          examId: params.examId,
          attemptId: params.attemptId,
          questionId: params.questionId,
          previousMarks: existing ? Number(existing.awardedMarks) : null,
          newMarks: awarded,
          reason,
        },
      },
      tx,
    );

    await recalculateStudentExamResultInsideTx(tx, {
      examId: attempt.examId,
      studentId: attempt.studentId,
      actorId: params.actorId,
      allowUpdatePublished: true,
    });

    return savedGrade;
  });
}

export async function publishExamResults(params: {
  examId: string;
  actorId: string;
  actorRole: UserRole;
  remarks?: string;
  recalculateFirst?: boolean;
  allowIncomplete?: boolean;
  provisionalReason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  if (params.recalculateFirst !== false) {
    await recalculateAllExamResults({
      examId: params.examId,
      actorId: params.actorId,
      actorRole: params.actorRole,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  }

  const prisma = getPrismaClient();
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const exam = await tx.exam.findUnique({ where: { id: params.examId } });
    if (!exam) {
      throw notFound("Examination not found", "EXAM_NOT_FOUND");
    }

    const finalizedAttempts = await tx.examAttempt.findMany({
      where: { examId: params.examId, status: { in: [...TERMINAL_STATUSES] } },
      select: { id: true, attemptNumber: true, answerKeySnapshotJson: true },
    });

    const unreliableAttempts = finalizedAttempts.filter(
      (att) => parseFrozenAnswerKeySnapshot(att.answerKeySnapshotJson) === null,
    );
    if (unreliableAttempts.length > 0) {
      throw conflict(
        `Cannot publish results because ${unreliableAttempts.length} finalized attempt(s) have missing or malformed frozen answer-key snapshots.`,
        "UNRELIABLE_HISTORICAL_SNAPSHOT",
      );
    }

    const results = await tx.result.findMany({
      where: { examId: params.examId },
    });

    if (results.length === 0) {
      throw conflict(
        "Cannot publish results because no finalized student attempts exist yet.",
        "NO_FINALIZED_RESULTS",
      );
    }

    const pendingResults = results.filter((r) => r.pendingSubjectiveCount > 0);
    const isProvisional = pendingResults.length > 0 && Boolean(params.allowIncomplete);

    if (pendingResults.length > 0 && !params.allowIncomplete) {
      throw conflict(
        `Cannot publish results while ${pendingResults.length} candidate result(s) still have ungraded subjective questions.`,
        "INCOMPLETE_SUBJECTIVE_GRADING",
      );
    }

    if (isProvisional) {
      if (params.actorRole !== "ADMIN") {
        throw forbidden(
          "Provisional publication of incomplete subjective results requires institutional administrator authorization.",
          "PROVISIONAL_PUBLICATION_ADMIN_ONLY",
        );
      }
      const cleanedReason = params.provisionalReason?.trim() ?? "";
      if (cleanedReason.length < 8) {
        throw badRequest(
          "A mandatory provisional release reason (at least 8 characters) is required.",
          "PROVISIONAL_REASON_REQUIRED",
        );
      }
    }

    const provisionalReasonTrimmed = params.provisionalReason?.trim();
    const combinedRemarks = isProvisional
      ? `[PROVISIONAL RELEASE: ${provisionalReasonTrimmed}]${params.remarks?.trim() ? ` ${params.remarks.trim()}` : ""}`
      : params.remarks?.trim();

    await tx.result.updateMany({
      where: { examId: params.examId },
      data: {
        isPublished: true,
        publishedAt: now,
        publishedById: params.actorId,
        ...(combinedRemarks !== undefined ? { remarks: combinedRemarks } : {}),
      },
    });

    await tx.exam.update({
      where: { id: params.examId },
      data: { resultsPublishedAt: now },
    });

    await writeAuditLog(
      {
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: isProvisional
          ? AuditAction.RESULTS_PROVISIONALLY_PUBLISHED
          : AuditAction.RESULTS_PUBLISHED,
        entityType: "Exam",
        entityId: params.examId,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        metadata: {
          publishedCount: results.length,
          provisional: isProvisional,
          pendingSubjectiveResultsCount: pendingResults.length,
          provisionalReason: isProvisional ? provisionalReasonTrimmed : null,
          remarks: combinedRemarks ?? null,
        },
      },
      tx,
    );

    return {
      examId: params.examId,
      publishedCount: results.length,
      provisional: isProvisional,
      publishedAt: now.toISOString(),
    };
  });
}

export async function unpublishExamResults(params: {
  examId: string;
  actorId: string;
  actorRole: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const prisma = getPrismaClient();
  return prisma.$transaction(async (tx) => {
    const exam = await tx.exam.findUnique({ where: { id: params.examId } });
    if (!exam) {
      throw notFound("Examination not found", "EXAM_NOT_FOUND");
    }

    const updated = await tx.result.updateMany({
      where: { examId: params.examId, isPublished: true },
      data: { isPublished: false, publishedAt: null, publishedById: null },
    });

    await tx.exam.update({
      where: { id: params.examId },
      data: { resultsPublishedAt: null },
    });

    await writeAuditLog(
      {
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: AuditAction.RESULTS_UNPUBLISHED,
        entityType: "Exam",
        entityId: params.examId,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        metadata: { unpublishedCount: updated.count },
      },
      tx,
    );

    return { examId: params.examId, unpublishedCount: updated.count };
  });
}

export async function getExamGradingOverview(examId: string): Promise<ExamGradingOverviewDto> {
  const prisma = getPrismaClient();
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      course: { select: { code: true, title: true } },
      questions: { select: { id: true, type: true, marks: true } },
    },
  });
  if (!exam) {
    throw notFound("Examination not found", "EXAM_NOT_FOUND");
  }

  const [finalizedAttempts, officialResults] = await Promise.all([
    prisma.examAttempt.findMany({
      where: { examId, status: { in: [...TERMINAL_STATUSES] } },
      orderBy: [{ studentId: "asc" }, { attemptNumber: "asc" }],
      include: {
        student: { select: { id: true, fullName: true, email: true } },
        submission: { select: { receiptCode: true, reason: true } },
        grades: true,
      },
    }),
    prisma.result.findMany({ where: { examId } }),
  ]);

  const totalMarks = Number(exam.totalMarks);
  const resultByStudent = new Map(officialResults.map((r) => [r.studentId, r]));
  const attemptsByStudent = new Map<string, typeof finalizedAttempts>();

  for (const att of finalizedAttempts) {
    const list = attemptsByStudent.get(att.studentId) ?? [];
    list.push(att);
    attemptsByStudent.set(att.studentId, list);
  }

  const students: ExamGradingStudentRowDto[] = [];
  let pendingSubjectiveGradingCount = 0;

  for (const [studentId, stuAttempts] of attemptsByStudent.entries()) {
    const studentInfo = stuAttempts[0]!.student;
    const officialResult = resultByStudent.get(studentId) ?? null;

    const attemptRows = stuAttempts.map((att) => {
      const s = summarizeAttemptScore({
        attempt: att,
        questions: exam.questions,
        totalMarks,
      });
      pendingSubjectiveGradingCount += s.pendingSubjectiveCount;
      return {
        attemptId: att.id,
        attemptNumber: att.attemptNumber,
        status: att.status as AttemptStatus,
        finalizationReason: (att.submission?.reason ?? att.finalizationReason) as SubmissionReason | null,
        submittedAt: att.submittedAt ? att.submittedAt.toISOString() : null,
        receiptCode: att.submission?.receiptCode ?? null,
        obtainedMarks: s.obtainedMarks,
        pendingSubjectiveCount: s.pendingSubjectiveCount,
        violationCount: att.violationCount,
      };
    });

    const officialAttempt =
      (officialResult
        ? stuAttempts.find((a) => a.id === officialResult.attemptId)
        : undefined) ?? stuAttempts[stuAttempts.length - 1]!;
    const fallbackSummary = summarizeAttemptScore({
      attempt: officialAttempt,
      questions: exam.questions,
      totalMarks,
    });

    const obtainedMarks = officialResult
      ? Number(officialResult.obtainedMarks)
      : fallbackSummary.obtainedMarks;
    const percentage = officialResult
      ? Number(officialResult.percentage)
      : fallbackSummary.percentage;
    const passed = officialResult
      ? officialResult.passed
      : obtainedMarks >= Number(exam.passingMarks);

    students.push({
      studentId,
      studentName: studentInfo.fullName,
      studentEmail: studentInfo.email,
      attemptsCount: stuAttempts.length,
      officialAttemptId: officialAttempt.id,
      officialAttemptNumber: officialAttempt.attemptNumber,
      officialStatus: officialAttempt.status as AttemptStatus,
      officialReceiptCode: officialAttempt.submission?.receiptCode ?? null,
      obtainedMarks,
      totalMarks,
      percentage,
      passed,
      pendingSubjectiveCount: officialResult
        ? officialResult.pendingSubjectiveCount
        : fallbackSummary.pendingSubjectiveCount,
      isPublished: Boolean(officialResult?.isPublished),
      publishedAt: officialResult?.publishedAt ? officialResult.publishedAt.toISOString() : null,
      violationCount: officialAttempt.violationCount,
      attempts: [...attemptRows].reverse(),
    });
  }

  const publishedResultsCount = students.filter((s) => s.isPublished).length;
  const averagePercentage =
    students.length > 0
      ? round2(students.reduce((sum, s) => sum + s.percentage, 0) / students.length)
      : 0;
  const passRate =
    students.length > 0
      ? round2((students.filter((s) => s.passed).length / students.length) * 100)
      : 0;

  return {
    examId: exam.id,
    examTitle: exam.title,
    courseCode: exam.course.code,
    courseTitle: exam.course.title,
    totalMarks,
    passingMarks: Number(exam.passingMarks),
    resultsPublishedAt: exam.resultsPublishedAt ? exam.resultsPublishedAt.toISOString() : null,
    gradingPolicy: toExamGradingPolicyDto(exam),
    summary: {
      totalStudentsWithAttempts: students.length,
      finalizedAttemptsCount: finalizedAttempts.length,
      pendingSubjectiveGradingCount,
      publishedResultsCount,
      averagePercentage,
      passRate,
    },
    students,
  };
}

export async function getAttemptGradingDetail(
  examId: string,
  attemptId: string,
): Promise<TeacherAttemptGradingDetailDto> {
  const prisma = getPrismaClient();
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: {
      student: { select: { id: true, fullName: true, email: true } },
      submission: { select: { receiptCode: true, reason: true } },
      answers: true,
      grades: {
        include: {
          gradedBy: { select: { fullName: true } },
          revisions: {
            orderBy: { createdAt: "desc" },
            include: { editor: { select: { fullName: true } } },
          },
        },
      },
      exam: {
        include: {
          course: { select: { code: true } },
          questions: {
            orderBy: { orderIndex: "asc" },
            include: { options: { orderBy: { orderIndex: "asc" } } },
          },
        },
      },
    },
  });

  if (!attempt || attempt.examId !== examId) {
    throw notFound("Exam attempt not found", "ATTEMPT_NOT_FOUND");
  }

  const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const gradeMap = new Map(attempt.grades.map((g) => [g.questionId, g]));

  const questions: AttemptQuestionGradeItemDto[] = attempt.exam.questions.map((q) => {
    const ans = answerMap.get(q.id);
    const grade = gradeMap.get(q.id);
    const selectedOptionIds = ans && Array.isArray(ans.selectedOptionIds)
      ? ans.selectedOptionIds
      : [];
    const textAnswer = ans?.subjectiveText ?? null;
    const answered =
      selectedOptionIds.length > 0 || Boolean(textAnswer && textAnswer.trim().length > 0);

    return {
      questionId: q.id,
      orderIndex: q.orderIndex,
      type: q.type as QuestionType,
      prompt: q.prompt,
      maxMarks: Number(q.marks),
      negativeMarks: Number(q.negativeMarks),
      options: q.options.map((opt) => ({
        id: opt.id,
        label: displayLetterForOrder(opt.orderIndex),
        text: opt.label,
        isCorrect: opt.isCorrect,
      })),
      selectedOptionIds,
      textAnswer,
      answered,
      gradeId: grade?.id ?? null,
      awardedMarks: grade ? Number(grade.awardedMarks) : null,
      isAutoGraded: grade ? grade.isAutoGraded : false,
      feedback: grade?.feedback ?? null,
      gradedByName: grade?.gradedBy?.fullName ?? null,
      gradedAt: grade?.gradedAt ? grade.gradedAt.toISOString() : null,
      revisions: (grade?.revisions ?? []).map((rev) => ({
        id: rev.id,
        gradeId: rev.gradeId,
        attemptId: rev.attemptId,
        questionId: rev.questionId,
        editorId: rev.editorId,
        editorName: rev.editor?.fullName ?? (rev.isAutoGraded ? "Automated Grader" : null),
        previousMarks: rev.previousMarks !== null ? Number(rev.previousMarks) : null,
        newMarks: Number(rev.newMarks),
        previousFeedback: rev.previousFeedback,
        newFeedback: rev.newFeedback,
        isAutoGraded: rev.isAutoGraded,
        reason: rev.reason,
        createdAt: rev.createdAt.toISOString(),
      })),
    };
  });

  const totalMarks = Number(attempt.exam.totalMarks);
  const summary = summarizeAttemptScore({
    attempt,
    questions: attempt.exam.questions,
    totalMarks,
  });

  return {
    attemptId: attempt.id,
    examId: attempt.examId,
    examTitle: attempt.exam.title,
    courseCode: attempt.exam.course.code,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status as AttemptStatus,
    finalizationReason:
      (attempt.submission?.reason ?? attempt.finalizationReason) as SubmissionReason | null,
    startedAt: attempt.startedAt.toISOString(),
    submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
    violationCount: attempt.violationCount,
    strikeThreshold: attempt.strikeThreshold,
    receiptCode: attempt.submission?.receiptCode ?? null,
    student: attempt.student,
    gradingPolicy: toExamGradingPolicyDto(attempt.exam),
    obtainedMarks: summary.obtainedMarks,
    totalMarks,
    percentage: summary.percentage,
    passed: summary.obtainedMarks >= Number(attempt.exam.passingMarks),
    pendingSubjectiveCount: summary.pendingSubjectiveCount,
    questions,
  };
}

function buildDistributionBuckets(percentages: number[]): Array<{ bucket: string; count: number }> {
  const buckets = [
    { bucket: "0-39%", min: 0, max: 39.999, count: 0 },
    { bucket: "40-59%", min: 40, max: 59.999, count: 0 },
    { bucket: "60-74%", min: 60, max: 74.999, count: 0 },
    { bucket: "75-89%", min: 75, max: 89.999, count: 0 },
    { bucket: "90-100%", min: 90, max: 100.001, count: 0 },
  ];
  for (const pct of percentages) {
    const clamped = Math.max(0, Math.min(100, pct));
    const found = buckets.find((b) => clamped >= b.min && clamped <= b.max);
    if (found) found.count += 1;
  }
  return buckets.map(({ bucket, count }) => ({ bucket, count }));
}

export async function getExamAnalytics(examId: string): Promise<ExamAnalyticsDto> {
  const prisma = getPrismaClient();
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      course: { select: { id: true, code: true } },
      questions: { orderBy: { orderIndex: "asc" } },
    },
  });
  if (!exam) {
    throw notFound("Examination not found", "EXAM_NOT_FOUND");
  }

  const [enrolledStudentsCount, finalizedAttempts, results] = await Promise.all([
    prisma.enrollment.count({ where: { courseId: exam.courseId, status: "ACTIVE" } }),
    prisma.examAttempt.findMany({
      where: { examId, status: { in: [...TERMINAL_STATUSES] } },
      include: {
        submission: { select: { reason: true } },
        grades: true,
      },
    }),
    prisma.result.findMany({ where: { examId } }),
  ]);

  const publishedResultsList = results.filter((r) => r.isPublished);
  const percentages = publishedResultsList
    .map((r) => Number(r.percentage))
    .sort((a, b) => a - b);
  const passCount = publishedResultsList.filter((r) => r.passed).length;
  const failCount = publishedResultsList.length - passCount;
  const meanPercentage =
    percentages.length > 0
      ? round2(percentages.reduce((a, b) => a + b, 0) / percentages.length)
      : 0;
  const medianPercentage =
    percentages.length === 0
      ? 0
      : percentages.length % 2 === 1
        ? percentages[(percentages.length - 1) / 2]!
        : round2(
            (percentages[percentages.length / 2 - 1]! + percentages[percentages.length / 2]!) / 2,
          );

  const reasonCounts = new Map<string, number>();
  for (const att of finalizedAttempts) {
    const reason = att.submission?.reason ?? att.finalizationReason ?? "UNKNOWN";
    reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
  }

  const gradesByQuestion = new Map<string, Array<{ awarded: number; max: number }>>();
  for (const att of finalizedAttempts) {
    for (const g of att.grades) {
      const list = gradesByQuestion.get(g.questionId) ?? [];
      list.push({ awarded: Number(g.awardedMarks), max: Number(g.maxMarks) });
      gradesByQuestion.set(g.questionId, list);
    }
  }

  const questionAnalytics = exam.questions.map((q) => {
    const list = gradesByQuestion.get(q.id) ?? [];
    const maxMarks = Number(q.marks);
    const avg =
      list.length > 0 ? round2(list.reduce((s, item) => s + item.awarded, 0) / list.length) : 0;
    const fullCreditCount = list.filter((item) => item.awarded >= item.max && item.max > 0).length;
    const correctRate = list.length > 0 ? round2((fullCreditCount / list.length) * 100) : 0;
    return {
      questionId: q.id,
      orderIndex: q.orderIndex,
      type: q.type as QuestionType,
      prompt: q.prompt,
      maxMarks,
      responsesCount: list.length,
      averageMarks: avg,
      correctRate,
    };
  });

  return {
    examId: exam.id,
    examTitle: exam.title,
    courseCode: exam.course.code,
    totalMarks: Number(exam.totalMarks),
    passingMarks: Number(exam.passingMarks),
    enrolledStudentsCount,
    finalizedAttemptsCount: finalizedAttempts.length,
    officialResultsCount: results.length,
    publishedResultsCount: publishedResultsList.length,
    passCount,
    failCount,
    passRate:
      publishedResultsList.length > 0
        ? round2((passCount / publishedResultsList.length) * 100)
        : 0,
    meanPercentage,
    medianPercentage,
    highestPercentage: percentages.length > 0 ? percentages[percentages.length - 1]! : 0,
    lowestPercentage: percentages.length > 0 ? percentages[0]! : 0,
    scoreDistribution: buildDistributionBuckets(percentages),
    submissionReasons: Array.from(reasonCounts.entries()).map(([reason, count]) => ({
      reason,
      count,
    })),
    questionAnalytics,
  };
}

export async function getTeacherCourseAnalytics(
  teacherId: string,
): Promise<TeacherCourseAnalyticsDto> {
  const prisma = getPrismaClient();
  const [coursesCount, exams] = await Promise.all([
    prisma.course.count({ where: { teacherId, isActive: true } }),
    prisma.exam.findMany({
      where: { course: { teacherId } },
      orderBy: { updatedAt: "desc" },
      include: {
        course: { select: { code: true } },
        results: true,
        attempts: {
          where: { status: { in: [...TERMINAL_STATUSES] } },
          select: { id: true, _count: { select: { grades: true } } },
        },
      },
    }),
  ]);

  let totalFinalized = 0;
  let totalGradedAttempts = 0;
  let totalPendingSubjective = 0;
  let totalPublished = 0;
  const allPublishedPercentages: number[] = [];
  let totalPassed = 0;

  const examRows = exams.map((ex) => {
    totalFinalized += ex.attempts.length;
    const gradedAttempts = ex.attempts.filter((a) => a._count.grades > 0).length;
    totalGradedAttempts += gradedAttempts;

    const resList = ex.results;
    const pubList = resList.filter((r) => r.isPublished);
    const pubCount = pubList.length;
    totalPublished += pubCount;

    const avgPct =
      pubList.length > 0
        ? round2(pubList.reduce((s, r) => s + Number(r.percentage), 0) / pubList.length)
        : 0;
    const passedCount = pubList.filter((r) => r.passed).length;
    totalPassed += passedCount;
    for (const r of pubList) allPublishedPercentages.push(Number(r.percentage));

    const pendingSubj = resList.reduce((s, r) => s + r.pendingSubjectiveCount, 0);
    totalPendingSubjective += pendingSubj;

    return {
      examId: ex.id,
      title: ex.title,
      courseCode: ex.course.code,
      status: ex.status as ExamStatus,
      finalizedAttemptsCount: ex.attempts.length,
      gradedAttemptsCount: gradedAttempts,
      publishedResultsCount: pubCount,
      averagePercentage: avgPct,
      passRate: pubList.length > 0 ? round2((passedCount / pubList.length) * 100) : 0,
      pendingSubjectiveCount: pendingSubj,
    };
  });

  return {
    coursesCount,
    examsCount: exams.length,
    finalizedAttemptsCount: totalFinalized,
    gradedAttemptsCount: totalGradedAttempts,
    pendingSubjectiveCount: totalPendingSubjective,
    publishedResultsCount: totalPublished,
    overallPassRate: totalPublished > 0 ? round2((totalPassed / totalPublished) * 100) : 0,
    overallMeanPercentage:
      allPublishedPercentages.length > 0
        ? round2(
            allPublishedPercentages.reduce((a, b) => a + b, 0) / allPublishedPercentages.length,
          )
        : 0,
    exams: examRows,
  };
}

export async function getAdminInstitutionalAnalytics(): Promise<AdminInstitutionalAnalyticsDto> {
  const prisma = getPrismaClient();
  const [
    totalCourses,
    activeCourses,
    totalStudents,
    exams,
    totalAttempts,
    finalizedAttempts,
    results,
    integrityEvents,
  ] = await Promise.all([
    prisma.course.count(),
    prisma.course.count({ where: { isActive: true } }),
    prisma.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
    prisma.exam.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        course: { select: { code: true } },
        results: true,
        _count: { select: { attempts: true } },
      },
    }),
    prisma.examAttempt.count(),
    prisma.examAttempt.findMany({
      where: { status: { in: [...TERMINAL_STATUSES] } },
      select: {
        examId: true,
        finalizationReason: true,
        _count: { select: { grades: true } },
      },
    }),
    prisma.result.findMany(),
    prisma.integrityEvent.findMany({
      select: { eventType: true, countedAsStrike: true },
    }),
  ]);

  const publishedResults = results.filter((r) => r.isPublished);
  const percentages = publishedResults.map((r) => Number(r.percentage));
  const passedCount = publishedResults.filter((r) => r.passed).length;

  const reasonMap = new Map<string, number>();
  const finalizedByExam = new Map<string, number>();
  const gradedByExam = new Map<string, number>();
  let totalGradedAttempts = 0;
  for (const att of finalizedAttempts) {
    const reason = att.finalizationReason ?? "UNKNOWN";
    reasonMap.set(reason, (reasonMap.get(reason) ?? 0) + 1);
    finalizedByExam.set(att.examId, (finalizedByExam.get(att.examId) ?? 0) + 1);
    if (att._count.grades > 0) {
      totalGradedAttempts += 1;
      gradedByExam.set(att.examId, (gradedByExam.get(att.examId) ?? 0) + 1);
    }
  }

  const integrityMap = new Map<string, { total: number; strikes: number }>();
  let totalStrikeEvents = 0;
  for (const ev of integrityEvents) {
    const cur = integrityMap.get(ev.eventType) ?? { total: 0, strikes: 0 };
    cur.total += 1;
    if (ev.countedAsStrike) {
      cur.strikes += 1;
      totalStrikeEvents += 1;
    }
    integrityMap.set(ev.eventType, cur);
  }

  return {
    overview: {
      totalCourses,
      activeCourses,
      totalStudents,
      totalExams: exams.length,
      activeExams: exams.filter((e) => e.status === ExamStatus.ACTIVE).length,
      totalAttempts,
      finalizedAttempts: finalizedAttempts.length,
      gradedAttempts: totalGradedAttempts,
      publishedResults: publishedResults.length,
      overallPassRate:
        publishedResults.length > 0 ? round2((passedCount / publishedResults.length) * 100) : 0,
      overallMeanPercentage:
        percentages.length > 0
          ? round2(percentages.reduce((a, b) => a + b, 0) / percentages.length)
          : 0,
      totalIntegrityEvents: integrityEvents.length,
      totalStrikeEvents,
    },
    scoreDistribution: buildDistributionBuckets(percentages),
    submissionBreakdown: Array.from(reasonMap.entries()).map(([reason, count]) => ({
      reason,
      count,
    })),
    integrityBreakdown: Array.from(integrityMap.entries()).map(([eventType, stats]) => ({
      eventType,
      totalCount: stats.total,
      strikeCount: stats.strikes,
    })),
    examPerformance: exams.map((ex) => {
      const pubList = ex.results.filter((r) => r.isPublished);
      const examPass = pubList.filter((r) => r.passed).length;
      const meanPct =
        pubList.length > 0
          ? round2(pubList.reduce((s, r) => s + Number(r.percentage), 0) / pubList.length)
          : 0;
      return {
        examId: ex.id,
        title: ex.title,
        courseCode: ex.course.code,
        status: ex.status as ExamStatus,
        attemptsCount: ex._count.attempts,
        finalizedCount: finalizedByExam.get(ex.id) ?? 0,
        gradedCount: gradedByExam.get(ex.id) ?? 0,
        publishedCount: pubList.length,
        meanPercentage: meanPct,
        passRate: pubList.length > 0 ? round2((examPass / pubList.length) * 100) : 0,
      };
    }),
  };
}

export async function getStudentResultsDashboard(
  studentId: string,
): Promise<StudentResultsDashboardDto> {
  const prisma = getPrismaClient();
  const publishedResults = await prisma.result.findMany({
    where: {
      studentId,
      isPublished: true,
    },
    orderBy: { publishedAt: "desc" },
    include: {
      exam: {
        include: {
          course: { select: { id: true, code: true, title: true } },
        },
      },
      attempt: {
        include: {
          submission: { select: { receiptCode: true } },
        },
      },
    },
  });

  const items: StudentPublishedResultItemDto[] = publishedResults.map((r) => ({
    resultId: r.id,
    examId: r.examId,
    attemptId: r.attemptId,
    attemptNumber: r.attempt.attemptNumber,
    examTitle: r.exam.title,
    courseId: r.exam.course.id,
    courseCode: r.exam.course.code,
    courseTitle: r.exam.course.title,
    obtainedMarks: Number(r.obtainedMarks),
    totalMarks: Number(r.totalMarks),
    percentage: Number(r.percentage),
    passed: r.passed,
    passingMarks: Number(r.exam.passingMarks),
    selectionPolicy: r.selectionPolicy as OfficialResultPolicy,
    autoGradedMarks: Number(r.autoGradedMarks),
    manualGradedMarks: Number(r.manualGradedMarks),
    publishedAt: (r.publishedAt ?? r.updatedAt).toISOString(),
    receiptCode: r.attempt.submission?.receiptCode ?? null,
    remarks: r.remarks,
    allowReview: r.exam.allowReview,
  }));

  const percentages = items.map((i) => i.percentage);
  const passedCount = items.filter((i) => i.passed).length;

  const byCourseMap = new Map<
    string,
    { courseCode: string; courseTitle: string; percentages: number[]; passedCount: number }
  >();
  for (const item of items) {
    const entry = byCourseMap.get(item.courseCode) ?? {
      courseCode: item.courseCode,
      courseTitle: item.courseTitle,
      percentages: [],
      passedCount: 0,
    };
    entry.percentages.push(item.percentage);
    if (item.passed) entry.passedCount += 1;
    byCourseMap.set(item.courseCode, entry);
  }

  const analytics: StudentPerformanceAnalyticsDto = {
    publishedExamsCount: items.length,
    passedCount,
    passRate: items.length > 0 ? round2((passedCount / items.length) * 100) : 0,
    averagePercentage:
      percentages.length > 0
        ? round2(percentages.reduce((a, b) => a + b, 0) / percentages.length)
        : 0,
    highestPercentage: percentages.length > 0 ? Math.max(...percentages) : 0,
    lowestPercentage: percentages.length > 0 ? Math.min(...percentages) : 0,
    byCourse: Array.from(byCourseMap.values()).map((c) => ({
      courseCode: c.courseCode,
      courseTitle: c.courseTitle,
      examsCount: c.percentages.length,
      averagePercentage: round2(
        c.percentages.reduce((a, b) => a + b, 0) / c.percentages.length,
      ),
      passedCount: c.passedCount,
    })),
    trend: [...items]
      .reverse()
      .map((i) => ({
        examTitle: i.examTitle,
        courseCode: i.courseCode,
        percentage: i.percentage,
        passed: i.passed,
        publishedAt: i.publishedAt,
      })),
  };

  return { analytics, results: items };
}

export async function getStudentPublishedResultDetail(params: {
  examId: string;
  studentId: string;
}): Promise<StudentPublishedResultDetailDto> {
  const prisma = getPrismaClient();

  const result = await prisma.result.findUnique({
    where: {
      examId_studentId: {
        examId: params.examId,
        studentId: params.studentId,
      },
    },
    include: {
      exam: {
        include: {
          course: { select: { id: true, code: true, title: true } },
          questions: {
            orderBy: { orderIndex: "asc" },
            include: { options: { orderBy: { orderIndex: "asc" } } },
          },
        },
      },
      attempt: {
        include: {
          submission: { select: { receiptCode: true } },
          answers: true,
          grades: true,
        },
      },
    },
  });

  if (!result) {
    throw notFound("Examination result not found", "RESULT_NOT_FOUND");
  }
  if (!result.isPublished) {
    throw forbidden(
      "Results for this examination have not been published yet.",
      "RESULTS_NOT_PUBLISHED",
    );
  }

  const allStudentAttempts = await prisma.examAttempt.findMany({
    where: {
      examId: params.examId,
      studentId: params.studentId,
      status: { in: [...TERMINAL_STATUSES] },
    },
    orderBy: { attemptNumber: "asc" },
    include: {
      submission: { select: { receiptCode: true, reason: true } },
      grades: true,
    },
  });

  const totalMarks = Number(result.totalMarks);
  const answerMap = new Map(result.attempt.answers.map((a) => [a.questionId, a]));
  const gradeMap = new Map(result.attempt.grades.map((g) => [g.questionId, g]));

  const snapshotQuestions = Array.isArray(result.attempt.questionSnapshotJson)
    ? (result.attempt.questionSnapshotJson as unknown as QuestionSnapshotItem[])
    : null;
  const snapshotKeyMap = new Map(
    (parseFrozenAnswerKeySnapshot(result.attempt.answerKeySnapshotJson) ?? []).map((k) => [
      k.questionId,
      new Set(k.correctOptionIds),
    ]),
  );
  const liveQuestionMap = new Map(result.exam.questions.map((q) => [q.id, q]));

  const questions = (snapshotQuestions ??
    result.exam.questions.map((q) => ({
      id: q.id,
      type: q.type as QuestionType,
      prompt: q.prompt,
      marks: Number(q.marks),
      negativeMarks: Number(q.negativeMarks),
      orderIndex: q.orderIndex,
      isRequired: q.isRequired,
      options: q.options.map((o) => ({
        id: o.id,
        label: displayLetterForOrder(o.orderIndex),
        text: o.label,
        orderIndex: o.orderIndex,
      })),
    }))).map((snapQ) => {
    const liveQ = liveQuestionMap.get(snapQ.id);
    const ans = answerMap.get(snapQ.id);
    const grade = gradeMap.get(snapQ.id);
    const correctSet = snapshotKeyMap.get(snapQ.id) ?? new Set<string>();

    return {
      questionId: snapQ.id,
      orderIndex: snapQ.orderIndex,
      type: snapQ.type,
      prompt: snapQ.prompt,
      maxMarks: snapQ.marks,
      negativeMarks: snapQ.negativeMarks,
      awardedMarks: grade ? Number(grade.awardedMarks) : 0,
      isAutoGraded: grade ? grade.isAutoGraded : false,
      feedback: grade?.feedback ?? null,
      explanation: result.exam.allowReview ? (liveQ?.explanation ?? null) : null,
      selectedOptionIds: ans && Array.isArray(ans.selectedOptionIds) ? ans.selectedOptionIds : [],
      textAnswer: ans?.subjectiveText ?? null,
      options: snapQ.options.map((opt) => ({
        id: opt.id,
        label: opt.label,
        text: opt.text,
        ...(result.exam.allowReview ? { isCorrect: correctSet.has(opt.id) } : {}),
      })),
    };
  });

  return {
    result: {
      resultId: result.id,
      examId: result.examId,
      attemptId: result.attemptId,
      attemptNumber: result.attempt.attemptNumber,
      examTitle: result.exam.title,
      courseId: result.exam.course.id,
      courseCode: result.exam.course.code,
      courseTitle: result.exam.course.title,
      obtainedMarks: Number(result.obtainedMarks),
      totalMarks,
      percentage: Number(result.percentage),
      passed: result.passed,
      passingMarks: Number(result.exam.passingMarks),
      selectionPolicy: result.selectionPolicy as OfficialResultPolicy,
      autoGradedMarks: Number(result.autoGradedMarks),
      manualGradedMarks: Number(result.manualGradedMarks),
      publishedAt: (result.publishedAt ?? result.updatedAt).toISOString(),
      receiptCode: result.attempt.submission?.receiptCode ?? null,
      remarks: result.remarks,
      allowReview: result.exam.allowReview,
    },
    gradingPolicy: toExamGradingPolicyDto(result.exam),
    attemptHistory: allStudentAttempts.map((att) => {
      const s = summarizeAttemptScore({
        attempt: att,
        questions: result.exam.questions,
        totalMarks,
      });
      return {
        attemptId: att.id,
        attemptNumber: att.attemptNumber,
        status: att.status as AttemptStatus,
        submissionReason: (att.submission?.reason ?? att.finalizationReason) as SubmissionReason | null,
        submittedAt: att.submittedAt ? att.submittedAt.toISOString() : null,
        receiptCode: att.submission?.receiptCode ?? null,
        obtainedMarks: s.obtainedMarks,
        percentage: s.percentage,
        isOfficialAttempt: att.id === result.attemptId,
      };
    }),
    questions,
  };
}

export async function exportExamResultsCsv(examId: string): Promise<string> {
  const overview = await getExamGradingOverview(examId);
  const header = [
    "Student Name",
    "Student Email",
    "Attempts Count",
    "Official Attempt #",
    "Official Status",
    "Receipt Code",
    "Obtained Marks",
    "Total Marks",
    "Percentage",
    "Outcome",
    "Pending Subjective",
    "Published",
    "Violations",
  ]
    .map(sanitizeCsvCell)
    .join(",");

  const rows = overview.students.map((s) =>
    [
      s.studentName,
      s.studentEmail,
      s.attemptsCount,
      s.officialAttemptNumber ?? "",
      s.officialStatus ?? "",
      s.officialReceiptCode ?? "",
      s.obtainedMarks,
      s.totalMarks,
      `${s.percentage}%`,
      s.passed ? "PASS" : "FAIL",
      s.pendingSubjectiveCount,
      s.isPublished ? "YES" : "NO",
      s.violationCount,
    ]
      .map(sanitizeCsvCell)
      .join(","),
  );

  return [header, ...rows].join("\n");
}

export async function exportExamResultsPdf(examId: string): Promise<Buffer> {
  const [overview, analytics] = await Promise.all([
    getExamGradingOverview(examId),
    getExamAnalytics(examId),
  ]);

  const lines = [
    {
      text: `Course: ${overview.courseCode} - ${overview.courseTitle}`,
      bold: true,
      size: 11,
      spacingAfter: 4,
    },
    {
      text: `Official Selection Policy: ${overview.gradingPolicy.resultSelectionPolicy} | Passing Marks: ${overview.passingMarks} / ${overview.totalMarks}`,
      size: 10,
      spacingAfter: 4,
    },
    {
      text: `Candidates: ${overview.summary.totalStudentsWithAttempts} | Mean: ${analytics.meanPercentage}% | Median: ${analytics.medianPercentage}% | Pass Rate: ${analytics.passRate}%`,
      size: 10,
      spacingAfter: 10,
    },
    {
      text: "Student Results Summary:",
      bold: true,
      size: 11,
      spacingAfter: 6,
    },
    ...overview.students.map((s) => ({
      text: `${s.studentName} (${s.studentEmail}) | Att #${s.officialAttemptNumber ?? "-"} | ${s.obtainedMarks}/${s.totalMarks} (${s.percentage}%) | ${s.passed ? "PASS" : "FAIL"} | Receipt: ${s.officialReceiptCode ?? "-"}`,
      size: 9,
      spacingAfter: 4,
    })),
  ];

  return generateSimplePdf({
    title: `Pariksha Official Examination Report: ${overview.examTitle}`,
    subtitle: `Published: ${overview.resultsPublishedAt ?? "Draft / Unpublished"}`,
    lines,
  });
}

export async function exportStudentMarksheetPdf(params: {
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
}): Promise<Buffer> {
  const detail = await getStudentPublishedResultDetail({
    examId: params.examId,
    studentId: params.studentId,
  });
  const r = detail.result;

  const lines = [
    {
      text: `Candidate: ${params.studentName} (${params.studentEmail})`,
      bold: true,
      size: 11,
      spacingAfter: 4,
    },
    {
      text: `Course: ${r.courseCode} - ${r.courseTitle}`,
      size: 10,
      spacingAfter: 4,
    },
    {
      text: `Official Attempt: #${r.attemptNumber} | Policy: ${r.selectionPolicy} | Receipt: ${r.receiptCode ?? "N/A"}`,
      size: 10,
      spacingAfter: 4,
    },
    {
      text: `Score: ${r.obtainedMarks} / ${r.totalMarks} (${r.percentage}%) | Passing Marks: ${r.passingMarks} | Outcome: ${r.passed ? "PASSED" : "NOT PASSED"}`,
      bold: true,
      size: 11,
      spacingAfter: 10,
    },
    {
      text: "Question-by-Question Scorecard:",
      bold: true,
      size: 11,
      spacingAfter: 6,
    },
    ...detail.questions.map((q) => ({
      text: `Q${q.orderIndex} [${q.type}] (${q.awardedMarks} / ${q.maxMarks} marks): ${q.prompt}${q.feedback ? ` | Feedback: ${q.feedback}` : ""}`,
      size: 9,
      spacingAfter: 4,
    })),
  ];

  return generateSimplePdf({
    title: `Pariksha Official Marksheet: ${r.examTitle}`,
    subtitle: `Published At: ${r.publishedAt}`,
    lines,
  });
}

/**
 * Safely and idempotently backfills missing objective Grade rows and unpublished official Result
 * records for finalized historical attempts using frozen answer-key and answer snapshots.
 * Never mutates historical answers, submission receipts, integrity events, existing valid grades,
 * or published official results, and never fabricates subjective marks.
 */
export async function backfillHistoricalExamGrading(params: {
  dryRun?: boolean;
  examId?: string;
  actorId?: string | null;
  actorRole?: UserRole | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<HistoricalGradingBackfillReportDto> {
  const prisma = getPrismaClient();
  const dryRun = Boolean(params.dryRun);

  const attempts = await prisma.examAttempt.findMany({
    where: {
      status: { in: [...TERMINAL_STATUSES] },
      ...(params.examId ? { examId: params.examId } : {}),
    },
    orderBy: [{ createdAt: "asc" }, { attemptNumber: "asc" }],
    select: {
      id: true,
      examId: true,
      studentId: true,
      attemptNumber: true,
    },
  });

  const report: HistoricalGradingBackfillReportDto = {
    dryRun,
    inspectedAttempts: attempts.length,
    attemptsBackfilled: 0,
    skippedAlreadyIntact: 0,
    objectiveGradesCreated: 0,
    resultsCreated: 0,
    resultsPreservedPublished: 0,
    pendingSubjectiveItemsDetected: 0,
    flaggedAttempts: [],
  };

  for (const item of attempts) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "ExamAttempt" WHERE id = ${item.id}::uuid FOR UPDATE
      `;

      const attempt = await tx.examAttempt.findUnique({
        where: { id: item.id },
        include: {
          answers: true,
          grades: true,
          submission: { select: { snapshotAnswersJson: true } },
          exam: {
            select: {
              id: true,
              partialCreditEnabled: true,
              negativeMarkingEnabled: true,
              questions: { select: { id: true, type: true, marks: true } },
            },
          },
        },
      });

      if (!attempt) return;

      const hasQuestionSnap =
        Array.isArray(attempt.questionSnapshotJson) && attempt.questionSnapshotJson.length > 0;
      const keyItems = parseFrozenAnswerKeySnapshot(attempt.answerKeySnapshotJson);

      if (!hasQuestionSnap || !keyItems) {
        const hasRawKeyArray =
          Array.isArray(attempt.answerKeySnapshotJson) && attempt.answerKeySnapshotJson.length > 0;
        report.flaggedAttempts.push({
          attemptId: attempt.id,
          examId: attempt.examId,
          attemptNumber: attempt.attemptNumber,
          reason: !hasQuestionSnap
            ? "MISSING_QUESTION_SNAPSHOT"
            : hasRawKeyArray
              ? "MALFORMED_FROZEN_ANSWER_KEY"
              : "MISSING_FROZEN_ANSWER_KEY",
        });
        return;
      }

      const existingGradesByQ = new Map(attempt.grades.map((g) => [g.questionId, g]));

      const snapshotSelectedByQ = new Map<string, string[]>();
      if (Array.isArray(attempt.submission?.snapshotAnswersJson)) {
        for (const raw of attempt.submission.snapshotAnswersJson) {
          const entry = raw as { questionId?: unknown; selectedOptionIds?: unknown };
          if (typeof entry.questionId === "string" && Array.isArray(entry.selectedOptionIds)) {
            snapshotSelectedByQ.set(entry.questionId, entry.selectedOptionIds.map(String));
          }
        }
      }
      const answerByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));

      let missingObjectiveForAttempt = 0;
      let pendingSubjectiveForAttempt = 0;

      for (const keyItem of keyItems) {
        const existingGrade = existingGradesByQ.get(keyItem.questionId);
        if (isSubjectiveQuestionType(keyItem.type)) {
          if (!existingGrade) {
            pendingSubjectiveForAttempt += 1;
          }
          continue;
        }
        if (!isObjectiveQuestionType(keyItem.type)) continue;
        // Preserve ALL existing valid grades (both auto and manual overrides)
        if (existingGrade) continue;

        missingObjectiveForAttempt += 1;
        if (dryRun) continue;

        const snapshotIds = snapshotSelectedByQ.get(keyItem.questionId);
        const answer = answerByQ.get(keyItem.questionId);
        const selectedOptionIds = snapshotIds
          ? snapshotIds
          : answer && Array.isArray(answer.selectedOptionIds)
            ? answer.selectedOptionIds
            : [];

        const calc = calculateObjectiveQuestionScore({
          type: keyItem.type,
          maxMarks: keyItem.marks,
          negativeMarks: keyItem.negativeMarks,
          correctOptionIds: keyItem.correctOptionIds,
          selectedOptionIds,
          partialCreditEnabled: attempt.exam.partialCreditEnabled,
          negativeMarkingEnabled: attempt.exam.negativeMarkingEnabled,
        });

        const createdGrade = await tx.grade.create({
          data: {
            attemptId: attempt.id,
            questionId: keyItem.questionId,
            gradedById: params.actorId ?? null,
            awardedMarks: calc.awardedMarks,
            maxMarks: keyItem.marks,
            isAutoGraded: true,
            feedback: calc.reason,
          },
        });

        await tx.gradeRevision.create({
          data: {
            gradeId: createdGrade.id,
            attemptId: attempt.id,
            questionId: keyItem.questionId,
            editorId: params.actorId ?? null,
            previousMarks: null,
            newMarks: calc.awardedMarks,
            previousFeedback: null,
            newFeedback: calc.reason,
            isAutoGraded: true,
            reason: "Historical finalized attempt backfill against frozen snapshot",
          },
        });
      }

      report.pendingSubjectiveItemsDetected += pendingSubjectiveForAttempt;
      report.objectiveGradesCreated += missingObjectiveForAttempt;

      const existingResult = await tx.result.findUnique({
        where: {
          examId_studentId: {
            examId: attempt.examId,
            studentId: attempt.studentId,
          },
        },
        select: { id: true, isPublished: true },
      });

      if (existingResult?.isPublished) {
        if (missingObjectiveForAttempt > 0) {
          report.attemptsBackfilled += 1;
        } else {
          report.skippedAlreadyIntact += 1;
        }
        report.resultsPreservedPublished += 1;
        return;
      }

      const needsResultRecalc = !existingResult || missingObjectiveForAttempt > 0;
      if (needsResultRecalc) {
        if (!existingResult) {
          report.resultsCreated += 1;
        }
        if (!dryRun) {
          await recalculateStudentExamResultInsideTx(tx, {
            examId: attempt.examId,
            studentId: attempt.studentId,
            actorId: params.actorId ?? null,
            allowUpdatePublished: false,
          });
        }
        report.attemptsBackfilled += 1;
      } else {
        report.skippedAlreadyIntact += 1;
      }
    });
  }

  if (!dryRun) {
    await writeAuditLog({
      actorId: params.actorId ?? null,
      actorRole: params.actorRole ?? null,
      action: AuditAction.HISTORICAL_GRADING_BACKFILL_RUN,
      entityType: params.examId ? "Exam" : "System",
      entityId: params.examId ?? null,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
      metadata: { ...report },
    });
  }

  return report;
}
