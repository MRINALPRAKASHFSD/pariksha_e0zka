import "../src/config/env.js";
import http from "node:http";
import { AuditAction, ExamStatus, OfficialResultPolicy, QuestionType, UserRole } from "@pariksha/shared";
import { createApp } from "../src/app.js";
import { resetEnvCacheForTest } from "../src/config/env.js";
import { hashPassword } from "../src/lib/crypto.js";
import { generateSimplePdf } from "../src/lib/pdfGenerator.js";
import { disconnectPrisma, getPrismaClient } from "../src/lib/prisma.js";
import { sweepExpiredExamAttempts } from "../src/services/examExpirationWorker.js";
import { getAdminInstitutionalAnalytics } from "../src/services/examGrading.js";
import { assertTestDatabaseSafety, resetTestDatabase } from "../tests/testDbGuard.js";

interface CohortMetric {
  stage: string;
  count: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  errors: number;
}

function summarizeLatencies(stage: string, durations: number[], errors: number): CohortMetric {
  const sorted = [...durations].sort((a, b) => a - b);
  const pick = (p: number) => {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
    return Math.round(sorted[idx]! * 100) / 100;
  };
  const sum = sorted.reduce((acc, n) => acc + n, 0);
  return {
    stage,
    count: sorted.length,
    avgMs: sorted.length > 0 ? Math.round((sum / sorted.length) * 100) / 100 : 0,
    p50Ms: pick(50),
    p95Ms: pick(95),
    maxMs: sorted.length > 0 ? Math.round(sorted[sorted.length - 1]! * 100) / 100 : 0,
    errors,
  };
}

