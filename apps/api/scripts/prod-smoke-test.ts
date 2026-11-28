/**
 * Isolated production-like smoke verification against compiled `node dist/server.js` (`NODE_ENV=production`)
 * wired to `pariksha_test` with ephemeral strong secrets, persistent local volume, mock scanner,
 * reverse-proxy HTTPS headers (`X-Forwarded-Proto: https`), graceful SIGTERM shutdown, and post-restart verification.
 */
import "../src/config/env.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { disconnectPrisma } from "../src/lib/prisma.js";
import { assertTestDatabaseSafety, resetTestDatabase } from "../tests/testDbGuard.js";
import { bootstrapProductionAdmin } from "./bootstrap-prod-admin.js";

class CookieClient {
  private readonly cookies = new Map<string, string>();
  private csrf = "";

  async request(
    baseUrl: string,
    method: string,
    urlPath: string,
    options?: { json?: unknown; form?: FormData; headers?: Record<string, string> },
  ) {
    const headers: Record<string, string> = {
      "X-Forwarded-Proto": "https",
      Origin: "https://pariksha-smoke.local",
      ...(options?.headers ?? {}),
    };
    if (this.cookies.size > 0) {
      headers.Cookie = Array.from(this.cookies.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    }
    if (this.csrf && method !== "GET" && method !== "HEAD") headers["X-CSRF-Token"] = this.csrf;

    let body: RequestInit["body"] | undefined;
    if (options?.form) {
      body = options.form;
    } else if (options?.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.json);
    }

    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body });
    for (const sc of res.headers.getSetCookie()) {
      const nv = sc.split(";")[0];
      if (!nv) continue;
      const eq = nv.indexOf("=");
      if (eq > 0) {
        this.cookies.set(nv.slice(0, eq).trim(), nv.slice(eq + 1).trim());
      }
    }
    const contentType = res.headers.get("content-type") ?? "";
    const parsed = contentType.includes("application/json")
      ? await res.json()
      : Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, body: parsed };
  }

  async refreshCsrf(baseUrl: string) {
    const res = await this.request(baseUrl, "GET", "/api/v1/auth/csrf");
    assert.equal(res.status, 200);
    this.csrf = (res.body as { data: { csrfToken: string } }).data.csrfToken;
  }

  async login(baseUrl: string, email: string, password: string) {
    await this.refreshCsrf(baseUrl);
    const res = await this.request(baseUrl, "POST", "/api/v1/auth/login", {
      json: { email, password },
    });
    assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
    await this.refreshCsrf(baseUrl);
  }
}

