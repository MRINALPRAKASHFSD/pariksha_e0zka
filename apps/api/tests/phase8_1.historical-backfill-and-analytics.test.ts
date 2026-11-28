import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AuditAction, ExamStatus, OfficialResultPolicy, QuestionType } from "@pariksha/shared";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrismaClient } from "../src/lib/prisma.js";
import { futureWindowIso, loginAs, seedPhase4BaseActors } from "./phase4TestHelpers.js";
import { assertTestDatabaseSafety, resetTestDatabase } from "./testDbGuard.js";

describe("Phase 8.1 Historical Grading Backfill, Empty Analytics & Published Flow", () => {
  const app = createApp();
  const prisma = getPrismaClient();

  beforeEach(async () => {
    assertTestDatabaseSafety();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("audits & idempotently backfills historical finalized attempts, flags malformed snapshots, preserves published results, and enforces empty analytics N/A semantics", async () => {
    const actors = await seedPhase4BaseActors();
    const admin = await loginAs(app, actors.admin.email);
    const teacher = await loginAs(app, actors.teacher.email);
    const student = await loginAs(app, actors.student.email);
    const otherStudent = await loginAs(app, actors.otherStudent.email);

    // 1. Create Exam A (MCQ 3 + Subjective Short 2 = 5 total)
    const win = futureWindowIso(-10_000, 3_600_000);
    const examARes = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Historical Phase-5 Proctored Exam",
        durationMinutes: 45,
        passingMarks: 3,
        maxAttempts: 2,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    const examAId = examARes.body.data.id as string;

    const q1Res = await teacher.agent
      .post(`/api/v1/teacher/exams/${examAId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: QuestionType.MULTIPLE_CHOICE,
        prompt: "Which lock serializes strike deductions?",
        marks: 3,
        options: [
          { text: "FOR UPDATE", isCorrect: true },
          { text: "clientStorage", isCorrect: false },
        ],
      });
    const q1 = q1Res.body.data.question as { id: string; options: Array<{ id: string }> };

    const q2Res = await teacher.agent
      .post(`/api/v1/teacher/exams/${examAId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: QuestionType.SUBJECTIVE_SHORT,
        prompt: "Describe two-strike evidence preservation.",
        marks: 2,
        options: [],
      });
    const q2 = q2Res.body.data.question as { id: string };

    // Simulate pre-Phase-6 finalized historical attempt cleanly respecting DB immutability triggers:
    // 1) Create IN_PROGRESS attempt with answers, 2) finalize attempt & submission without creating Grade/Result rows
    const histAtt1 = await prisma.examAttempt.create({
      data: {
        examId: examAId,
        studentId: actors.student.id,
        attemptNumber: 1,
        examVersion: 1,
        policyVersion: 1,
        status: "IN_PROGRESS",
        isLocked: false,
        startedAt: new Date(Date.now() - 600_000),
        expiresAt: new Date(Date.now() + 1_800_000),
        violationCount: 2,
        questionSnapshotJson: [
          {
            id: q1.id,
            type: "MULTIPLE_CHOICE",
            prompt: "Which lock serializes strike deductions?",
            marks: 3,
            negativeMarks: 0,
            orderIndex: 1,
            isRequired: false,
            options: q1.options.map((o, idx) => ({ id: o.id, label: idx === 0 ? "A" : "B", text: idx === 0 ? "FOR UPDATE" : "clientStorage", orderIndex: idx + 1 })),
          },
          {
            id: q2.id,
            type: "SUBJECTIVE_SHORT",
            prompt: "Describe two-strike evidence preservation.",
            marks: 2,
            negativeMarks: 0,
            orderIndex: 2,
            isRequired: false,
            options: [],
          },
        ],
        answerKeySnapshotJson: [
          {
            questionId: q1.id,
            type: "MULTIPLE_CHOICE",
            marks: 3,
            negativeMarks: 0,
            isRequired: false,
            correctOptionIds: [q1.options[0]!.id],
          },
          {
            questionId: q2.id,
            type: "SUBJECTIVE_SHORT",
            marks: 2,
            negativeMarks: 0,
            isRequired: false,
            correctOptionIds: [],
          },
        ],
        answers: {
          create: [
            {
              questionId: q1.id,
              selectedOptionIds: [q1.options[0]!.id],
              isFinalized: true,
            },
            {
              questionId: q2.id,
              subjectiveText: "Immutable ExamSubmission and IntegrityEvent rows stay locked.",
              isFinalized: true,
            },
          ],
        },
      },
    });
    await prisma.examAttempt.update({
      where: { id: histAtt1.id },
      data: {
        status: "AUTO_SUBMITTED",
        isLocked: true,
        submittedAt: new Date(Date.now() - 300_000),
        finalizationReason: "VIOLATION_THRESHOLD",
      },
    });
    await prisma.examSubmission.create({
      data: {
        attemptId: histAtt1.id,
        examId: examAId,
        studentId: actors.student.id,
        receiptCode: "PRK-HIST-00000001",
        submittedAt: new Date(Date.now() - 300_000),
        reason: "VIOLATION_THRESHOLD",
        finalViolationCount: 2,
        snapshotAnswersJson: [
          { questionId: q1.id, selectedOptionIds: [q1.options[0]!.id], textAnswer: null },
          {
            questionId: q2.id,
            selectedOptionIds: [],
            textAnswer: "Immutable ExamSubmission and IntegrityEvent rows stay locked.",
          },
        ],
      },
    });
    await prisma.exam.update({
      where: { id: examAId },
      data: { status: ExamStatus.ACTIVE, totalMarks: 5, passingMarks: 3 },
    });

    // Separate Exam C for malformed legacy attempt missing answerKeySnapshotJson -> must be flagged, not fabricated,
    // without polluting Exam A's complete grading & publication lifecycle
    const examCRes = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Malformed Legacy Snapshot Exam",
        durationMinutes: 30,
        passingMarks: 1,
        maxAttempts: 1,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    const examCId = examCRes.body.data.id as string;

    const malformedAtt = await prisma.examAttempt.create({
      data: {
        examId: examCId,
        studentId: actors.otherStudent.id,
        attemptNumber: 1,
        examVersion: 1,
        policyVersion: 1,
        status: "EXPIRED",
        isLocked: true,
        startedAt: new Date(Date.now() - 600_000),
        expiresAt: new Date(Date.now() - 100_000),
        submittedAt: new Date(Date.now() - 100_000),
        finalizationReason: "TIMER_EXPIRED",
        questionSnapshotJson: [{ id: q1.id }],
        answerKeySnapshotJson: [],
      },
    });

    // 2. Create Exam B with ALREADY PUBLISHED manual-override result to ensure backfill preserves it
    const examBRes = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Already Published Historical Exam",
        durationMinutes: 30,
        passingMarks: 2,
        maxAttempts: 1,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    const examBId = examBRes.body.data.id as string;
    const bQ1Res = await teacher.agent
      .post(`/api/v1/teacher/exams/${examBId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: QuestionType.TRUE_FALSE,
        prompt: "True statement?",
        marks: 4,
        options: [
          { text: "True", isCorrect: true },
          { text: "False", isCorrect: false },
        ],
      });
    const bQ1 = bQ1Res.body.data.question as { id: string; options: Array<{ id: string }> };

    const pubAtt = await prisma.examAttempt.create({
      data: {
        examId: examBId,
        studentId: actors.student.id,
        attemptNumber: 1,
        examVersion: 1,
        policyVersion: 1,
        status: "SUBMITTED",
        isLocked: true,
        startedAt: new Date(Date.now() - 600_000),
        expiresAt: new Date(Date.now() + 600_000),
        submittedAt: new Date(Date.now() - 400_000),
        finalizationReason: "MANUAL",
        questionSnapshotJson: [{ id: bQ1.id, type: "TRUE_FALSE", marks: 4 }],
        answerKeySnapshotJson: [{ questionId: bQ1.id, type: "TRUE_FALSE", marks: 4, negativeMarks: 0, correctOptionIds: [bQ1.options[0]!.id] }],
      },
    });
    await prisma.grade.create({
      data: {
        attemptId: pubAtt.id,
        questionId: bQ1.id,
        awardedMarks: 3.5,
        maxMarks: 4,
        isAutoGraded: false,
        feedback: "Existing valid manual override",
      },
    });
    await prisma.result.create({
      data: {
        examId: examBId,
        attemptId: pubAtt.id,
        studentId: actors.student.id,
        obtainedMarks: 3.5,
        totalMarks: 4,
        percentage: 87.5,
        passed: true,
        selectionPolicy: OfficialResultPolicy.HIGHEST_SCORE,
        autoGradedMarks: 0,
        manualGradedMarks: 3.5,
        pendingSubjectiveCount: 0,
        isPublished: true,
        publishedAt: new Date(),
      },
    });

    // 3. Dry-run backfill leaves DB untouched
    const dryRes = await admin.agent
      .post("/api/v1/admin/analytics/backfill-grading")
      .set("X-CSRF-Token", admin.csrf)
      .send({ dryRun: true });
    expect(dryRes.status).toBe(200);
    expect(dryRes.body.data.dryRun).toBe(true);
    expect(dryRes.body.data.objectiveGradesCreated).toBe(1);
    expect(dryRes.body.data.flaggedAttempts.some((f: { attemptId: string }) => f.attemptId === malformedAtt.id)).toBe(true);
    expect(await prisma.grade.count({ where: { attemptId: histAtt1.id } })).toBe(0);

    // 4. Execute actual backfill
    const runRes = await admin.agent
      .post("/api/v1/admin/analytics/backfill-grading")
      .set("X-CSRF-Token", admin.csrf)
      .send({});
    expect(runRes.status).toBe(200);
    expect(runRes.body.data.attemptsBackfilled).toBe(1);
    expect(runRes.body.data.objectiveGradesCreated).toBe(1);
    expect(runRes.body.data.resultsCreated).toBe(1);
    expect(runRes.body.data.pendingSubjectiveItemsDetected).toBe(1);
    expect(runRes.body.data.resultsPreservedPublished).toBe(1);
    expect(runRes.body.data.flaggedAttempts).toHaveLength(1);

    // Verify Exam A historical attempt got MCQ grade (3) WITHOUT fabricating subjective grade!
    const histGrades = await prisma.grade.findMany({ where: { attemptId: histAtt1.id } });
    expect(histGrades).toHaveLength(1);
    expect(Number(histGrades[0]!.awardedMarks)).toBe(3);

    const histResult = await prisma.result.findUnique({
      where: { examId_studentId: { examId: examAId, studentId: actors.student.id } },
    });
    expect(histResult).not.toBeNull();
    expect(histResult!.isPublished).toBe(false);
    expect(histResult!.pendingSubjectiveCount).toBe(1);

    // Verify receipt & Exam B published result untouched
    const subCheck = await prisma.examSubmission.findUnique({ where: { attemptId: histAtt1.id } });
    expect(subCheck?.receiptCode).toBe("PRK-HIST-00000001");
    const preservedB = await prisma.result.findUnique({
      where: { examId_studentId: { examId: examBId, studentId: actors.student.id } },
    });
    expect(Number(preservedB!.obtainedMarks)).toBe(3.5);
    expect(preservedB!.isPublished).toBe(true);

    // 5. Repeat backfill is completely idempotent & audited
    const repeatRes = await admin.agent
      .post("/api/v1/admin/analytics/backfill-grading")
      .set("X-CSRF-Token", admin.csrf)
      .send({});
    expect(repeatRes.status).toBe(200);
    expect(repeatRes.body.data.attemptsBackfilled).toBe(0);
    expect(repeatRes.body.data.objectiveGradesCreated).toBe(0);
    expect(repeatRes.body.data.resultsCreated).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { action: AuditAction.HISTORICAL_GRADING_BACKFILL_RUN } }),
    ).toBeGreaterThanOrEqual(2);

    // 6. Empty analytics semantics on Exam A (unpublished -> student blocked 403, Exam analytics shows 0 published, Teacher analytics shows 1 pending subjective!)
    const unpubStudentPdf = await student.agent.get(`/api/v1/student/results/${examAId}/marksheet.pdf`);
    expect(unpubStudentPdf.status).toBe(403);
    const unpubCrossStudent = await otherStudent.agent.get(`/api/v1/student/results/${examAId}`);
    expect([403, 404]).toContain(unpubCrossStudent.status);

    const examAAnalyticsBeforePub = await teacher.agent.get(`/api/v1/teacher/exams/${examAId}/analytics`);
    expect(examAAnalyticsBeforePub.status).toBe(200);
    expect(examAAnalyticsBeforePub.body.data.publishedResultsCount).toBe(0);
    expect(examAAnalyticsBeforePub.body.data.meanPercentage).toBe(0);

    const teacherCourseAnalytics = await teacher.agent.get("/api/v1/teacher/exams/analytics");
    expect(teacherCourseAnalytics.status).toBe(200);
    const examARow = teacherCourseAnalytics.body.data.exams.find((e: { examId: string }) => e.examId === examAId);
    expect(examARow.pendingSubjectiveCount).toBe(1);
    expect(examARow.publishedResultsCount).toBe(0);

    // 7. Teacher grades subjective question on historical attempt -> publishes -> Student sees scorecard + PDF + Analytics updates!
    await teacher.agent
      .put(`/api/v1/teacher/exams/${examAId}/attempts/${histAtt1.id}/grades/${q2.id}`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ awardedMarks: 1.5, feedback: "Good historical justification", reason: "Post-backfill review" });

    const publishRes = await teacher.agent
      .post(`/api/v1/teacher/exams/${examAId}/results/publish`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ remarks: "Released after backfill grading" });
    expect(publishRes.status).toBe(200);

    const examAAnalyticsAfterPub = await teacher.agent.get(`/api/v1/teacher/exams/${examAId}/analytics`);
    expect(examAAnalyticsAfterPub.body.data.publishedResultsCount).toBe(1);
    expect(examAAnalyticsAfterPub.body.data.meanPercentage).toBeCloseTo(90, 1);

    const scorecardRes = await student.agent.get(`/api/v1/student/results/${examAId}`);
    expect(scorecardRes.status).toBe(200);
    expect(scorecardRes.body.data.result.obtainedMarks).toBeCloseTo(4.5, 2);

    const pdfRes = await student.agent.get(`/api/v1/student/results/${examAId}/marksheet.pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");
  });

  it("never falls back to live exam questions when frozen answerKeySnapshotJson is mutated, missing, or malformed, and blocks publishing unreliable snapshots", async () => {
    const actors = await seedPhase4BaseActors();
    const admin = await loginAs(app, actors.admin.email);
    const teacher = await loginAs(app, actors.teacher.email);

    const win = futureWindowIso(-10_000, 3_600_000);
    const examRes = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Frozen Snapshot Immutability Proof Exam",
        durationMinutes: 30,
        passingMarks: 2,
        maxAttempts: 2,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    const examId = examRes.body.data.id as string;

    const qRes = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: QuestionType.MULTIPLE_CHOICE,
        prompt: "Frozen key isolation question",
        marks: 4,
        options: [
          { text: "Original Correct Option", isCorrect: true },
          { text: "Original Wrong Option", isCorrect: false },
        ],
      });
    const q = qRes.body.data.question as { id: string; options: Array<{ id: string }> };

    // Student 1 has a valid frozen snapshot (option 0 correct, 4 marks)
    const validAtt = await prisma.examAttempt.create({
      data: {
        examId,
        studentId: actors.student.id,
        attemptNumber: 1,
        examVersion: 1,
        policyVersion: 1,
        status: "IN_PROGRESS",
        isLocked: false,
        startedAt: new Date(Date.now() - 600_000),
        expiresAt: new Date(Date.now() + 600_000),
        questionSnapshotJson: [
          {
            id: q.id,
            type: "MULTIPLE_CHOICE",
            prompt: "Frozen key isolation question",
            marks: 4,
            negativeMarks: 0,
            orderIndex: 1,
            isRequired: true,
            options: q.options.map((o, idx) => ({
              id: o.id,
              label: idx === 0 ? "A" : "B",
              text: idx === 0 ? "Original Correct Option" : "Original Wrong Option",
              orderIndex: idx + 1,
            })),
          },
        ],
        answerKeySnapshotJson: [
          {
            questionId: q.id,
            type: "MULTIPLE_CHOICE",
            marks: 4,
            negativeMarks: 0,
            isRequired: true,
            correctOptionIds: [q.options[0]!.id],
          },
        ],
        answers: {
          create: [{ questionId: q.id, selectedOptionIds: [q.options[0]!.id], isFinalized: true }],
        },
      },
    });
    await prisma.examAttempt.update({
      where: { id: validAtt.id },
      data: {
        status: "SUBMITTED",
        isLocked: true,
        submittedAt: new Date(Date.now() - 120_000),
        finalizationReason: "MANUAL",
      },
    });
    await prisma.examSubmission.create({
      data: {
        attemptId: validAtt.id,
        examId,
        studentId: actors.student.id,
        receiptCode: "PRK-SNAP-00000001",
        submittedAt: new Date(Date.now() - 120_000),
        reason: "MANUAL",
        finalViolationCount: 0,
        snapshotAnswersJson: [{ questionId: q.id, selectedOptionIds: [q.options[0]!.id], textAnswer: null }],
      },
    });

    // Mutate live exam question & option answer key AFTER attempt finalization!
    await prisma.questionOption.update({ where: { id: q.options[0]!.id }, data: { isCorrect: false } });
    await prisma.questionOption.update({ where: { id: q.options[1]!.id }, data: { isCorrect: true } });
    await prisma.question.update({ where: { id: q.id }, data: { marks: 10 } });
    await prisma.exam.update({ where: { id: examId }, data: { status: ExamStatus.ACTIVE, totalMarks: 10 } });

    // Trigger recalculation: valid historical attempt MUST still score 4/4 (100%) from its frozen snapshot, NOT 0/10 from live questions!
    const recalcRes = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/results/recalculate`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({});
    expect(recalcRes.status).toBe(200);

    const validGrade = await prisma.grade.findUnique({
      where: { attemptId_questionId: { attemptId: validAtt.id, questionId: q.id } },
    });
    expect(Number(validGrade!.awardedMarks)).toBe(4);
    expect(Number(validGrade!.maxMarks)).toBe(4);

    const validResult = await prisma.result.findUnique({
      where: { examId_studentId: { examId, studentId: actors.student.id } },
    });
    expect(Number(validResult!.obtainedMarks)).toBe(4);
    expect(Number(validResult!.totalMarks)).toBe(4);
    expect(Number(validResult!.percentage)).toBe(100);

    // Now add a malformed finalized attempt on the same exam (corrupted answerKeySnapshotJson)
    const corruptedAtt = await prisma.examAttempt.create({
      data: {
        examId,
        studentId: actors.otherStudent.id,
        attemptNumber: 1,
        examVersion: 1,
        policyVersion: 1,
        status: "SUBMITTED",
        isLocked: true,
        startedAt: new Date(Date.now() - 500_000),
        expiresAt: new Date(Date.now() + 500_000),
        submittedAt: new Date(Date.now() - 60_000),
        finalizationReason: "MANUAL",
        questionSnapshotJson: [{ id: q.id }],
        answerKeySnapshotJson: [{ questionId: q.id, type: "INVALID_TYPE", marks: -5 }],
      },
    });

    // Recalculate & backfill MUST NOT fall back to live questions for corruptedAtt (0 grades, 0 results)
    await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/results/recalculate`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({});
    expect(await prisma.grade.count({ where: { attemptId: corruptedAtt.id } })).toBe(0);
    expect(
      await prisma.result.findUnique({
        where: { examId_studentId: { examId, studentId: actors.otherStudent.id } },
      }),
    ).toBeNull();

    const bfRes = await admin.agent
      .post("/api/v1/admin/analytics/backfill-grading")
      .set("X-CSRF-Token", admin.csrf)
      .send({ examId });
    expect(bfRes.status).toBe(200);
    expect(
      bfRes.body.data.flaggedAttempts.some(
        (f: { attemptId: string; reason: string }) =>
          f.attemptId === corruptedAtt.id && f.reason === "MALFORMED_FROZEN_ANSWER_KEY",
      ),
    ).toBe(true);

    // Publish MUST reject with 409 UNRELIABLE_HISTORICAL_SNAPSHOT so unreliable exams cannot publish!
    const blockedPub = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/results/publish`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ remarks: "Should be blocked due to corrupted snapshot" });
    expect(blockedPub.status).toBe(409);
    expect(blockedPub.body.error.code).toBe("UNRELIABLE_HISTORICAL_SNAPSHOT");

    // Existing valid grade & receipt remain completely intact
    expect(
      Number(
        (
          await prisma.grade.findUnique({
            where: { attemptId_questionId: { attemptId: validAtt.id, questionId: q.id } },
          })
        )!.awardedMarks,
      ),
    ).toBe(4);
    expect(
      (await prisma.examSubmission.findUnique({ where: { attemptId: validAtt.id } }))?.receiptCode,
    ).toBe("PRK-SNAP-00000001");
  });
});
