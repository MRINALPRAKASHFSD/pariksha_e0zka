import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getEnv, resetEnvCacheForTest } from "../src/config/env.js";
import { assertUploadedFilesClean, validateUploadedFile } from "../src/lib/fileSecurity.js";
import { generateSimplePdf, normalizePdfText, sanitizeCsvCell } from "../src/lib/pdfGenerator.js";
import { getPrismaClient } from "../src/lib/prisma.js";
import { assertDevelopmentEnvironment } from "../scripts/dev-account-cli.js";
import { futureWindowIso, loginAs, seedPhase4BaseActors } from "./phase4TestHelpers.js";
import { issuePreflightAndStartAttempt } from "./phase5TestHelpers.js";
import { assertTestDatabaseSafety, resetTestDatabase } from "./testDbGuard.js";

const app = createApp();
const prisma = getPrismaClient();

describe("Phase 7 Comprehensive Security, Grading Audit, PDF Reliability & Performance", () => {
  beforeEach(async () => {
    assertTestDatabaseSafety();
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enforces incomplete subjective rejection, allowReview key hiding, and blocks silent published-result mutation on retakes", async () => {
    const actors = await seedPhase4BaseActors();
    const teacher = await loginAs(app, actors.teacher.email);
    const admin = await loginAs(app, actors.admin.email);
    const student = await loginAs(app, actors.student.email);
    const otherStudent = await loginAs(app, actors.otherStudent.email);
    const win = futureWindowIso(-60_000, 3_600_000);

    const createRes = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Phase 7 Publication & Retake Audit",
        durationMinutes: 30,
        passingMarks: 4,
        maxAttempts: 2,
        isPracticeExam: true,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    expect(createRes.status).toBe(201);
    const examId = createRes.body.data.id as string;

    const q1 = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: "MULTIPLE_CHOICE",
        prompt: "Question 1",
        explanation: "Secret answer explanation.",
        marks: 4,
        negativeMarks: 1,
        options: [
          { text: "Correct", isCorrect: true },
          { text: "Wrong", isCorrect: false },
        ],
      });
    const q1Data = q1.body.data.question as { id: string; options: Array<{ id: string }> };

    const q2 = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: "SUBJECTIVE_SHORT",
        prompt: "Question 2 subjective",
        marks: 4,
      });
    const q2Id = q2.body.data.question.id as string;

    await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/submit-for-approval`)
      .set("X-CSRF-Token", teacher.csrf);
    await admin.agent
      .post(`/api/v1/admin/exams/${examId}/approve`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        activateImmediately: true,
        allowUnproctoredDev: true,
        maxAttempts: 2,
        isPracticeExam: true,
        allowRetakeAfterManualSubmit: true,
      });

    // Empty analytics check (0 attempts)
    const emptyAnalytics = await teacher.agent.get(`/api/v1/teacher/exams/${examId}/analytics`);
    expect(emptyAnalytics.status).toBe(200);
    expect(emptyAnalytics.body.data.meanPercentage).toBe(0);
    expect(emptyAnalytics.body.data.passRate).toBe(0);

    // Attempt #1: answer Q1 WRONG (-1 clamped to 0 overall) + submit
    const { attemptId: att1Id } = await issuePreflightAndStartAttempt({
      student,
      examId,
      cameraStatus: "NOT_REQUIRED",
      screenShareStatus: "NOT_REQUIRED",
    });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${att1Id}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q1Data.id, selectedOptionIds: [q1Data.options[1]!.id], clientSequence: 1 });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${att1Id}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({});

    // Check total score clamps to 0 even when objective marks is -1
    const att1Grading = await teacher.agent.get(
      `/api/v1/teacher/exams/${examId}/attempts/${att1Id}/grading`,
    );
    expect(att1Grading.body.data.obtainedMarks).toBe(0);

    // Reject publishing while subjective Q2 is ungraded
    const incompletePublish = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/results/publish`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({});
    expect(incompletePublish.status).toBe(409);
    expect(incompletePublish.body.error.code).toBe("INCOMPLETE_SUBJECTIVE_GRADING");

    // Grade Q2 out-of-bounds rejected (negative or > maxMarks)
    const badMax = await teacher.agent
      .put(`/api/v1/teacher/exams/${examId}/attempts/${att1Id}/grades/${q2Id}`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ awardedMarks: 5 });
    expect(badMax.status).toBe(400);

    const badMin = await teacher.agent
      .put(`/api/v1/teacher/exams/${examId}/attempts/${att1Id}/grades/${q2Id}`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ awardedMarks: -1 });
    expect(badMin.status).toBe(400);

    // Concurrent subjective grading writes serialize safely on FOR UPDATE lock
    const [gA, gB] = await Promise.all([
      teacher.agent
        .put(`/api/v1/teacher/exams/${examId}/attempts/${att1Id}/grades/${q2Id}`)
        .set("X-CSRF-Token", teacher.csrf)
        .send({ awardedMarks: 3.334, feedback: "First pass", reason: "Concurrent A" }),
      teacher.agent
        .put(`/api/v1/teacher/exams/${examId}/attempts/${att1Id}/grades/${q2Id}`)
        .set("X-CSRF-Token", teacher.csrf)
        .send({ awardedMarks: 3.666, feedback: "Moderated", reason: "Concurrent B" }),
    ]);
    expect([200]).toContain(gA.status);
    expect([200]).toContain(gB.status);

    // Explicitly set deterministic final mark for Att #1 Q2 = 3.5 (Total = max(0, -1 + 3.5) = 2.5)
    await teacher.agent
      .put(`/api/v1/teacher/exams/${examId}/attempts/${att1Id}/grades/${q2Id}`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ awardedMarks: 3.5, feedback: "Finalized", reason: "Rubric locked" });

    // Disable allowReview before publishing to verify key & explanation suppression
    await teacher.agent
      .patch(`/api/v1/teacher/exams/${examId}/grading-policy`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ allowReview: false });

    const publishRes = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/results/publish`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({});
    expect(publishRes.status).toBe(200);

    // Idempotent recalculate keeps revision count stable when objective score is unchanged
    const revisionsBefore = await prisma.gradeRevision.count({ where: { attemptId: att1Id } });
    await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/results/recalculate`)
      .set("X-CSRF-Token", teacher.csrf);
    const revisionsAfter = await prisma.gradeRevision.count({ where: { attemptId: att1Id } });
    expect(revisionsAfter).toBe(revisionsBefore);

    // Verify allowReview=false hides isCorrect & explanation from student scorecard
    const hiddenKeyScorecard = await student.agent.get(`/api/v1/student/results/${examId}`);
    expect(hiddenKeyScorecard.status).toBe(200);
    expect(hiddenKeyScorecard.body.data.questions[0].explanation).toBeNull();
    expect(hiddenKeyScorecard.body.data.questions[0].options[0].isCorrect).toBeUndefined();

    // Student cannot read another student's result or marksheet PDF
    const otherRes = await otherStudent.agent.get(`/api/v1/student/results/${examId}`);
    expect([403, 404]).toContain(otherRes.status);
    const otherPdf = await otherStudent.agent.get(`/api/v1/student/results/${examId}/marksheet.pdf`);
    expect([403, 404]).toContain(otherPdf.status);

    // CRITICAL RETAKE AUDIT: Student completes higher-scoring Attempt #2 AFTER Attempt #1 was published.
    // Published official Result MUST NOT silently change automatically!
    const { attemptId: att2Id } = await issuePreflightAndStartAttempt({
      student,
      examId,
      cameraStatus: "NOT_REQUIRED",
      screenShareStatus: "NOT_REQUIRED",
    });
    await student.agent
      .put(`/api/v1/student/exams/${examId}/attempts/${att2Id}/answers`)
      .set("X-CSRF-Token", student.csrf)
      .send({ questionId: q1Data.id, selectedOptionIds: [q1Data.options[0]!.id], clientSequence: 1 });
    await student.agent
      .post(`/api/v1/student/exams/${examId}/attempts/${att2Id}/submit`)
      .set("X-CSRF-Token", student.csrf)
      .send({});

    const publishedAfterRetake = await student.agent.get(`/api/v1/student/results/${examId}`);
    expect(publishedAfterRetake.body.data.result.attemptId).toBe(att1Id);
    expect(publishedAfterRetake.body.data.result.obtainedMarks).toBeCloseTo(2.5, 2);

    // Complete Q2 on Attempt #2 and explicitly re-publish => now official updates to Attempt #2
    await teacher.agent
      .put(`/api/v1/teacher/exams/${examId}/attempts/${att2Id}/grades/${q2Id}`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({ awardedMarks: 4, feedback: "Full subjective credit", reason: "Retake evaluation" });
    await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/results/publish`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({});

    const afterExplicitRepublish = await student.agent.get(`/api/v1/student/results/${examId}`);
    expect(afterExplicitRepublish.body.data.result.attemptId).toBe(att2Id);
    expect(afterExplicitRepublish.body.data.result.obtainedMarks).toBeCloseTo(8, 2);
  });

  it("handles Unicode, long titles, multi-page PDF generation, CSV formula injection, and upload/env security guards", async () => {
    // CSV formula neutralization
    expect(sanitizeCsvCell("=CMD|'calc'!A0")).toBe(`"'=CMD|'calc'!A0"`);
    expect(sanitizeCsvCell("+1+1")).toBe(`"'+1+1"`);
    expect(sanitizeCsvCell("-2+3")).toBe(`"'-2+3"`);
    expect(sanitizeCsvCell("@SUM(A1:A2)")).toBe(`"'@SUM(A1:A2)"`);

    // Unicode / diacritic folding in WinAnsi PDF
    const normalized = normalizePdfText("José García-Müller — Exam (Final) \\ Test");
    expect(normalized).toContain("José García-Müller - Exam \\(Final\\) \\\\ Test");

    // Multi-page PDF stress test (65 lines forcing >= 2 pages + long unbroken token)
    const lines = Array.from({ length: 65 }, (_, idx) => ({
      text: `Candidate #${idx + 1}: María-José-Fernández-González-Von-Hohenzollern | Receipt: PRK-20261128-${String(idx + 1).padStart(8, "0")} | VeryLongIdentifierTokenWithoutSpaces_${"X".repeat(90)}`,
      size: 10,
      spacingAfter: 4,
    }));
    const pdfBuf = await generateSimplePdf({
      title: `Institutional Gradebook Report — ${"Comprehensive Assessment Verification ".repeat(3)}`,
      subtitle: "Unicode & Multi-Page Pagination Stress Verification",
      lines,
    });
    const pdfStr = pdfBuf.toString("latin1");
    expect(pdfStr.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdfStr.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdfStr).toContain("/FontDescriptor");
    expect(pdfStr).toContain("/Count ");
    expect(pdfStr).toContain("xref");
    expect(pdfStr).toContain("startxref");

    // Upload security: reject executable disguised as PDF
    expect(() =>
      validateUploadedFile({
        originalname: "../../evil.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.from("MZ\x90\x00\x03\x00"),
        size: 6,
      }),
    ).toThrow(/Executable binary content/i);

    // Malware scan required without configured command fails closed
    const prevReq = process.env.MALWARE_SCAN_REQUIRED;
    const prevCmd = process.env.MALWARE_SCAN_COMMAND;
    try {
      process.env.MALWARE_SCAN_REQUIRED = "true";
      delete process.env.MALWARE_SCAN_COMMAND;
      resetEnvCacheForTest();
      await expect(
        assertUploadedFilesClean([
          {
            originalName: "ok.txt",
            extension: ".txt",
            mimeType: "text/plain",
            sizeBytes: 4,
            buffer: Buffer.from("test"),
          },
        ]),
      ).rejects.toThrow(/mandatory malware scanning is not configured/i);
    } finally {
      if (prevReq === undefined) delete process.env.MALWARE_SCAN_REQUIRED;
      else process.env.MALWARE_SCAN_REQUIRED = prevReq;
      if (prevCmd !== undefined) process.env.MALWARE_SCAN_COMMAND = prevCmd;
      resetEnvCacheForTest();
    }

    // Production env secret guard
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSec = process.env.SESSION_SECRET;
    try {
      process.env.NODE_ENV = "production";
      process.env.SESSION_SECRET = "dev-only-session-secret-change-before-production-32chars";
      resetEnvCacheForTest();
      expect(() => getEnv()).toThrow(/must not use development defaults/i);
      expect(() => assertDevelopmentEnvironment()).toThrow(/NODE_ENV=production/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevSec === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSec;
      resetEnvCacheForTest();
    }
  });

  it("restricts /admin/analytics/system-health to ADMIN and measures concurrent exam workload latency on pariksha_test", async () => {
    const actors = await seedPhase4BaseActors();
    const admin = await loginAs(app, actors.admin.email);
    const teacher = await loginAs(app, actors.teacher.email);
    const student = await loginAs(app, actors.student.email);

    // RBAC on system-health
    expect((await student.agent.get("/api/v1/admin/analytics/system-health")).status).toBe(403);
    expect((await teacher.agent.get("/api/v1/admin/analytics/system-health")).status).toBe(403);

    const sysHealth = await admin.agent.get("/api/v1/admin/analytics/system-health");
    expect(sysHealth.status).toBe(200);
    expect(sysHealth.body.data.database.connected).toBe(true);
    expect(typeof sysHealth.body.data.activeSessionsCount).toBe("number");

    // Reproducible concurrent load micro-benchmark against pariksha_test
    const win = futureWindowIso(-60_000, 3_600_000);
    const createRes = await teacher.agent
      .post("/api/v1/teacher/exams")
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        courseId: actors.course.id,
        title: "Phase 7 Concurrency & Latency Benchmark",
        durationMinutes: 20,
        passingMarks: 1,
        maxAttempts: 1,
        windowStart: win.windowStart,
        windowEnd: win.windowEnd,
      });
    const examId = createRes.body.data.id as string;
    const q1Res = await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/questions`)
      .set("X-CSRF-Token", teacher.csrf)
      .send({
        type: "MULTIPLE_CHOICE",
        prompt: "Benchmark question",
        marks: 2,
        options: [
          { text: "Yes", isCorrect: true },
          { text: "No", isCorrect: false },
        ],
      });
    const q1 = q1Res.body.data.question as { id: string; options: Array<{ id: string }> };

    await teacher.agent
      .post(`/api/v1/teacher/exams/${examId}/submit-for-approval`)
      .set("X-CSRF-Token", teacher.csrf);
    await admin.agent
      .post(`/api/v1/admin/exams/${examId}/approve`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ activateImmediately: true, allowUnproctoredDev: true });

    const pre = await student.agent
      .post(`/api/v1/student/exams/${examId}/preflight`)
      .set("X-CSRF-Token", student.csrf)
      .send({
        cameraStatus: "NOT_REQUIRED",
        screenShareStatus: "NOT_REQUIRED",
        displaySurface: "unknown",
        fullscreenStatus: "NOT_REQUIRED",
        connectivityOk: true,
        consentAccepted: true,
      });
    const token = pre.body.data.preflightToken as string;

    // 5 concurrent duplicate start calls must resolve cleanly with 1 attempt row
    const startT0 = performance.now();
    const starts = await Promise.all(
      Array.from({ length: 5 }, () =>
        student.agent
          .post(`/api/v1/student/exams/${examId}/start`)
          .set("X-CSRF-Token", student.csrf)
          .send({ preflightToken: token }),
      ),
    );
    const startMs = Math.round(performance.now() - startT0);
    const attemptIds = new Set(
      starts.filter((r) => r.status === 201 || r.status === 200).map((r) => r.body.data.id),
    );
    expect(attemptIds.size).toBe(1);
    const attemptId = Array.from(attemptIds)[0] as string;

    // 10 burst autosave writes + concurrent finalization calls
    const saveT0 = performance.now();
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        student.agent
          .put(`/api/v1/student/exams/${examId}/attempts/${attemptId}/answers`)
          .set("X-CSRF-Token", student.csrf)
          .send({
            questionId: q1.id,
            selectedOptionIds: [q1.options[0]!.id],
            clientSequence: idx + 1,
          }),
      ),
    );
    const saveMs = Math.round(performance.now() - saveT0);

    const submitT0 = performance.now();
    const submits = await Promise.all(
      Array.from({ length: 4 }, () =>
        student.agent
          .post(`/api/v1/student/exams/${examId}/attempts/${attemptId}/submit`)
          .set("X-CSRF-Token", student.csrf)
          .send({}),
      ),
    );
    const submitMs = Math.round(performance.now() - submitT0);
    expect(submits.every((s) => s.status === 200)).toBe(true);
    const receipts = new Set(submits.map((s) => s.body.data.receiptCode));
    expect(receipts.size).toBe(1);

    console.info(
      `[Phase 7 Perf pariksha_test] 5x concurrent start=${startMs}ms, 10x concurrent autosave=${saveMs}ms, 4x concurrent submit=${submitMs}ms`,
    );
  });
});
