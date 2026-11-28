import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getPrismaClient } from "../src/lib/prisma.js";
import { futureWindowIso, loginAs, seedPhase4BaseActors } from "./phase4TestHelpers.js";
import { issuePreflightAndStartAttempt } from "./phase5TestHelpers.js";
import { assertTestDatabaseSafety, resetTestDatabase } from "./testDbGuard.js";

const app = createApp();
const prisma = getPrismaClient();

describe("Phase 6: Grading, Results, Scorecards, Exports & Analytics", () => {
  beforeEach(async () => {
    assertTestDatabaseSafety();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function createMixedExamAndQuestions(allowUnproctoredDev = true) {
    const actors = await seedPhase4BaseActors();
    const teacher = await loginAs(app, actors.teacher.email);
    const admin = await loginAs(app, actors.admin.email);
    const win = futureWindowIso(-60_000, 3_600_000);

    const createRes = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Phase 6 Mixed Grading Exam",
        instructions: "Answer all objective and subjective questions.",
        durationMinutes: 45,
        passingMarks: 6,
        maxAttempts: 3,
        allowReview: true,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    expect(createRes.status).toBe(201);
    const examId = createRes.body.data.id as string;

    // Q1: MCQ (2 marks, 0.5 negative)
    const q1 = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: "MULTIPLE_CHOICE",
        prompt: "Which HTTP status code indicates Forbidden?",
        explanation: "403 Forbidden rejects unauthorized role/resource access.",
        marks: 2,
        negativeMarks: 0.5,
        options: [
          { text: "403", isCorrect: true },
          { text: "401", isCorrect: false },
        ],
      });
    expect(q1.status).toBe(201);

    // Q2: MULTIPLE_SELECT (4 marks, 1 negative, 2 correct options out of 4)
    const q2 = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: "MULTIPLE_SELECT",
        prompt: "Select all ACID properties.",
        explanation: "Atomicity and Isolation are part of ACID.",
        marks: 4,
        negativeMarks: 1,
        options: [
          { text: "Atomicity", isCorrect: true },
          { text: "Isolation", isCorrect: true },
          { text: "Eventual", isCorrect: false },
          { text: "Volatile", isCorrect: false },
        ],
      });
    expect(q2.status).toBe(201);

    // Q3: TRUE_FALSE (1 mark, 0.25 negative)
    const q3 = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: "TRUE_FALSE",
        prompt: "PostgreSQL triggers can enforce submission immutability.",
        marks: 1,
        negativeMarks: 0.25,
        options: [
          { text: "True", isCorrect: true },
          { text: "False", isCorrect: false },
        ],
      });
    expect(q3.status).toBe(201);

    // Q4: SUBJECTIVE_SHORT (3 marks)
    const q4 = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: "SUBJECTIVE_SHORT",
        prompt: "Explain why academic grading is separated from proctoring strikes.",
        marks: 3,
      });
    expect(q4.status).toBe(201);

    const submitRes = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/submit-for-approval`)
      .set("X-CSRF-Token", teacher.csrf);
    expect(submitRes.status).toBe(200);

    const approveRes = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/approve`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        activateImmediately: true,
        allowUnproctoredDev,
        maxAttempts: 3,
        allowRetakeAfterManualSubmit: true,
        allowRetakeAfterViolation: true,
      });
    expect(approveRes.status).toBe(200);

    return {
      actors,
      teacher,
      admin,
      examId,
      q1: q1.body.data.question as { id: string; options: Array<{ id: string; text: string }> },
      q2: q2.body.data.question as { id: string; options: Array<{ id: string; text: string }> },
      q3: q3.body.data.question as { id: string; options: Array<{ id: string; text: string }> },
      q4: q4.body.data.question as { id: string },
    };
  }

  it("auto-grades MCQ, MSQ (with partial credit & negative marking), TF, tracks subjective revisions, enforces publication isolation, and generates CSV/PDF exports", async () => {
    const { actors, teacher, admin, examId, q1, q2, q3, q4 } = await createMixedExamAndQuestions();
    const student = await loginAs(app, actors.student.email);
    const otherTeacher = await loginAs(app, actors.otherTeacher.email);

    // Start attempt #1
    const { attemptId } = await issuePreflightAndStartAttempt({
      student,
      examId,
      cameraStatus: "NOT_REQUIRED",
      screenShareStatus: "NOT_REQUIRED",
    });

    // Answer Q1 correctly (+2), Q2 partially (1 correct option out of 2 => +2 with partial credit),
    // Q3 incorrectly (-0.25 with negative marking), Q4 text answer
    const saveQ1 = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q1.id,
        selectedOptionIds: [q1.options[0]!.id],
        clientSequence: 1,
      });
    expect(saveQ1.status).toBe(200);

    const saveQ2 = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q2.id,
        selectedOptionIds: [q2.options[0]!.id],
        clientSequence: 2,
      });
    expect(saveQ2.status).toBe(200);

    const saveQ3 = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q3.id,
        selectedOptionIds: [q3.options[1]!.id],
        clientSequence: 3,
      });
    expect(saveQ3.status).toBe(200);

    const saveQ4 = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q4.id,
        textAnswer: "Academic merit and integrity telemetry are audited separately.",
        clientSequence: 4,
      });
    expect(saveQ4.status).toBe(200);

    // Finalize attempt
    const submitAttempt = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({});
    expect(submitAttempt.status).toBe(200);

    // Student cannot view unpublished results
    const unpublishedList = await student.agent.get("/api/v1/student/results");
    expect(unpublishedList.status).toBe(200);
    expect(unpublishedList.body.data.results).toHaveLength(0);

    const unpublishedDetail = await student.agent.get(`/api/v1/student/results/${examId}`);
    expect(unpublishedDetail.status).toBe(403);

    // Other teacher cannot access grading or analytics
    const forbiddenGrading = await otherTeacher.agent.get(`/api/v1/teacher/exams/${examId}/grading`);
    expect(forbiddenGrading.status).toBe(403);

    // Teacher inspects attempt grading: objective auto-graded = 2 + 2 - 0.25 = 3.75
    const attemptGrading = await teacher.agent.get(
      `/api/v1/teacher/exams/${examId}/attempts/${attemptId}/grading`,
    );
    expect(attemptGrading.status).toBe(200);
    expect(attemptGrading.body.data.obtainedMarks).toBeCloseTo(3.75, 2);
    expect(attemptGrading.body.data.pendingSubjectiveCount).toBe(1);

    // Disable partial credit & negative marking and recalculate => Q2 becomes 0, Q3 becomes 0, total = 2.0
    const toggleOffPolicy = await teacher.agent
      .patch(`/api/v1/teacher/exams/${examId}/grading-policy`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        resultSelectionPolicy: "HIGHEST_SCORE",
        partialCreditEnabled: false,
        negativeMarkingEnabled: false,
      });
    expect(toggleOffPolicy.status).toBe(200);

    const afterToggleOff = await teacher.agent.get(
      `/api/v1/teacher/exams/${examId}/attempts/${attemptId}/grading`,
    );
    expect(afterToggleOff.body.data.obtainedMarks).toBeCloseTo(2, 2);

    // Re-enable partial credit & negative marking => back to 3.75
    await teacher.agent
      .patch(`/api/v1/teacher/exams/${examId}/grading-policy`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        resultSelectionPolicy: "HIGHEST_SCORE",
        partialCreditEnabled: true,
        negativeMarkingEnabled: true,
      });

    // Grade Q4 subjective question twice to verify GradeRevision history
    const gradeQ4First = await teacher.agent
      .put(`/api/v1/teacher/exams/${examId}/attempts/${attemptId}/grades/${q4.id}`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        awardedMarks: 2,
        feedback: "Good initial explanation.",
        reason: "Initial rubric pass",
      });
    expect(gradeQ4First.status).toBe(200);

    const gradeQ4Second = await teacher.agent
      .put(`/api/v1/teacher/exams/${examId}/attempts/${attemptId}/grades/${q4.id}`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        awardedMarks: 2.5,
        feedback: "Clear separation of concerns.",
        reason: "Moderation adjustment",
      });
    expect(gradeQ4Second.status).toBe(200);
    expect(gradeQ4Second.body.data.obtainedMarks).toBeCloseTo(6.25, 2);
    expect(gradeQ4Second.body.data.passed).toBe(true);
    expect(gradeQ4Second.body.data.pendingSubjectiveCount).toBe(0);

    const q4Item = (
      gradeQ4Second.body.data.questions as Array<{
        questionId: string;
        revisions: Array<{ previousMarks: number | null; newMarks: number; reason: string }>;
      }>
    ).find((q) => q.questionId === q4.id);
    expect(q4Item?.revisions.length).toBeGreaterThanOrEqual(2);
    expect(q4Item?.revisions[0]!.newMarks).toBeCloseTo(2.5, 2);
    expect(q4Item?.revisions[0]!.previousMarks).toBeCloseTo(2, 2);

    // Publish results
    const publishRes = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/results/publish`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ remarks: "Released after moderation" });
    expect(publishRes.status).toBe(200);

    // Student can now view results dashboard, scorecard, and download PDF marksheet
    const studentResults = await student.agent.get("/api/v1/student/results");
    expect(studentResults.status).toBe(200);
    expect(studentResults.body.data.results).toHaveLength(1);
    expect(studentResults.body.data.results[0].obtainedMarks).toBeCloseTo(6.25, 2);
    expect(studentResults.body.data.analytics.publishedExamsCount).toBe(1);

    const scorecard = await student.agent.get(`/api/v1/student/results/${examId}`);
    expect(scorecard.status).toBe(200);
    expect(scorecard.body.data.questions).toHaveLength(4);

    const marksheetPdf = await student.agent.get(`/api/v1/student/results/${examId}/marksheet.pdf`);
    expect(marksheetPdf.status).toBe(200);
    expect(marksheetPdf.headers["content-type"]).toContain("application/pdf");
    const pdfPayload = Buffer.isBuffer(marksheetPdf.body)
      ? marksheetPdf.body.toString("latin1")
      : String(marksheetPdf.text ?? "");
    expect(pdfPayload.startsWith("%PDF-1.4")).toBe(true);

    // Teacher CSV & PDF exports
    const csvExport = await teacher.agent.get(
      `/api/v1/teacher/exams/${examId}/results/export?format=csv`,
    );
    expect(csvExport.status).toBe(200);
    expect(csvExport.headers["content-type"]).toContain("text/csv");
    expect(csvExport.text).toContain("Student P4");
    expect(csvExport.text).toContain("6.25");

    const pdfExport = await teacher.agent.get(
      `/api/v1/teacher/exams/${examId}/results/export?format=pdf`,
    );
    expect(pdfExport.status).toBe(200);
    expect(pdfExport.headers["content-type"]).toContain("application/pdf");

    // Admin & Teacher analytics use real DB counts
    const adminAnalytics = await admin.agent.get("/api/v1/admin/analytics");
    expect(adminAnalytics.status).toBe(200);
    expect(adminAnalytics.body.data.overview.publishedResults).toBe(1);
    expect(adminAnalytics.body.data.overview.finalizedAttempts).toBe(1);

    const teacherAnalytics = await teacher.agent.get("/api/v1/teacher/exams/analytics");
    expect(teacherAnalytics.status).toBe(200);
    expect(teacherAnalytics.body.data.publishedResultsCount).toBe(1);

    // Unpublish hides results again
    const unpublishRes = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/results/unpublish`)
      .set("X-CSRF-Token", admin.csrf);
    expect(unpublishRes.status).toBe(200);
    const afterUnpublish = await student.agent.get("/api/v1/student/results");
    expect(afterUnpublish.body.data.results).toHaveLength(0);
  });

  it("supports HIGHEST_SCORE, LATEST_ATTEMPT, FIRST_ATTEMPT, and AVERAGE_SCORE official result selection policies without overwriting historical grades or penalizing violations", async () => {
    const { actors, teacher, examId, q1, q3 } = await createMixedExamAndQuestions(false);
    const student = await loginAs(app, actors.student.email);

    // Attempt #1: Score 2 (Q1 right = 2), auto-submitted by 2 violations (academic grade preserved!)
    const { attemptId: attempt1Id } = await issuePreflightAndStartAttempt({
      student,
      examId,
    });

    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attempt1Id}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q1.id, selectedOptionIds: [q1.options[0]!.id], clientSequence: 1 });

    // Trigger 2 strikes across distinct dedup groups => AUTO_SUBMITTED
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attempt1Id}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: "11111111-1111-4111-8111-111111111111",
        eventType: "COPY_ATTEMPT",
        description: "Copy attempt 1",
      });
    const strike2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attempt1Id}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: "22222222-2222-4222-8222-222222222222",
        eventType: "TAB_SWITCH",
        description: "Tab switch 2",
      });
    expect(strike2.body.data.autoSubmitted).toBe(true);

    // Attempt #2: Score 3 (Q1 = 2, Q3 = 1)
    const { attemptId: attempt2Id } = await issuePreflightAndStartAttempt({
      student,
      examId,
    });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attempt2Id}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q1.id, selectedOptionIds: [q1.options[0]!.id], clientSequence: 1 });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attempt2Id}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q3.id, selectedOptionIds: [q3.options[0]!.id], clientSequence: 2 });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attempt2Id}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({});

    // Attempt #3: Score 1 (Q3 = 1)
    const { attemptId: attempt3Id } = await issuePreflightAndStartAttempt({
      student,
      examId,
    });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attempt3Id}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q3.id, selectedOptionIds: [q3.options[0]!.id], clientSequence: 1 });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attempt3Id}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({});

    // Check HIGHEST_SCORE -> Attempt #2 (3.0)
    const highestOverview = await teacher.agent.get(`/api/v1/teacher/exams/${examId}/grading`);
    expect(highestOverview.body.data.students[0].officialAttemptId).toBe(attempt2Id);
    expect(highestOverview.body.data.students[0].obtainedMarks).toBeCloseTo(3, 2);

    // Switch to FIRST_ATTEMPT -> Attempt #1 (2.0, preserved despite violation auto-submit)
    await teacher.agent
      .patch(`/api/v1/teacher/exams/${examId}/grading-policy`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ resultSelectionPolicy: "FIRST_ATTEMPT" });
    const firstOverview = await teacher.agent.get(`/api/v1/teacher/exams/${examId}/grading`);
    expect(firstOverview.body.data.students[0].officialAttemptId).toBe(attempt1Id);
    expect(firstOverview.body.data.students[0].obtainedMarks).toBeCloseTo(2, 2);

    // Switch to LATEST_ATTEMPT -> Attempt #3 (1.0)
    await teacher.agent
      .patch(`/api/v1/teacher/exams/${examId}/grading-policy`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ resultSelectionPolicy: "LATEST_ATTEMPT" });
    const latestOverview = await teacher.agent.get(`/api/v1/teacher/exams/${examId}/grading`);
    expect(latestOverview.body.data.students[0].officialAttemptId).toBe(attempt3Id);
    expect(latestOverview.body.data.students[0].obtainedMarks).toBeCloseTo(1, 2);

    // Switch to AVERAGE_SCORE -> (2 + 3 + 1) / 3 = 2.0
    await teacher.agent
      .patch(`/api/v1/teacher/exams/${examId}/grading-policy`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ resultSelectionPolicy: "AVERAGE_SCORE" });
    const avgOverview = await teacher.agent.get(`/api/v1/teacher/exams/${examId}/grading`);
    expect(avgOverview.body.data.students[0].obtainedMarks).toBeCloseTo(2, 2);
    expect(avgOverview.body.data.students[0].attemptsCount).toBe(3);

    // Verify all 3 historical submissions and per-attempt grades remain intact in PostgreSQL
    const dbAttempts = await prisma.examAttempt.findMany({
      where: { examId },
      include: { grades: true, submission: true },
    });
    expect(dbAttempts).toHaveLength(3);
    expect(dbAttempts.every((a) => a.submission !== null && a.grades.length > 0)).toBe(true);
  });
});