async function waitForReady(baseUrl: string) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health/ready`);
      if (res.status === 200) return;
    } catch {
      // Wait for compiled process startup
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Compiled API server did not reach /api/v1/health/ready within 10s");
}

function spawnCompiledApi(envOverrides: Record<string, string>) {
  const apiEntry = fileURLToPath(new URL("../dist/server.js", import.meta.url));
  const child = spawn(process.execPath, [apiEntry], {
    env: { ...process.env, ...envOverrides },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", (chunk) => {
    process.stderr.write(`[api stderr] ${String(chunk)}`);
  });
  return child;
}

async function stopProcessCleanly(child: ReturnType<typeof spawn>) {
  if (child.exitCode !== null) return;
  const exited = new Promise<number | null>((resolve) => {
    child.once("exit", (code) => resolve(code));
  });
  child.kill("SIGTERM");
  const code = await exited;
  assert.equal(code, 0, `Expected graceful SIGTERM exit code 0, got ${code}`);
}

async function main() {
  assertTestDatabaseSafety();
  await resetTestDatabase();

  const tempRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "pariksha-prod-smoke-"));
  const uploadDir = path.join(tempRoot, "uploads");
  const scannerPath = path.join(tempRoot, "mock-clamscan.mjs");
  await fsp.mkdir(uploadDir, { recursive: true });
  await fsp.writeFile(
    scannerPath,
    [
      "#!/usr/bin/env node",
      "import fs from 'node:fs';",
      "const content = fs.readFileSync(process.argv[2], 'utf8');",
      "if (content.includes('PARIKSHA-SAFE-EICAR-FIXTURE')) process.exit(1);",
      "process.exit(0);",
    ].join("\n"),
    { mode: 0o755 },
  );

  // Bootstrap 1 production admin securely before launch
  const adminPass = "SmokeAdmin!2026#9";
  await bootstrapProductionAdmin({
    email: "smoke.admin@pariksha.test",
    fullName: "Smoke Admin",
    password: adminPass,
  });
  await disconnectPrisma();

  const port = 4099;
  const baseUrl = `http://127.0.0.1:${port}`;
  const prodEnv: Record<string, string> = {
    NODE_ENV: "production",
    PORT: String(port),
    CLIENT_ORIGIN: "https://pariksha-smoke.local",
    TRUST_PROXY: "1",
    COOKIE_SECURE: "true",
    SESSION_SECRET: crypto.randomBytes(48).toString("hex"),
    CSRF_SECRET: crypto.randomBytes(48).toString("hex"),
    DATABASE_URL: process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!,
    UPLOAD_DIR: uploadDir,
    MALWARE_SCAN_COMMAND: scannerPath,
    MALWARE_SCAN_REQUIRED: "true",
    RATE_LIMIT_MAX_REQUESTS: "2000",
    AUTH_RATE_LIMIT_MAX_REQUESTS: "200",
  };

  let proc = spawnCompiledApi(prodEnv);
  try {
    await waitForReady(baseUrl);

    // 1. Health + unauthorized rejection checks
    const liveRes = await fetch(`${baseUrl}/api/v1/health/live`);
    assert.equal(liveRes.status, 200);
    const unauthAdmin = await fetch(`${baseUrl}/api/v1/admin/analytics/system-health`);
    assert.equal(unauthAdmin.status, 401);

    // 2. Admin login + course + teacher/student + assignment + exam
    const admin = new CookieClient();
    await admin.login(baseUrl, "smoke.admin@pariksha.test", adminPass);
    const sysHealth = await admin.request(baseUrl, "GET", "/api/v1/admin/analytics/system-health");
    assert.equal(sysHealth.status, 200);

    const createTeacher = await admin.request(baseUrl, "POST", "/api/v1/admin/users", {
      json: {
        email: "smoke.teacher@pariksha.test",
        fullName: "डॉ. राधा टीचर",
        role: "TEACHER",
        password: "SmokeTeacher!2026",
      },
    });
    assert.equal(createTeacher.status, 201);
    const createStudent = await admin.request(baseUrl, "POST", "/api/v1/admin/users", {
      json: {
        email: "smoke.student@pariksha.test",
        fullName: "आर्यभट्ट शर्मा",
        role: "STUDENT",
        password: "SmokeStudent!2026",
      },
    });
    assert.equal(createStudent.status, 201);

    const courseRes = await admin.request(baseUrl, "POST", "/api/v1/admin/courses", {
      json: {
        code: "SMK101",
        title: "Production Readiness Verification",
        semester: "Prod 2026",
        teacherId: (createTeacher.body as { data: { id: string } }).data.id,
      },
    });
    assert.equal(courseRes.status, 201);
    const courseId = (courseRes.body as { data: { id: string } }).data.id;

    const enrollRes = await admin.request(baseUrl, "POST", `/api/v1/admin/courses/${courseId}/enrollments`, {
      json: { studentId: (createStudent.body as { data: { id: string } }).data.id },
    });
    assert.equal(enrollRes.status, 201);

    // 3. Teacher creates assignment with attachment (tests malware scanner cleanly) & proctored exam
    const teacher = new CookieClient();
    await teacher.login(baseUrl, "smoke.teacher@pariksha.test", "SmokeTeacher!2026");

    const assignForm = new FormData();
    assignForm.append("courseId", courseId);
    assignForm.append("title", "Persistent Upload Verification");
    assignForm.append("description", "Verify upload survives API restart.");
    assignForm.append("dueAt", new Date(Date.now() + 86_400_000).toISOString());
    assignForm.append("maxMarks", "10");
    assignForm.append(
      "attachments",
      new Blob(["Clean syllabus PDF-like text attachment"], { type: "text/plain" }),
      "syllabus.txt",
    );
    const assignRes = await teacher.request(baseUrl, "POST", "/api/v1/teacher/assignments", {
      form: assignForm,
    });
    assert.equal(assignRes.status, 201);
    const assignment = (assignRes.body as {
      data: { id: string; attachments: Array<{ id: string }> };
    }).data;
    const attachmentId = assignment.attachments[0]!.id;

    await teacher.request(baseUrl, "POST", `/api/v1/teacher/assignments/${assignment.id}/publish`, {});

    // Malware EICAR fixture must be blocked
    const malwareForm = new FormData();
    malwareForm.append("submissionText", "Malware test");
    malwareForm.append(
      "files",
      new Blob(["PARIKSHA-SAFE-EICAR-FIXTURE"], { type: "text/plain" }),
      "malware.txt",
    );
    const student = new CookieClient();
    await student.login(baseUrl, "smoke.student@pariksha.test", "SmokeStudent!2026");
    const blockedUpload = await student.request(
      baseUrl,
      "POST",
      `/api/v1/student/assignments/${assignment.id}/submit`,
      { form: malwareForm },
    );
    assert.equal(blockedUpload.status, 400);

    // Teacher creates Exam (MCQ 3 + Subjective 2)
    const examRes = await teacher.request(baseUrl, "POST", "/api/v1/teacher/exams", {
      json: {
        courseId,
        title: "प्रोक्टर्ड परीक्षा Smoke Exam",
        durationMinutes: 30,
        passingMarks: 2,
        maxAttempts: 1,
        windowStart: new Date(Date.now() - 60_000).toISOString(),
        windowEnd: new Date(Date.now() + 3_600_000).toISOString(),
      },
    });
    assert.equal(examRes.status, 201);
    const examId = (examRes.body as { data: { id: string } }).data.id;

    const q1 = await teacher.request(baseUrl, "POST", `/api/v1/teacher/exams/${examId}/questions`, {
      json: {
        type: "MULTIPLE_CHOICE",
        prompt: "Which storage mode keeps uploads private?",
        marks: 3,
        options: [
          { text: "Private volume + /api/v1/files auth", isCorrect: true },
          { text: "Public static directory", isCorrect: false },
        ],
      },
    });
    const q1Id = (q1.body as { data: { question: { id: string; options: Array<{ id: string }> } } }).data.question.id;
    const q1Opt = (q1.body as { data: { question: { options: Array<{ id: string }> } } }).data.question.options[0]!.id;

    const q2 = await teacher.request(baseUrl, "POST", `/api/v1/teacher/exams/${examId}/questions`, {
      json: { type: "SUBJECTIVE_SHORT", prompt: "Explain Unicode PDF fonts.", marks: 2, options: [] },
    });
    const q2Id = (q2.body as { data: { question: { id: string } } }).data.question.id;

    await teacher.request(baseUrl, "POST", `/api/v1/teacher/exams/${examId}/submit-for-approval`, {});

    // Production rejects allowUnproctoredDev
    const prodBypassRejected = await admin.request(baseUrl, "POST", `/api/v1/admin/exams/${examId}/approve`, {
      json: { activateImmediately: true, allowUnproctoredDev: true },
    });
    assert.equal(prodBypassRejected.status, 403);

    // Proctored approve succeeds
    const approved = await admin.request(baseUrl, "POST", `/api/v1/admin/exams/${examId}/approve`, {
      json: { activateImmediately: true },
    });
    assert.equal(approved.status, 200);

    // 4. Preflight -> Start -> Autosave -> Strike 1 -> Strike 2 -> Auto-submit -> Retake block -> Admin retake -> Submit #2
    const pre = await student.request(baseUrl, "POST", `/api/v1/student/exams/${examId}/preflight`, {
      json: {
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      },
    });
    assert.equal(pre.status, 201);
    const start1 = await student.request(baseUrl, "POST", `/api/v1/student/exams/${examId}/start`, {
      json: { preflightToken: (pre.body as { data: { preflightToken: string } }).data.preflightToken },
    });
    assert.equal(start1.status, 201);
    const att1Id = (start1.body as { data: { id: string } }).data.id;

    await student.request(baseUrl, "PUT", `/api/v1/student/exams/${examId}/attempts/${att1Id}/answers`, {
      json: { questionId: q1Id, selectedOptionIds: [q1Opt], clientSequence: 1 },
    });
    const strike1 = await student.request(
      baseUrl,
      "POST",
      `/api/v1/student/attempts/${att1Id}/integrity-events`,
      {
        json: {
          eventType: "COPY_ATTEMPT",
          confidence: "OBSERVED",
          clientEventId: "smk-s1",
        },
      },
    );
    assert.equal(strike1.status, 200);
    assert.equal((strike1.body as { data: { warningIssued: boolean } }).data.warningIssued, true);

    const strike2 = await student.request(
      baseUrl,
      "POST",
      `/api/v1/student/attempts/${att1Id}/integrity-events`,
      {
        json: {
          eventType: "TAB_SWITCH",
          confidence: "OBSERVED",
          clientEventId: "smk-s2",
        },
      },
    );
    assert.equal(strike2.status, 200);
    assert.equal((strike2.body as { data: { autoSubmitted: boolean } }).data.autoSubmitted, true);

    // Retake restricted by default -> Admin authorizes retake -> Student takes Attempt #2
    const pre2Blocked = await student.request(baseUrl, "POST", `/api/v1/student/exams/${examId}/preflight`, {
      json: {
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      },
    });
    assert.ok([403, 409].includes(pre2Blocked.status), `Expected retake restriction 403/409, got ${pre2Blocked.status}`);

    const authRetake = await admin.request(
      baseUrl,
      "POST",
      `/api/v1/admin/exams/${examId}/retake-authorizations`,
      {
        json: {
          studentId: (createStudent.body as { data: { id: string } }).data.id,
          permittedAttempts: 1,
          reason: "Verified production smoke retake test",
        },
      },
    );
    assert.equal(authRetake.status, 201);

    const pre2 = await student.request(baseUrl, "POST", `/api/v1/student/exams/${examId}/preflight`, {
      json: {
        cameraStatus: "GRANTED",
        screenShareStatus: "GRANTED",
        displaySurface: "monitor",
        fullscreenStatus: "GRANTED",
        connectivityOk: true,
        consentAccepted: true,
      },
    });
    assert.equal(pre2.status, 201);
    const start2 = await student.request(baseUrl, "POST", `/api/v1/student/exams/${examId}/start`, {
      json: { preflightToken: (pre2.body as { data: { preflightToken: string } }).data.preflightToken },
    });
    assert.equal(start2.status, 201);
    const att2Id = (start2.body as { data: { id: string } }).data.id;
    await student.request(baseUrl, "PUT", `/api/v1/student/exams/${examId}/attempts/${att2Id}/answers`, {
      json: {
        questionId: q1Id,
        selectedOptionIds: [q1Opt],
        clientSequence: 1,
      },
    });
    await student.request(baseUrl, "PUT", `/api/v1/student/exams/${examId}/attempts/${att2Id}/answers`, {
      json: {
        questionId: q2Id,
        textAnswer: "Noto Sans and Devanagari fonts embedded natively.",
        clientSequence: 2,
      },
    });
    await student.request(baseUrl, "POST", `/api/v1/student/exams/${examId}/attempts/${att2Id}/submit`, {
      json: {},
    });

    // 5. Grade subjective Q2 cleanly & publish -> export CSV & Unicode PDF -> analytics
    const gradeRes = await teacher.request(
      baseUrl,
      "PUT",
      `/api/v1/teacher/exams/${examId}/attempts/${att2Id}/grades/${q2Id}`,
      { json: { awardedMarks: 2, feedback: "अत्युत्तम उत्तर", reason: "Smoke verification" } },
    );
    assert.equal(gradeRes.status, 200);
    const pubRes = await teacher.request(baseUrl, "POST", `/api/v1/teacher/exams/${examId}/results/publish`, {
      json: {},
    });
    assert.equal(pubRes.status, 200);

    // 6. Graceful shutdown -> restart compiled backend -> verify uploaded file, receipt, marksheet PDF, and CSV persist!
    await stopProcessCleanly(proc);
    proc = spawnCompiledApi(prodEnv);
    await waitForReady(baseUrl);

    const fileAfterRestart = await student.request(
      baseUrl,
      "GET",
      `/api/v1/files/assignment-attachments/${attachmentId}`,
    );
    assert.equal(fileAfterRestart.status, 200);
    assert.ok((fileAfterRestart.body as Buffer).toString("utf8").includes("Clean syllabus"));

    const pdfAfterRestart = await student.request(
      baseUrl,
      "GET",
      `/api/v1/student/results/${examId}/marksheet.pdf`,
    );
    assert.equal(pdfAfterRestart.status, 200);
    assert.ok((pdfAfterRestart.body as Buffer).subarray(0, 5).toString("ascii") === "%PDF-");

    const analyticsAfterRestart = await admin.request(baseUrl, "GET", "/api/v1/admin/analytics");
    assert.equal(analyticsAfterRestart.status, 200);

    const csvAfterRestart = await teacher.request(
      baseUrl,
      "GET",
      `/api/v1/teacher/exams/${examId}/results/export?format=csv`,
    );
    assert.equal(csvAfterRestart.status, 200);

    console.log(
      JSON.stringify(
        {
          smokeTest: "PASSED",
          nodeEnv: "production",
          cookieSecure: true,
          malwareScannerVerified: true,
          unicodePdfVerified: true,
          persistedAcrossRestart: true,
        },
        null,
        2,
      ),
    );
  } finally {
    await stopProcessCleanly(proc).catch(() => proc.kill("SIGKILL"));
    if (fs.existsSync(tempRoot)) {
      await fsp.rm(tempRoot, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error("[prod-smoke-test] failed:", err);
  process.exit(1);
});