async function httpJson(params: {
  baseUrl: string;
  method: string;
  path: string;
  cookieJar?: Map<string, string>;
  csrf?: string;
  body?: unknown;
}) {
  const start = performance.now();
  const headers: Record<string, string> = {};
  if (params.cookieJar && params.cookieJar.size > 0) {
    headers.Cookie = Array.from(params.cookieJar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
  if (params.csrf) headers["X-CSRF-Token"] = params.csrf;
  if (params.body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${params.baseUrl}${params.path}`, {
    method: params.method,
    headers,
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
  });
  if (params.cookieJar) {
    for (const sc of res.headers.getSetCookie()) {
      const nv = sc.split(";")[0];
      if (!nv) continue;
      const eq = nv.indexOf("=");
      if (eq > 0) {
        params.cookieJar.set(nv.slice(0, eq).trim(), nv.slice(eq + 1).trim());
      }
    }
  }
  const parsedBody = await res.json().catch(() => null);
  return {
    status: res.status,
    durationMs: performance.now() - start,
    body: parsedBody,
  };
}

async function runCohort(cohortSize: number, baseUrl: string) {
  await resetTestDatabase();
  const prisma = getPrismaClient();
  const passwordHash = await hashPassword("LoadTestPass!2026");

  const admin = await prisma.user.create({
    data: {
      email: `load.admin@pariksha.test`,
      fullName: "Load Admin",
      passwordHash,
      role: UserRole.ADMIN,
      status: "ACTIVE",
    },
  });
  const teacher = await prisma.user.create({
    data: {
      email: `load.teacher@pariksha.test`,
      fullName: "Load Teacher",
      passwordHash,
      role: UserRole.TEACHER,
      status: "ACTIVE",
    },
  });
  const course = await prisma.course.create({
    data: {
      code: `LOAD${cohortSize}`,
      title: `Isolated Load Course ${cohortSize}`,
      semester: "Load 2026",
      teacherId: teacher.id,
      isActive: true,
    },
  });

  const now = Date.now();
  const exam = await prisma.exam.create({
    data: {
      courseId: course.id,
      createdById: teacher.id,
      approvedById: admin.id,
      title: `Load Exam N=${cohortSize}`,
      status: ExamStatus.ACTIVE,
      isEnabled: true,
      allowUnproctoredDev: true,
      durationMinutes: 45,
      totalMarks: 5,
      passingMarks: 2,
      maxAttempts: 1,
      resultSelectionPolicy: OfficialResultPolicy.HIGHEST_SCORE,
      windowStart: new Date(now - 60_000),
      windowEnd: new Date(now + 3_600_000),
      questions: {
        create: [
          {
            orderIndex: 1,
            type: QuestionType.MULTIPLE_CHOICE,
            prompt: "Load Test Question 1",
            marks: 5,
            options: {
              create: [
                { orderIndex: 1, label: "Correct Answer", isCorrect: true },
                { orderIndex: 2, label: "Incorrect Answer", isCorrect: false },
              ],
            },
          },
        ],
      },
    },
    include: { questions: { include: { options: true } } },
  });

  const q1 = exam.questions[0]!;
  const optCorrect = q1.options.find((o) => o.isCorrect)!.id;

  const studentRows = await Promise.all(
    Array.from({ length: cohortSize }, (_, i) =>
      prisma.user.create({
        data: {
          email: `load.s${i}@pariksha.test`,
          fullName: `Candidate ${i} (परीक्षार्थी)`,
          passwordHash,
          role: UserRole.STUDENT,
          status: "ACTIVE",
        },
      }),
    ),
  );
  await prisma.enrollment.createMany({
    data: studentRows.map((s) => ({ courseId: course.id, studentId: s.id, status: "ACTIVE" })),
  });

  // Authenticate candidates (with pre-auth CSRF handshake matching browser security)
  const sessions: Array<{ cookieJar: Map<string, string>; csrf: string; attemptId?: string }> = [];
  for (let i = 0; i < studentRows.length; i += 10) {
    const batch = studentRows.slice(i, i + 10);
    const logged = await Promise.all(
      batch.map(async (s) => {
        const cookieJar = new Map<string, string>();
        const preCsrf = await httpJson({
          baseUrl,
          method: "GET",
          path: "/api/v1/auth/csrf",
          cookieJar,
        });
        const preToken = (preCsrf.body as { data?: { csrfToken?: string } })?.data?.csrfToken ?? "";

        const res = await httpJson({
          baseUrl,
          method: "POST",
          path: "/api/v1/auth/login",
          cookieJar,
          csrf: preToken,
          body: { email: s.email, password: "LoadTestPass!2026" },
        });
        if (res.status !== 200) {
          throw new Error(`Load test login failed (${res.status}): ${JSON.stringify(res.body)}`);
        }
        const csrfRes = await httpJson({
          baseUrl,
          method: "GET",
          path: "/api/v1/auth/csrf",
          cookieJar,
        });
        return {
          cookieJar,
          csrf: (csrfRes.body as { data?: { csrfToken?: string } })?.data?.csrfToken ?? "",
        };
      }),
    );
    sessions.push(...logged);
  }

  const metrics: CohortMetric[] = [];

  // 1. Concurrent Start Attempt
  {
    let errors = 0;
    let firstErrorSample: string | null = null;
    const times: number[] = [];
    await Promise.all(
      sessions.map(async (sess) => {
        const r = await httpJson({
          baseUrl,
          method: "POST",
          path: `/api/v1/student/exams/${exam.id}/start`,
          cookieJar: sess.cookieJar,
          csrf: sess.csrf,
          body: {},
        });
        times.push(r.durationMs);
        if (r.status === 201) {
          sess.attemptId = (r.body as { data: { id: string } }).data.id;
        } else {
          errors += 1;
          if (!firstErrorSample) {
            firstErrorSample = `status=${r.status} body=${JSON.stringify(r.body)}`;
          }
        }
      }),
    );
    if (firstErrorSample) {
      console.error(`[load-test cohort=${cohortSize}] start error sample:`, firstErrorSample);
    }
    metrics.push(summarizeLatencies("concurrent_start", times, errors));
  }

  // 2. Simultaneous Answer Autosaves
  {
    let errors = 0;
    const times: number[] = [];
    await Promise.all(
      sessions.map(async (sess) => {
        if (!sess.attemptId) return;
        const r = await httpJson({
          baseUrl,
          method: "PUT",
          path: `/api/v1/student/exams/${exam.id}/attempts/${sess.attemptId}/answers`,
          cookieJar: sess.cookieJar,
          csrf: sess.csrf,
          body: {
            questionId: q1.id,
            selectedOptionIds: [optCorrect],
            clientSequence: 1,
          },
        });
        times.push(r.durationMs);
        if (r.status !== 200) errors += 1;
      }),
    );
    metrics.push(summarizeLatencies("concurrent_autosave", times, errors));
  }

  // 3. Concurrent Heartbeat traffic
  {
    let errors = 0;
    const times: number[] = [];
    await Promise.all(
      sessions.map(async (sess, idx) => {
        if (!sess.attemptId) return;
        const r = await httpJson({
          baseUrl,
          method: "POST",
          path: `/api/v1/student/attempts/${sess.attemptId}/heartbeat`,
          cookieJar: sess.cookieJar,
          csrf: sess.csrf,
          body: {
            sequence: 1,
            cameraActive: true,
            screenShareActive: true,
            fullscreenActive: true,
            pageVisible: true,
            windowFocused: true,
            clientTimestamp: new Date().toISOString(),
            clientEventId: `hb-load-${idx}`,
          },
        });
        times.push(r.durationMs);
        if (r.status !== 200) errors += 1;
      }),
    );
    metrics.push(summarizeLatencies("concurrent_heartbeat", times, errors));
  }

  // 4. Split: 80% concurrent manual submit, 20% deadline expiration worker sweep
  const splitIdx = Math.max(1, Math.floor(sessions.length * 0.8));
  const submitGroup = sessions.slice(0, splitIdx);
  const expireGroup = sessions.slice(splitIdx);

  {
    let errors = 0;
    const times: number[] = [];
    await Promise.all(
      submitGroup.map(async (sess) => {
        if (!sess.attemptId) return;
        const r = await httpJson({
          baseUrl,
          method: "POST",
          path: `/api/v1/student/exams/${exam.id}/attempts/${sess.attemptId}/submit`,
          cookieJar: sess.cookieJar,
          csrf: sess.csrf,
          body: {},
        });
        times.push(r.durationMs);
        if (r.status !== 200) errors += 1;
      }),
    );
    metrics.push(summarizeLatencies("concurrent_submit", times, errors));
  }

  // Expire remaining attempts & run background sweep
  if (expireGroup.length > 0) {
    const expiredAt = new Date(Date.now() - 5000);
    await prisma.examAttempt.updateMany({
      where: {
        id: { in: expireGroup.map((s) => s.attemptId!).filter(Boolean) },
      },
      data: { expiresAt: expiredAt },
    });
    const sweepStart = performance.now();
    await sweepExpiredExamAttempts(Math.max(25, expireGroup.length));
    const sweepDuration = performance.now() - sweepStart;
    metrics.push(summarizeLatencies("deadline_expiration_sweep", [sweepDuration], 0));
  }

  // 5. Analytics query + Unicode PDF generation
  {
    const aStart = performance.now();
    await getAdminInstitutionalAnalytics();
    metrics.push(summarizeLatencies("institutional_analytics_query", [performance.now() - aStart], 0));

    const pdfStart = performance.now();
    await generateSimplePdf({
      title: `Load Test Unicode Gradebook (N=${cohortSize}) — परीक्षा परिणाम`,
      subtitle: "pariksha_test isolation benchmark",
      lines: studentRows.slice(0, 50).map((s, idx) => ({
        text: `#${idx + 1} ${s.fullName} | 5 / 5 (100%) | Audit ${AuditAction.EXAM_SUBMITTED}`,
        size: 9,
      })),
    });
    metrics.push(summarizeLatencies("unicode_pdf_generation", [performance.now() - pdfStart], 0));
  }

  const memMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;
  return { cohortSize, rssMb: memMb, metrics };
}

async function main() {
  assertTestDatabaseSafety();

  // Disable strict test rate-limit caps so load script measures API + Postgres throughput accurately
  process.env.RATE_LIMIT_MAX_REQUESTS = "100000";
  process.env.AUTH_RATE_LIMIT_MAX_REQUESTS = "100000";
  resetEnvCacheForTest();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const results = [];
    for (const size of [10, 50, 100]) {
      results.push(await runCohort(size, baseUrl));
    }
    console.log(JSON.stringify({ benchmarkDb: "pariksha_test", cohorts: results }, null, 2));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
  }
}

main().catch((err) => {
  console.error("[load-test] failed:", err);
  process.exit(1);
});
