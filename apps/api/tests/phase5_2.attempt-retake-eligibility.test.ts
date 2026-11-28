import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { resetEnvCacheForTest } from "../src/config/env.js";
import { disconnectPrisma, getPrismaClient } from "../src/lib/prisma.js";
import { resetTestDatabase } from "./testDbGuard.js";
import { futureWindowIso, loginAs, seedPhase4BaseActors } from "./phase4TestHelpers.js";
import {
  createActiveProctoredExam,
  issuePreflightAndStartAttempt,
} from "./phase5TestHelpers.js";

describe("Phase 5.2 Examination Attempt Management, Retake Restrictions & Submission History", () => {
  let app = createApp();
  const prisma = getPrismaClient();

  beforeEach(async () => {
    process.env.NODE_ENV = "test";
    resetEnvCacheForTest();
    app = createApp();
    await resetTestDatabase();
  });

  afterAll(async () => {
    process.env.NODE_ENV = "test";
    resetEnvCacheForTest();
    await disconnectPrisma();
  });

  async function issueFreshPreflightToken(
    student: Awaited<ReturnType<typeof loginAs>>,
    examId: string,
  ): Promise<string> {
    const preRes = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      });
    if (preRes.status !== 201) {
      throw new Error(`Expected preflight 201, got ${preRes.status}: ${JSON.stringify(preRes.body)}`);
    }
    return preRes.body.data.preflightToken as string;
  }

  async function triggerTwoFullscreenStrikesToAutoSubmit(
    student: Awaited<ReturnType<typeof loginAs>>,
    examId: string,
    attemptId: string,
  ) {
    // Strike 1: Fullscreen exit -> PAUSED + warning
    const ev1 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: `fs-exit-1-${attemptId}`,
        eventType: "FULLSCREEN_EXIT",
        description: "Fullscreen mode exited.",
      });
    expect(ev1.status).toBe(200);
    expect(ev1.body.data.violationCount).toBe(1);
    expect(ev1.body.data.paused).toBe(true);

    // Recover and resume
    const resResume = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: true,
        displaySurface: "monitor",
      });
    expect(resResume.status).toBe(200);
    expect(resResume.body.data.attempt.violationCount).toBe(1);

    // Strike 2: Second independent fullscreen exit -> AUTO_SUBMITTED (VIOLATION_THRESHOLD)
    const ev2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: `fs-exit-2-${attemptId}`,
        eventType: "FULLSCREEN_EXIT",
        description: "Fullscreen mode exited.",
      });
    expect(ev2.status).toBe(200);
    expect(ev2.body.data.violationCount).toBe(2);
    expect(ev2.body.data.autoSubmitted).toBe(true);
    expect(ev2.body.data.attemptStatus).toBe("AUTO_SUBMITTED");
    return ev2.body.data.receipt;
  }

  it("1. Fresh examination eligibility reports NOT_ATTEMPTED, 0 used, and requiresPreflight for strict proctored exams", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const listRes = await student.agent.get("/api/v1/student/exams");
    expect(listRes.status).toBe(200);
    const item = listRes.body.data.items.find((i: { id: string }) => i.id === examId);
    expect(item).toBeDefined();
    expect(item.eligibilityStatus).toBe("PREFLIGHT_REQUIRED");
    expect(item.eligibility.attemptState).toBe("NOT_ATTEMPTED");
    expect(item.hasPreviousAttempts).toBe(false);
    expect(item.attemptsUsed).toBe(0);
    expect(item.attemptsRemaining).toBe(1);
    expect(item.canStart).toBe(true);
    expect(item.canResume).toBe(false);
    expect(item.canRetake).toBe(false);
    expect(item.requiresPreflight).toBe(true);
    expect(item.retakePolicy.allowRetakeAfterManualSubmit).toBe(false);
    expect(item.retakePolicy.allowRetakeAfterViolation).toBe(false);
  });

  it("2. Single-attempt examination submission records Attempt #1 and issues immutable receipt", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, q1Id, q1CorrectOptionId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${started.attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q1Id,
        selectedOptionIds: [q1CorrectOptionId],
        clientSequence: 1,
      });

    const subRes = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${started.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    expect(subRes.status).toBe(200);
    expect(subRes.body.data.receipt.status).toBe("SUBMITTED");
    expect(subRes.body.data.receipt.reason).toBe("MANUAL");
    expect(subRes.body.data.receipt.answeredCount).toBe(1);
    expect(subRes.body.data.receipt.receiptCode).toMatch(/^PRK-/);
  });

  it("3. Second attempt rejection after maximum attempts are exhausted", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${started.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const preflight2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      });
    expect(preflight2.status).toBe(409);
    expect(preflight2.body.error.code).toBe("ATTEMPT_LIMIT_REACHED");

    const start2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", student.csrf)
      .send({});
    expect(start2.status).toBe(409);
  });

  it("4. Authorized multiple-attempt practice examination allows repeat attempts up to maxAttempts", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({
      app,
      actors,
      allowUnproctoredDev: true,
      maxAttempts: 3,
      title: "Practice Multi-Attempt Quiz",
    });
    await admin.agent
      .patch(`/api/v1/admin/exams/${examId}/config`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        isPracticeExam: true,
        allowRetakeAfterManualSubmit: true,
        allowRetakeAfterExpiration: true,
      });

    const student = await loginAs(app, actors.student.email);

    const start1 = await student.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", student.csrf)
      .send({});
    expect(start1.status).toBe(201);
    expect(start1.body.data.attemptNumber).toBe(1);

    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${start1.body.data.id}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const detailAfter1 = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detailAfter1.body.data.eligibilityStatus).toBe("RETAKE_AVAILABLE");
    expect(detailAfter1.body.data.hasPreviousAttempts).toBe(true);
    expect(detailAfter1.body.data.attemptsUsed).toBe(1);
    expect(detailAfter1.body.data.attemptsRemaining).toBe(2);
    expect(detailAfter1.body.data.canRetake).toBe(true);

    const start2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmRetake: true });
    expect(start2.status).toBe(201);
    expect(start2.body.data.attemptNumber).toBe(2);
  });

  it("5. Previously submitted examination status reports ALREADY_SUBMITTED with receipt and 0 remaining attempts", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    const sub = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${started.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.eligibilityStatus).toBe("ALREADY_SUBMITTED");
    expect(detail.body.data.hasPreviousAttempts).toBe(true);
    expect(detail.body.data.canStart).toBe(false);
    expect(detail.body.data.canRetake).toBe(false);
    expect(detail.body.data.attemptsUsed).toBe(1);
    expect(detail.body.data.attemptsRemaining).toBe(0);
    expect(detail.body.data.latestAttemptStatus).toBe("SUBMITTED");
    expect(detail.body.data.latestSubmissionReason).toBe("MANUAL");
    expect(detail.body.data.latestReceiptCode).toBe(sub.body.data.receipt.receiptCode);
  });

  it("6. Violation-based automatic submission records AUTO_SUBMITTED and VIOLATION_THRESHOLD with finalViolationCount = 2", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    const receipt = await triggerTwoFullscreenStrikesToAutoSubmit(
      student,
      examId,
      started.attemptId,
    );

    expect(receipt.status).toBe("AUTO_SUBMITTED");
    expect(receipt.reason).toBe("VIOLATION_THRESHOLD");
    expect(receipt.finalViolationCount).toBe(2);

    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.body.data.eligibilityStatus).toBe("AUTO_SUBMITTED");
    expect(detail.body.data.latestSubmissionReason).toBe("VIOLATION_THRESHOLD");
  });

  it("7. Retake rejection after violation-based submission", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    await triggerTwoFullscreenStrikesToAutoSubmit(student, examId, started.attemptId);

    const pre2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      });
    expect(pre2.status).toBe(409);
    expect(pre2.body.error.code).toBe("RETAKE_RESTRICTED_VIOLATION");
  });

  it("8. Retake rejection even when normal attempts remain (maxAttempts = 3, used = 1, VIOLATION_THRESHOLD)", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 3,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    await triggerTwoFullscreenStrikesToAutoSubmit(student, examId, started.attemptId);

    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.body.data.attemptsUsed).toBe(1);
    expect(detail.body.data.maxAttempts).toBe(3);
    expect(detail.body.data.attemptsRemaining).toBe(0);
    expect(detail.body.data.canStart).toBe(false);
    expect(detail.body.data.canRetake).toBe(false);
    expect(detail.body.data.eligibilityStatus).toBe("AUTO_SUBMITTED");
    expect(detail.body.data.eligibility.retakeRestrictionCode).toBe("RETAKE_RESTRICTED_VIOLATION");

    const pre2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      });
    expect(pre2.status).toBe(409);
    expect(pre2.body.error.code).toBe("RETAKE_RESTRICTED_VIOLATION");
  });

  it("9. Administrator-authorized retake unlocks RETAKE_AUTHORIZED and creates Attempt #2 while still requiring preflight", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    await triggerTwoFullscreenStrikesToAutoSubmit(student, examId, started.attemptId);

    const grantRes = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Verified Safari display sleep hardware event during physical exam.",
      });
    expect(grantRes.status).toBe(201);
    expect(grantRes.body.data.status).toBe("ACTIVE");
    expect(grantRes.body.data.remainingAttempts).toBe(1);

    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.body.data.eligibilityStatus).toBe("RETAKE_AUTHORIZED");
    expect(detail.body.data.canStart).toBe(true);
    expect(detail.body.data.canRetake).toBe(true);
    expect(detail.body.data.requiresPreflight).toBe(true);
    expect(detail.body.data.attemptsRemaining).toBe(1);

    // Retake still enforces mandatory preflight handshake!
    const noPreflightStart = await student.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmRetake: true });
    expect(noPreflightStart.status).toBe(409);
    expect(noPreflightStart.body.error.code).toBe("PREFLIGHT_REQUIRED");

    // With fresh preflight handshake, Attempt #2 starts cleanly
    const attempt2 = await issuePreflightAndStartAttempt({ student, examId });
    expect(attempt2.attempt.attemptNumber).toBe(2);
    expect(attempt2.attempt.violationCount).toBe(0);
  });

  it("10. Student cannot authorize a retake (403 FORBIDDEN)", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    const res = await student.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Self-grant attempt",
      });
    expect(res.status).toBe(403);
  });

  it("11. Teacher cannot override administrator retake restrictions or directly authorize retakes (403 FORBIDDEN)", async () => {
    const actors = await seedPhase4BaseActors();
    const teacher = await loginAs(app, actors.teacher.email);
    const win = futureWindowIso(-60_000, 3_600_000);

    // Teacher tries to smuggle allowRetakeAfterViolation on draft creation
    const createOverride = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Teacher Override Attempt",
        durationMinutes: 30,
        passingMarks: 1,
        maxAttempts: 2,
        allowRetakeAfterViolation: true,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    expect(createOverride.status).toBe(403);
    expect(createOverride.body.error.code).toBe("TEACHER_RETAKE_OVERRIDE_FORBIDDEN");

    const { examId } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });

    // Teacher tries to call admin retake endpoint or teacher retake-authorizations endpoint
    const adminEndpointRes = await teacher.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Teacher trying admin endpoint",
      });
    expect(adminEndpointRes.status).toBe(403);

    const teacherAuthEndpointRes = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Teacher trying direct retake authorization",
      });
    expect(teacherAuthEndpointRes.status).toBe(403);
    expect(teacherAuthEndpointRes.body.error.code).toBe("TEACHER_RETAKE_OVERRIDE_FORBIDDEN");
  });

  it("12. Authorization is strictly scoped to the specified student and examination", async () => {
    const actors = await seedPhase4BaseActors();
    await prisma.enrollment.create({
      data: { courseId: actors.course.id, studentId: actors.otherStudent.id, status: "ACTIVE" },
    });

    const examA = await createActiveProctoredExam({ app, actors, maxAttempts: 1, title: "Exam A" });
    const examB = await createActiveProctoredExam({ app, actors, maxAttempts: 1, title: "Exam B" });

    const student1 = await loginAs(app, actors.student.email);
    const student2 = await loginAs(app, actors.otherStudent.email);

    // Both students exhaust Exam A, student1 also exhausts Exam B
    const s1A = await issuePreflightAndStartAttempt({ student: student1, examId: examA.examId });
    await student1.agent
      .post(`/api/v1/student/exams/${examA.examId}/attempts/${s1A.attemptId}/submit`)
      .set("X-CSRF-Token", student1.csrf)
      .send({ confirmSubmit: true });

    const s2A = await issuePreflightAndStartAttempt({ student: student2, examId: examA.examId });
    await student2.agent
      .post(`/api/v1/student/exams/${examA.examId}/attempts/${s2A.attemptId}/submit`)
      .set("X-CSRF-Token", student2.csrf)
      .send({ confirmSubmit: true });

    const s1B = await issuePreflightAndStartAttempt({ student: student1, examId: examB.examId });
    await student1.agent
      .post(`/api/v1/student/exams/${examB.examId}/attempts/${s1B.attemptId}/submit`)
      .set("X-CSRF-Token", student1.csrf)
      .send({ confirmSubmit: true });

    // Admin authorizes retake ONLY for student1 on Exam A
    await examA.admin.agent
      .post(`/api/v1/admin/exams/${examA.examId}/retake-authorizations`)
      .set("X-CSRF-Token", examA.admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Authorized strictly for student 1 on Exam A.",
      });

    // Student 2 on Exam A remains blocked
    const s2DetailA = await student2.agent.get(`/api/v1/student/exams/${examA.examId}`);
    expect(s2DetailA.body.data.canRetake).toBe(false);

    // Student 1 on Exam B remains blocked
    const s1DetailB = await student1.agent.get(`/api/v1/student/exams/${examB.examId}`);
    expect(s1DetailB.body.data.canRetake).toBe(false);

    // Student 1 on Exam A is authorized
    const s1DetailA = await student1.agent.get(`/api/v1/student/exams/${examA.examId}`);
    expect(s1DetailA.body.data.canRetake).toBe(true);
    expect(s1DetailA.body.data.eligibilityStatus).toBe("RETAKE_AUTHORIZED");
  });

  it("13. Expired retake authorization rejection", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    const first = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${first.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const grant = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Time-bounded retake window.",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
    expect(grant.status).toBe(201);

    // Expire authorization in PostgreSQL
    await prisma.examRetakeAuthorization.update({
      where: { id: grant.body.data.id },
      data: { expiresAt: new Date(Date.now() - 5_000) },
    });

    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.body.data.canRetake).toBe(false);
    expect(detail.body.data.eligibilityStatus).toBe("ALREADY_SUBMITTED");
    expect(detail.body.data.retakeRestrictionReason).toContain("expired");

    const pre2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      });
    expect(pre2.status).toBe(409);
  });

  it("14. Revoked retake authorization rejection", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    const first = await issuePreflightAndStartAttempt({ student, examId });
    await triggerTwoFullscreenStrikesToAutoSubmit(student, examId, first.attemptId);

    const grant = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Provisional grant pending review.",
      });
    expect(grant.status).toBe(201);

    const revoke = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations/${grant.body.data.id}/revoke`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ reason: "Evidence contradicted appeal." });
    expect(revoke.status).toBe(200);
    expect(revoke.body.data.status).toBe("REVOKED");

    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.body.data.canRetake).toBe(false);
    expect(detail.body.data.eligibilityStatus).toBe("AUTO_SUBMITTED");

    const pre2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      });
    expect(pre2.status).toBe(409);
    expect(pre2.body.error.code).toBe("RETAKE_RESTRICTED_VIOLATION");
  });

  it("15. Single-use authorization consumption blocks a third attempt after Attempt #2 completes", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    const first = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${first.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const grant = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "One-time retake approved.",
      });

    const second = await issuePreflightAndStartAttempt({ student, examId });
    expect(second.attempt.attemptNumber).toBe(2);

    const authAfterStart = await prisma.examRetakeAuthorization.findUniqueOrThrow({
      where: { id: grant.body.data.id },
    });
    expect(authAfterStart.consumedAttempts).toBe(1);

    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${second.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    // Third attempt is rejected because single-use authorization is now CONSUMED (1/1)
    const pre3 = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      });
    expect(pre3.status).toBe(409);
    expect(pre3.body.error.code).toBe("ATTEMPT_LIMIT_REACHED");
  });

  it("16. Concurrent retake authorization consumption creates exactly one attempt and consumes at most 1 slot", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    const first = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${first.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const grant = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Concurrency race verification.",
      });

    const [tokenA, tokenB] = await Promise.all([
      issueFreshPreflightToken(student, examId),
      issueFreshPreflightToken(student, examId),
    ]);

    const [resA, resB] = await Promise.all([
      student.agent
        .post(`/api/v1/student/exams/${examId}/start`)
        .set("X-CSRF-Token", student.csrf)
        .send({ preflightToken: tokenA, confirmRetake: true }),
      student.agent
        .post(`/api/v1/student/exams/${examId}/start`)
        .set("X-CSRF-Token", student.csrf)
        .send({ preflightToken: tokenB, confirmRetake: true }),
    ]);

    expect([200, 201]).toContain(resA.status);
    expect([200, 201]).toContain(resB.status);
    expect(resA.body.data.id).toBe(resB.body.data.id);

    const totalAttempts = await prisma.examAttempt.count({
      where: { examId, studentId: actors.student.id },
    });
    expect(totalAttempts).toBe(2);

    const authRow = await prisma.examRetakeAuthorization.findUniqueOrThrow({
      where: { id: grant.body.data.id },
    });
    expect(authRow.consumedAttempts).toBe(1);
  });

  it("17. Existing active attempt resumes without duplication across repeated /start calls", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors, maxAttempts: 3 });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });
    const resumeCall = await student.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", student.csrf)
      .send({});

    expect(resumeCall.status).toBe(200);
    expect(resumeCall.body.data.id).toBe(started.attemptId);
    expect(resumeCall.body.data.attemptNumber).toBe(1);

    const count = await prisma.examAttempt.count({
      where: { examId, studentId: actors.student.id },
    });
    expect(count).toBe(1);
  });

  it("18. Existing paused attempt requires media/fullscreen recovery and cannot be bypassed by starting a new attempt", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, q1Id, q1CorrectOptionId } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 3,
    });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });

    // Trigger Strike 1 fullscreen exit -> PAUSED
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${started.attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: "pause-ev-1",
        eventType: "FULLSCREEN_EXIT",
      });

    // Listing shows PAUSED with canResume = true and canStart = false
    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.body.data.eligibilityStatus).toBe("PAUSED");
    expect(detail.body.data.canResume).toBe(true);
    expect(detail.body.data.canStart).toBe(false);

    // Calling /start returns the same PAUSED attempt (200), not a fresh Attempt #2
    const startAgain = await student.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", student.csrf)
      .send({});
    expect(startAgain.status).toBe(200);
    expect(startAgain.body.data.id).toBe(started.attemptId);
    expect(startAgain.body.data.status).toBe("PAUSED");

    // Saving answers while PAUSED is blocked with 409 ATTEMPT_PAUSED until POST /resume succeeds
    const blockedSave = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${started.attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q1Id,
        selectedOptionIds: [q1CorrectOptionId],
        clientSequence: 1,
      });
    expect(blockedSave.status).toBe(409);
    expect(blockedSave.body.error.code).toBe("ATTEMPT_PAUSED");
  });

  it("19. Direct API retake bypass rejection across logout/re-login and manual-retake policy disablement", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({
      app,
      actors,
      allowUnproctoredDev: true,
      maxAttempts: 3,
    });
    await admin.agent
      .patch(`/api/v1/admin/exams/${examId}/config`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ allowRetakeAfterManualSubmit: false });

    const studentSession1 = await loginAs(app, actors.student.email);
    const start1 = await studentSession1.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", studentSession1.csrf)
      .send({});
    await studentSession1.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${start1.body.data.id}/submit`)
      .set("X-CSRF-Token", studentSession1.csrf)
      .send({ confirmSubmit: true });

    // Log out and sign back in -> consumed attempt remains persisted, direct POST /start rejected
    await studentSession1.agent
      .post("/api/v1/auth/logout")
      .set("X-CSRF-Token", studentSession1.csrf);

    const studentSession2 = await loginAs(app, actors.student.email);
    const bypassStart = await studentSession2.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", studentSession2.csrf)
      .send({ confirmRetake: true });

    expect(bypassStart.status).toBe(409);
    expect(bypassStart.body.error.code).toBe("RETAKE_DISABLED_BY_POLICY");
  });

  it("20. Replayed preflight handshake cannot authorize an additional attempt", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors, maxAttempts: 2 });
    const student = await loginAs(app, actors.student.email);

    const first = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${first.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const replay = await student.agent
      .post(`/api/v1/student/exams/${examId}/start`)
      .set("X-CSRF-Token", student.csrf)
      .send({ preflightToken: first.preflight.preflightToken, confirmRetake: true });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("PREFLIGHT_REPLAYED");
  });

  it("21. Attempt count remains unchanged after repeated GET refreshes of exam, attempt, and history endpoints", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors, maxAttempts: 2 });
    const student = await loginAs(app, actors.student.email);

    const started = await issuePreflightAndStartAttempt({ student, examId });

    for (let i = 0; i < 3; i += 1) {
      await student.agent.get("/api/v1/student/exams");
      await student.agent.get(`/api/v1/student/exams/${examId}`);
      await student.agent.get(`/api/v1/student/exams/${examId}/attempts`);
      await student.agent.get(`/api/v1/student/exams/${examId}/attempts/${started.attemptId}`);
    }

    const detail = await student.agent.get(`/api/v1/student/exams/${examId}`);
    expect(detail.body.data.attemptsUsed).toBe(1);
    expect(
      await prisma.examAttempt.count({ where: { examId, studentId: actors.student.id } }),
    ).toBe(1);
  });

  it("22. Historical submission receipts remain individually accessible and are never overwritten by newer retakes", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    // Attempt #1 auto-submitted for violation
    const att1 = await issuePreflightAndStartAttempt({ student, examId });
    const receipt1 = await triggerTwoFullscreenStrikesToAutoSubmit(
      student,
      examId,
      att1.attemptId,
    );

    // Admin authorizes Attempt #2, which is manually submitted
    await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Approved retake to test multi-receipt history.",
      });

    const att2 = await issuePreflightAndStartAttempt({ student, examId });
    const sub2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${att2.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });
    const receipt2 = sub2.body.data.receipt;

    expect(receipt1.receiptCode).not.toBe(receipt2.receiptCode);

    // History lists BOTH attempts with distinct receipts and does not leak unpublished scores
    const historyRes = await student.agent.get(`/api/v1/student/exams/${examId}/attempts`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.attempts).toHaveLength(2);
    expect(historyRes.body.data.attempts[0].attemptNumber).toBe(2);
    expect(historyRes.body.data.attempts[0].receiptCode).toBe(receipt2.receiptCode);
    expect(historyRes.body.data.attempts[0].retakeAuthorized).toBe(true);
    expect(historyRes.body.data.attempts[1].attemptNumber).toBe(1);
    expect(historyRes.body.data.attempts[1].receiptCode).toBe(receipt1.receiptCode);
    expect(historyRes.body.data.attempts[1].publishedResult).toBeNull();

    // Direct receipt endpoint for Attempt #1 still returns Receipt #1 intact
    const getRec1 = await student.agent.get(
      `/api/v1/student/exams/${examId}/attempts/${att1.attemptId}/receipt`,
    );
    expect(getRec1.status).toBe(200);
    expect(getRec1.body.data.receiptCode).toBe(receipt1.receiptCode);
    expect(getRec1.body.data.reason).toBe("VIOLATION_THRESHOLD");
  });

  it("23. Previous finalized answers remain immutable after a subsequent retake attempt is created", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, q1Id, q1CorrectOptionId, q2Id, admin } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const att1 = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${att1.attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q2Id,
        selectedOptionIds: [],
        textAnswer: "Immutable Attempt 1 Answer",
        clientSequence: 1,
      });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${att1.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Verify Attempt 1 answer immutability.",
      });

    const att2 = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${att2.attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q1Id,
        selectedOptionIds: [q1CorrectOptionId],
        clientSequence: 1,
      });

    // Attempt 1 cannot be edited via API (409 ATTEMPT_LOCKED) or direct SQL (trigger raises P0001)
    const mutateViaApi = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${att1.attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q2Id,
        selectedOptionIds: [],
        textAnswer: "Tampered",
        clientSequence: 99,
      });
    expect(mutateViaApi.status).toBe(409);
    expect(mutateViaApi.body.error.code).toBe("ATTEMPT_LOCKED");

    await expect(
      prisma.examAnswer.updateMany({
        where: { attemptId: att1.attemptId },
        data: { subjectiveText: "SQL Tamper" },
      }),
    ).rejects.toThrow();
  });

  it("24. Previous integrity logs remain preserved with original strike counts when a retake is authorized", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin, teacher } = await createActiveProctoredExam({
      app,
      actors,
      maxAttempts: 1,
    });
    const student = await loginAs(app, actors.student.email);

    const att1 = await issuePreflightAndStartAttempt({ student, examId });
    await triggerTwoFullscreenStrikesToAutoSubmit(student, examId, att1.attemptId);

    await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Preserving prior integrity events.",
      });

    const att2 = await issuePreflightAndStartAttempt({ student, examId });
    expect(att2.attempt.attemptNumber).toBe(2);

    const att1Row = await prisma.examAttempt.findUniqueOrThrow({ where: { id: att1.attemptId } });
    expect(att1Row.violationCount).toBe(2);
    expect(att1Row.status).toBe("AUTO_SUBMITTED");

    const att1Events = await prisma.integrityEvent.findMany({
      where: { attemptId: att1.attemptId, countedAsStrike: true },
    });
    expect(att1Events).toHaveLength(2);

    // Teacher visibility roll-up shows both attempts and preserved violations
    const teacherOverview = await teacher.agent.get(
      `/api/v1/teacher/exams/${examId}/student-attempt-history`,
    );
    expect(teacherOverview.status).toBe(200);
    const stuSummary = teacherOverview.body.data.students.find(
      (s: { student: { id: string } }) => s.student.id === actors.student.id,
    );
    expect(stuSummary.totalAttempts).toBe(2);
    expect(stuSummary.automaticSubmissions).toBe(1);
    expect(stuSummary.totalViolations).toBe(2);
  });

  it("25. Student cannot access another student's attempt history or submission receipts (403 FORBIDDEN)", async () => {
    const actors = await seedPhase4BaseActors();
    await prisma.enrollment.create({
      data: { courseId: actors.course.id, studentId: actors.otherStudent.id, status: "ACTIVE" },
    });

    const { examId } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student1 = await loginAs(app, actors.student.email);
    const student2 = await loginAs(app, actors.otherStudent.email);

    const att1 = await issuePreflightAndStartAttempt({ student: student1, examId });
    await student1.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${att1.attemptId}/submit`)
      .set("X-CSRF-Token", student1.csrf)
      .send({ confirmSubmit: true });

    // Student 2 tries querying Student 1's attempt history via ?studentId=... -> 403
    const crossHistory = await student2.agent.get(
      `/api/v1/student/exams/${examId}/attempts?studentId=${actors.student.id}`,
    );
    expect(crossHistory.status).toBe(403);
    expect(crossHistory.body.error.code).toBe("ATTEMPT_FORBIDDEN");

    // Student 2's own history for Exam returns 0 attempts (never leaks Student 1's rows)
    const ownHistory = await student2.agent.get(`/api/v1/student/exams/${examId}/attempts`);
    expect(ownHistory.status).toBe(200);
    expect(ownHistory.body.data.attempts).toHaveLength(0);

    // Student 2 tries reading Student 1's receipt directly -> 403
    const crossReceipt = await student2.agent.get(
      `/api/v1/student/exams/${examId}/attempts/${att1.attemptId}/receipt`,
    );
    expect(crossReceipt.status).toBe(403);
  });

  it("28. Retake audit log records the actual initiating administrator on grant and revocation", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    const first = await issuePreflightAndStartAttempt({ student, examId });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${first.attemptId}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({ confirmSubmit: true });

    const grant = await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Audited retake grant.",
      });
    expect(grant.status).toBe(201);

    await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations/${grant.body.data.id}/revoke`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ reason: "Audited revocation." });

    const grantAudit = await prisma.auditLog.findFirst({
      where: {
        action: "EXAM_RETAKE_AUTHORIZED",
        entityId: grant.body.data.id,
      },
    });
    expect(grantAudit).not.toBeNull();
    expect(grantAudit!.actorId).toBe(actors.admin.id);
    expect(grantAudit!.actorRole).toBe("ADMIN");

    const revokeAudit = await prisma.auditLog.findFirst({
      where: {
        action: "EXAM_RETAKE_AUTHORIZATION_REVOKED",
        entityId: grant.body.data.id,
      },
    });
    expect(revokeAudit).not.toBeNull();
    expect(revokeAudit!.actorId).toBe(actors.admin.id);
    expect(revokeAudit!.actorRole).toBe("ADMIN");
  });

  it("30. Existing two-strike proctoring behavior remains intact on authorized retake Attempt #2", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors, maxAttempts: 1 });
    const student = await loginAs(app, actors.student.email);

    const att1 = await issuePreflightAndStartAttempt({ student, examId });
    await triggerTwoFullscreenStrikesToAutoSubmit(student, examId, att1.attemptId);

    await admin.agent
      .post(`/api/v1/admin/exams/${examId}/retake-authorizations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        studentId: actors.student.id,
        permittedAttempts: 1,
        reason: "Verify two-strike enforcement on Attempt #2.",
      });

    const att2 = await issuePreflightAndStartAttempt({ student, examId });
    const receipt2 = await triggerTwoFullscreenStrikesToAutoSubmit(
      student,
      examId,
      att2.attemptId,
    );

    expect(receipt2.attemptNumber).toBe(2);
    expect(receipt2.status).toBe("AUTO_SUBMITTED");
    expect(receipt2.reason).toBe("VIOLATION_THRESHOLD");
    expect(receipt2.finalViolationCount).toBe(2);
  });
});
