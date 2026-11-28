import crypto from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { IntegrityEventType } from "@pariksha/shared";
import { createApp } from "../src/app.js";
import { disconnectPrisma, getPrismaClient } from "../src/lib/prisma.js";
import { resetTestDatabase } from "./testDbGuard.js";
import { loginAs, seedPhase4BaseActors } from "./phase4TestHelpers.js";
import {
  createActiveProctoredExam,
  issuePreflightAndStartAttempt,
} from "./phase5TestHelpers.js";

describe("Phase 5.1 Live Proctoring Regression Suite — Fullscreen, Incident Lifecycle & Pause Ordering", () => {
  let app = createApp();
  const prisma = getPrismaClient();

  beforeEach(async () => {
    app = createApp();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it("First fullscreen exit during active attempt records one strike", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const res = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.event.countedAsStrike).toBe(true);
    expect(res.body.data.violationCount).toBe(1);
    expect(res.body.data.strikeThreshold).toBe(2);
    expect(res.body.data.remainingStrikes).toBe(1);
    expect(res.body.data.warningIssued).toBe(true);
    expect(res.body.data.autoSubmitted).toBe(false);

    const dbEvent = await prisma.integrityEvent.findUniqueOrThrow({
      where: { id: res.body.data.event.id },
    });
    expect(dbEvent.countedAsStrike).toBe(true);
    expect(dbEvent.violationNumberAfter).toBe(1);
  });

  it("First fullscreen exit pauses the attempt where required", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const res = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.paused).toBe(true);
    expect(res.body.data.attemptStatus).toBe("PAUSED");
    expect(res.body.data.pauseReason).toBe("FULLSCREEN_EXIT");

    const dbAttempt = await prisma.examAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(dbAttempt.status).toBe("PAUSED");
    expect(dbAttempt.pauseReason).toBe("FULLSCREEN_EXIT");
    expect(dbAttempt.fullscreenActive).toBe(false);
    expect(dbAttempt.violationCount).toBe(1);

    const pauseAudit = await prisma.auditLog.findFirst({
      where: { action: "EXAM_ATTEMPT_PAUSED", entityId: attemptId },
    });
    expect(pauseAudit).not.toBeNull();
  });

  it("Resume preserves existing strike count", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    const resumeRes = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: true,
        displaySurface: "monitor",
      });

    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.data.attempt.status).toBe("IN_PROGRESS");
    expect(resumeRes.body.data.attempt.violationCount).toBe(1);
    expect(resumeRes.body.data.attempt.strikeThreshold).toBe(2);
    expect(resumeRes.body.data.attempt.fullscreenActive).toBe(true);
  });

  it("Second independent fullscreen exit triggers automatic submission", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    // Exit #1 -> Strike 1/2 + PAUSED
    const exit1 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });
    expect(exit1.body.data.violationCount).toBe(1);
    expect(exit1.body.data.attemptStatus).toBe("PAUSED");

    // Restore fullscreen & resume -> closes Incident #1
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: true,
        displaySurface: "monitor",
      });

    // Exit #2 -> Strike 2/2 + AUTO_SUBMITTED
    const exit2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    expect(exit2.status).toBe(200);
    expect(exit2.body.data.violationCount).toBe(2);
    expect(exit2.body.data.autoSubmitted).toBe(true);
    expect(exit2.body.data.attemptStatus).toBe("AUTO_SUBMITTED");
    expect(exit2.body.data.receipt).not.toBeNull();
    expect(exit2.body.data.receipt.reason).toBe("VIOLATION_THRESHOLD");
  });

  it("Duplicate fullscreen events count only once", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const clientEventId = crypto.randomUUID();
    const first = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId, eventType: IntegrityEventType.FULLSCREEN_EXIT });

    // Retry with identical clientEventId + second burst event with new clientEventId
    const duplicateRetry = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId, eventType: IntegrityEventType.FULLSCREEN_EXIT });

    const burstDuplicate = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    expect(first.body.data.violationCount).toBe(1);
    expect(duplicateRetry.body.data.duplicate).toBe(true);
    expect(duplicateRetry.body.data.violationCount).toBe(1);
    expect(burstDuplicate.body.data.deduplicated).toBe(true);
    expect(burstDuplicate.body.data.violationCount).toBe(1);
    expect(burstDuplicate.body.data.autoSubmitted).toBe(false);
  });

  it("Continuous fullscreen loss does not repeatedly count", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const first = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    // Backdate Strike 1 well past the 3-second dedupWindowSeconds WITHOUT resuming fullscreen
    await prisma.integrityEvent.update({
      where: { id: first.body.data.event.id },
      data: { occurredAt: new Date(Date.now() - 45_000) },
    });

    // Repeated fullscreen-inactive heartbeats and repeated FULLSCREEN_EXIT during the same un-recovered loss
    const hb = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/heartbeat`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        sequence: 2,
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: false,
      });
    expect(hb.body.data.violationCount).toBe(1);

    const repeatedExit = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    expect(repeatedExit.body.data.deduplicated).toBe(true);
    expect(repeatedExit.body.data.violationCount).toBe(1);
    expect(repeatedExit.body.data.autoSubmitted).toBe(false);
  });

  it("Fullscreen recovery followed by a new exit counts independently", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors });
    // Configure a wide 15s dedup window to prove recovery closes Incident #1 immediately
    await admin.agent
      .patch(`/api/v1/admin/proctoring/exams/${examId}/policy`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ dedupWindowSeconds: 15, violationThreshold: 2 });

    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const s1 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });
    expect(s1.body.data.violationCount).toBe(1);

    // Recover immediately (well inside the 15s dedupWindowSeconds!)
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: true,
      });

    // Exit fullscreen again immediately -> must NOT be suppressed by pre-recovery dedup window!
    const s2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    expect(s2.body.data.deduplicated).toBe(false);
    expect(s2.body.data.violationCount).toBe(2);
    expect(s2.body.data.autoSubmitted).toBe(true);
  });

  it("Tab switch, blur and fullscreen exit from one incident count once", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const tabRes = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.TAB_SWITCH,
        metadata: { focusCycle: 1 },
      });

    const blurRes = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.WINDOW_BLUR,
        metadata: { focusCycle: 1 },
      });

    const fsRes = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
        metadata: { focusCycle: 1 },
      });

    expect(tabRes.body.data.violationCount).toBe(1);
    expect(blurRes.body.data.deduplicated).toBe(true);
    expect(blurRes.body.data.violationCount).toBe(1);
    expect(fsRes.body.data.deduplicated).toBe(true);
    expect(fsRes.body.data.violationCount).toBe(1);
    // Even though FULLSCREEN_EXIT was deduplicated into TAB_SWITCH, required fullscreen loss still pauses!
    expect(fsRes.body.data.paused).toBe(true);
    expect(fsRes.body.data.attemptStatus).toBe("PAUSED");
  });

  it("Separate tab switches count separately", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors });
    await admin.agent
      .patch(`/api/v1/admin/proctoring/exams/${examId}/policy`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ dedupWindowSeconds: 10, violationThreshold: 2 });

    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    // Cycle 1: student switches away, then returns (advancing focusCycle to 2) and switches away again
    const t1 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.TAB_SWITCH,
        metadata: { focusCycle: 1 },
      });
    expect(t1.body.data.violationCount).toBe(1);

    const t2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.TAB_SWITCH,
        metadata: { focusCycle: 2 },
      });
    expect(t2.body.data.deduplicated).toBe(false);
    expect(t2.body.data.violationCount).toBe(2);
    expect(t2.body.data.autoSubmitted).toBe(true);
  });

  it("Integrity event processing remains correct when attempt becomes paused", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    // Pause via fullscreen exit (Strike 1)
    const p1 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });
    expect(p1.body.data.attemptStatus).toBe("PAUSED");

    // In-flight distinct violation arriving while PAUSED is processed cleanly instead of rejected
    const p2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.COPY_ATTEMPT,
      });
    expect(p2.status).toBe(200);
    expect(p2.body.data.violationCount).toBe(2);
    expect(p2.body.data.autoSubmitted).toBe(true);
    expect(p2.body.data.attemptStatus).toBe("AUTO_SUBMITTED");
  });

  it("Paused examination cannot accept unauthorized answer edits", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, q1Id, q1CorrectOptionId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    const editAttempt = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q1Id,
        selectedOptionIds: [q1CorrectOptionId],
        clientSequence: 1,
      });

    expect(editAttempt.status).toBe(409);
    expect(editAttempt.body.error.code).toBe("ATTEMPT_PAUSED");
  });

  it("Camera interruption generates the configured strike", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const res = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.CAMERA_INTERRUPTED,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.event.countedAsStrike).toBe(true);
    expect(res.body.data.violationCount).toBe(1);
    expect(res.body.data.paused).toBe(true);
  });

  it("Screen-sharing interruption generates the configured strike", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    const res = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.SCREEN_SHARE_INTERRUPTED,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.event.countedAsStrike).toBe(true);
    expect(res.body.data.violationCount).toBe(1);
    expect(res.body.data.paused).toBe(true);
  });

  it("Disabled fullscreen detection does not generate strikes", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors });
    await admin.agent
      .patch(`/api/v1/admin/proctoring/exams/${examId}/policy`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ detectFullscreenExit: false, requireFullscreen: false });

    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({
      student,
      examId,
      fullscreenActive: false,
    });

    const res = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        clientEventId: crypto.randomUUID(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.event.ruleEnabled).toBe(false);
    expect(res.body.data.event.countedAsStrike).toBe(false);
    expect(res.body.data.violationCount).toBe(0);
    expect(res.body.data.paused).toBe(false);
  });

  it("Configurable thresholds are respected", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, admin } = await createActiveProctoredExam({ app, actors });
    await admin.agent
      .patch(`/api/v1/admin/proctoring/exams/${examId}/policy`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ violationThreshold: 3 });

    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    // Exit 1 -> 1/3 + PAUSED
    const e1 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });
    expect(e1.body.data.violationCount).toBe(1);
    expect(e1.body.data.remainingStrikes).toBe(2);
    expect(e1.body.data.autoSubmitted).toBe(false);

    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({ cameraActive: true, screenShareActive: true, fullscreenActive: true });

    // Exit 2 -> 2/3 + PAUSED
    const e2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });
    expect(e2.body.data.violationCount).toBe(2);
    expect(e2.body.data.remainingStrikes).toBe(1);
    expect(e2.body.data.autoSubmitted).toBe(false);

    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({ cameraActive: true, screenShareActive: true, fullscreenActive: true });

    // Exit 3 -> 3/3 + AUTO_SUBMITTED
    const e3 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });
    expect(e3.body.data.violationCount).toBe(3);
    expect(e3.body.data.autoSubmitted).toBe(true);
    expect(e3.body.data.attemptStatus).toBe("AUTO_SUBMITTED");
  });

  it("Concurrent violation requests finalize exactly once", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    // First strike via fullscreen exit, then resume
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({ cameraActive: true, screenShareActive: true, fullscreenActive: true });

    // Fire 3 concurrent independent violations on a 1/2 attempt
    const responses = await Promise.all([
      student.agent
        .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
        .set("X-CSRF-Token", student.csrf)
        .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT }),
      student.agent
        .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
        .set("X-CSRF-Token", student.csrf)
        .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.COPY_ATTEMPT }),
      student.agent
        .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
        .set("X-CSRF-Token", student.csrf)
        .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.RIGHT_CLICK_ATTEMPT }),
    ]);

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(2);

    const submissions = await prisma.examSubmission.findMany({ where: { attemptId } });
    expect(submissions).toHaveLength(1);
    expect(submissions[0]?.finalViolationCount).toBe(2);
  });

  it("Automatic submission preserves previously saved answers", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, q1Id, q1CorrectOptionId, q2Id } = await createActiveProctoredExam({
      app,
      actors,
    });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    // Save Answer 1 before Strike 1
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q1Id, selectedOptionIds: [q1CorrectOptionId], clientSequence: 1 });

    // Strike 1 (Fullscreen Exit) -> Pause -> Resume
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({ cameraActive: true, screenShareActive: true, fullscreenActive: true });

    // Save Answer 2 after Resume
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        questionId: q2Id,
        selectedOptionIds: [],
        textAnswer: "Preserved subjective response across fullscreen recovery.",
        clientSequence: 2,
      });

    // Strike 2 (Fullscreen Exit) -> Auto-submit
    const s2 = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });

    expect(s2.body.data.autoSubmitted).toBe(true);
    expect(s2.body.data.receipt.answeredCount).toBe(2);

    const savedAnswers = await prisma.examAnswer.findMany({ where: { attemptId } });
    expect(savedAnswers).toHaveLength(2);
    expect(savedAnswers.every((a) => a.isFinalized)).toBe(true);
  });

  it("Finalized answers remain immutable", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId, q1Id, q1CorrectOptionId, q2Id } = await createActiveProctoredExam({
      app,
      actors,
    });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q1Id, selectedOptionIds: [q1CorrectOptionId], clientSequence: 1 });

    // Strike 1 -> Resume -> Strike 2 -> AUTO_SUBMITTED
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/resume`)
      .set("X-CSRF-Token", student.csrf)
      .send({ cameraActive: true, screenShareActive: true, fullscreenActive: true });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/integrity-events`)
      .set("X-CSRF-Token", student.csrf)
      .send({ clientEventId: crypto.randomUUID(), eventType: IntegrityEventType.FULLSCREEN_EXIT });

    // API reject
    const apiMutate = await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q2Id, textAnswer: "Tamper attempt", clientSequence: 99 });
    expect(apiMutate.status).toBe(409);
    expect(apiMutate.body.error.code).toBe("ATTEMPT_LOCKED");

    // PostgreSQL immutability trigger rejects direct SQL UPDATE and INSERT
    await expect(
      prisma.$executeRaw`UPDATE "ExamAnswer" SET "subjectiveText" = 'SQL tamper' WHERE "attemptId" = ${attemptId}::uuid`,
    ).rejects.toThrow(/immutable/i);
  });

  it("Heartbeat fail-safe records FULLSCREEN_EXIT strike and pauses if browser suppressed DOM event", async () => {
    const actors = await seedPhase4BaseActors();
    const { examId } = await createActiveProctoredExam({ app, actors });
    const student = await loginAs(app, actors.student.email);
    const { attemptId } = await issuePreflightAndStartAttempt({ student, examId });

    // Attempt started with fullscreenActive=true; heartbeat reports fullscreenActive=false
    const hb = await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/heartbeat`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        sequence: 1,
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: false,
        connectionOnline: true,
      });

    expect(hb.status).toBe(200);
    expect(hb.body.data.violationCount).toBe(1);
    expect(hb.body.data.paused).toBe(true);
    expect(hb.body.data.status).toBe("PAUSED");
    expect(hb.body.data.pauseReason).toBe("FULLSCREEN_EXIT");
  });
});
