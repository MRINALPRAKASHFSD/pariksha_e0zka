import "../src/config/env.js";
import crypto from "node:crypto";
import {
  DEFAULT_PROCTORING_POLICY,
  IntegrityEventType,
  IntegritySeverity,
  QuestionType,
  SubmissionReason,
  UNPROCTORED_DEV_POLICY,
} from "@pariksha/shared";
import { getEnv } from "../src/config/env.js";
import { hashPassword } from "../src/lib/crypto.js";
import { disconnectPrisma, getPrismaClient } from "../src/lib/prisma.js";
import { getStorageProvider } from "../src/lib/storage.js";
import { finalizeExamAttempt } from "../src/services/examFinalization.js";
import { buildAttemptSnapshots } from "../src/services/examSerialization.js";

function assertNonProductionDemoSeed(): string {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to seed development demonstration data when NODE_ENV=production.",
    );
  }
  const env = getEnv();
  if (env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to seed development demonstration data when NODE_ENV=production.",
    );
  }
  const parsed = new URL(env.DATABASE_URL);
  const dbName = parsed.pathname.replace(/^\//, "");
  if (/prod/i.test(dbName)) {
    throw new Error(
      `Refusing to seed development demonstration data into production-named database "${dbName}".`,
    );
  }
  const host = parsed.hostname.toLowerCase();
  const isLocalHost = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (!isLocalHost && process.env.PARIKSHA_ALLOW_REMOTE_DEV_DB !== "true") {
    throw new Error(
      `Refusing to seed development demonstration data into remote database host "${host}".`,
    );
  }
  return dbName;
}

function buildMinimalDemoPdfBuffer(title: string): Buffer {
  const sanitized = title.replace(/[()\\]/g, "");
  const content = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj",
    `4 0 obj << /Length ${44 + sanitized.length} >> stream`,
    `BT /F1 12 Tf 72 720 Td (Pariksha Demo: ${sanitized}) Tj ET`,
    "endstream endobj",
    "xref",
    "0 5",
    "0000000000 65535 f ",
    "trailer << /Root 1 0 R /Size 5 >>",
    "startxref",
    "0",
    "%%EOF",
    "",
  ].join("\n");
  return Buffer.from(content, "utf8");
}

async function ensureAuxiliaryUser(params: {
  email: string;
  fullName: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
}) {
  const prisma = getPrismaClient();
  const normalized = params.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email: normalized } });
  if (existing) {
    return existing;
  }

  // Generate an unguessable runtime-only password hash; never hardcoded or printed.
  const randomSecret = `${crypto.randomBytes(32).toString("base64url")}Aa1`;
  const passwordHash = await hashPassword(randomSecret);
  return prisma.user.create({
    data: {
      email: normalized,
      fullName: params.fullName,
      passwordHash,
      role: params.role,
      status: "ACTIVE",
      mustChangePassword: false,
    },
  });
}

interface QuestionSpec {
  orderIndex: number;
  type: QuestionType;
  prompt: string;
  explanation?: string;
  marks: number;
  negativeMarks?: number;
  isRequired?: boolean;
  expectedWordLimit?: number;
  options?: Array<{ label: string; isCorrect: boolean }>;
}

async function ensureExamWithQuestions(params: {
  courseId: string;
  createdById: string;
  approvedById?: string;
  title: string;
  description: string;
  instructions: string;
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "ACTIVE" | "COMPLETED";
  durationMinutes: number;
  passingMarks: number;
  maxAttempts: number;
  windowStart: Date;
  windowEnd: Date;
  allowUnproctoredDev: boolean;
  submittedForApprovalAt?: Date;
  approvedAt?: Date;
  activatedAt?: Date;
  questions: QuestionSpec[];
}) {
  const prisma = getPrismaClient();
  const totalMarks = params.questions.reduce((acc, q) => acc + q.marks, 0);

  let exam = await prisma.exam.findFirst({
    where: {
      courseId: params.courseId,
      title: params.title,
    },
    include: {
      questions: {
        include: { options: { orderBy: { orderIndex: "asc" } } },
        orderBy: { orderIndex: "asc" },
      },
    },
  });

  if (!exam) {
    exam = await prisma.exam.create({
      data: {
        courseId: params.courseId,
        createdById: params.createdById,
        approvedById: params.approvedById ?? null,
        title: params.title,
        description: params.description,
        instructions: params.instructions,
        status: params.status,
        durationMinutes: params.durationMinutes,
        totalMarks,
        passingMarks: params.passingMarks,
        maxAttempts: params.maxAttempts,
        windowStart: params.windowStart,
        windowEnd: params.windowEnd,
        isEnabled: true,
        allowUnproctoredDev: params.allowUnproctoredDev,
        submittedForApprovalAt: params.submittedForApprovalAt ?? null,
        approvedAt: params.approvedAt ?? null,
        activatedAt: params.activatedAt ?? null,
        questions: {
          create: params.questions.map((q) => ({
            orderIndex: q.orderIndex,
            type: q.type,
            prompt: q.prompt,
            explanation: q.explanation ?? null,
            marks: q.marks,
            negativeMarks: q.negativeMarks ?? 0,
            isRequired: q.isRequired ?? true,
            expectedWordLimit: q.expectedWordLimit ?? null,
            options: q.options
              ? {
                  create: q.options.map((opt, idx) => ({
                    orderIndex: idx + 1,
                    label: opt.label,
                    isCorrect: opt.isCorrect,
                  })),
                }
              : undefined,
          })),
        },
      },
      include: {
        questions: {
          include: { options: { orderBy: { orderIndex: "asc" } } },
          orderBy: { orderIndex: "asc" },
        },
      },
    });
  } else if (params.status === "ACTIVE" && exam.status === "ACTIVE") {
    // Keep active demo exam availability window fresh on subsequent idempotent runs
    exam = await prisma.exam.update({
      where: { id: exam.id },
      data: {
        windowStart: params.windowStart,
        windowEnd: params.windowEnd,
        isEnabled: true,
      },
      include: {
        questions: {
          include: { options: { orderBy: { orderIndex: "asc" } } },
          orderBy: { orderIndex: "asc" },
        },
      },
    });
  }

  return exam;
}

async function main(): Promise<void> {
  const dbName = assertNonProductionDemoSeed();
  const prisma = getPrismaClient();
  const storage = getStorageProvider();
  const now = new Date();
  const hourMs = 60 * 60 * 1000;
  const dayMs = 24 * hourMs;

  console.log(`[seed:demo] Seeding idempotent development demonstration dataset into "${dbName}"...`);

  // 1. Resolve primary accounts (preserving existing users without modifying their passwords)
  const preferredAdmin = await prisma.user.findUnique({ where: { email: "eozka.hq@gmail.com" } });
  const fallbackAdmin = await prisma.user.findFirst({
    where: { role: "ADMIN", status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
  });
  const primaryAdmin =
    preferredAdmin ??
    fallbackAdmin ??
    (await ensureAuxiliaryUser({
      email: "admin@pariksha.local",
      fullName: "Pariksha System Administrator",
      role: "ADMIN",
    }));

  const primaryTeacher = await ensureAuxiliaryUser({
    email: "teacher@pariksha.local",
    fullName: "Dr. Ananya Rao",
    role: "TEACHER",
  });
  const secondaryTeacher = await ensureAuxiliaryUser({
    email: "vikram.nair@pariksha.local",
    fullName: "Prof. Vikram Nair",
    role: "TEACHER",
  });

  const primaryStudent = await ensureAuxiliaryUser({
    email: "student@pariksha.local",
    fullName: "Rohan Mehta",
    role: "STUDENT",
  });
  const secondaryStudent = await ensureAuxiliaryUser({
    email: "priya.sharma@pariksha.local",
    fullName: "Priya Sharma",
    role: "STUDENT",
  });

  // 2. Ensure institutional default proctoring policy requires webcam + screen share + fullscreen
  let defaultPolicy = await prisma.proctoringPolicy.findFirst({
    where: { isInstitutionalDefault: true, examId: null },
  });
  if (!defaultPolicy) {
    defaultPolicy = await prisma.proctoringPolicy.create({
      data: {
        isInstitutionalDefault: true,
        updatedById: primaryAdmin.id,
        ...DEFAULT_PROCTORING_POLICY,
      },
    });
  }

  // 3. Upsert sample courses
  const cs401 = await prisma.course.upsert({
    where: { code: "CS401" },
    update: {},
    create: {
      code: "CS401",
      title: "Distributed Systems and Consensus",
      description:
        "Replicated state machines, logical clocks, quorum protocols, and fault-tolerant storage systems.",
      department: "Computer Science",
      semester: "Autumn 2026",
      capacity: 60,
      teacherId: primaryTeacher.id,
      isActive: true,
    },
  });

  const cs405 = await prisma.course.upsert({
    where: { code: "CS405" },
    update: {},
    create: {
      code: "CS405",
      title: "Application Security and Cryptography",
      description:
        "Session security, CSRF defenses, browser isolation primitives, key derivation, and threat modeling.",
      department: "Computer Science",
      semester: "Autumn 2026",
      capacity: 45,
      teacherId: primaryTeacher.id,
      isActive: true,
    },
  });

  const cs410 = await prisma.course.upsert({
    where: { code: "CS410" },
    update: {},
    create: {
      code: "CS410",
      title: "Database Internals and Query Processing",
      description:
        "Multi-version concurrency control, write-ahead logging, index structures, and query optimization.",
      department: "Computer Science",
      semester: "Autumn 2026",
      capacity: 50,
      teacherId: secondaryTeacher.id,
      isActive: true,
    },
  });

  // 4. Upsert student enrollments
  const enrollmentPairs: Array<{ courseId: string; studentId: string }> = [
    { courseId: cs401.id, studentId: primaryStudent.id },
    { courseId: cs405.id, studentId: primaryStudent.id },
    { courseId: cs410.id, studentId: primaryStudent.id },
    { courseId: cs401.id, studentId: secondaryStudent.id },
    { courseId: cs405.id, studentId: secondaryStudent.id },
  ];

  for (const pair of enrollmentPairs) {
    await prisma.enrollment.upsert({
      where: {
        courseId_studentId: {
          courseId: pair.courseId,
          studentId: pair.studentId,
        },
      },
      update: { status: "ACTIVE" },
      create: {
        courseId: pair.courseId,
        studentId: pair.studentId,
        status: "ACTIVE",
      },
    });
  }

  // 5. Published assignments + sample submissions
  let labAssignment = await prisma.assignment.findFirst({
    where: { courseId: cs401.id, title: "Raft Log Replication Lab" },
  });
  if (!labAssignment) {
    labAssignment = await prisma.assignment.create({
      data: {
        courseId: cs401.id,
        createdById: primaryTeacher.id,
        title: "Raft Log Replication Lab",
        description:
          "Implement leader election safety checks and log matching invariants across five simulated replicas.",
        instructions:
          "Upload a single PDF report containing your safety proof, state-transition trace, and partition recovery benchmarks.",
        maxMarks: 50,
        dueAt: new Date(now.getTime() + 7 * dayMs),
        allowLateSubmissions: true,
        lateDueAt: new Date(now.getTime() + 9 * dayMs),
        allowResubmission: true,
        status: "PUBLISHED",
        isPublished: true,
        publishedAt: new Date(now.getTime() - 2 * dayMs),
      },
    });
  }

  // Pending ungraded submission from secondaryStudent so teacher dashboard shows work awaiting grading
  const existingPriyaLabSub = await prisma.assignmentSubmission.findUnique({
    where: {
      assignmentId_studentId: {
        assignmentId: labAssignment.id,
        studentId: secondaryStudent.id,
      },
    },
  });
  if (!existingPriyaLabSub) {
    const savedPdf = await storage.saveFile(
      buildMinimalDemoPdfBuffer("Priya Sharma Raft Replication Report"),
      { folder: "submissions", extension: ".pdf" },
    );
    await prisma.assignmentSubmission.create({
      data: {
        assignmentId: labAssignment.id,
        studentId: secondaryStudent.id,
        notes: "Completed five-node network partition test cases and attached trace summary.",
        fileName: "priya-raft-replication-report.pdf",
        filePath: savedPdf.storageKey,
        fileMimeType: "application/pdf",
        fileSizeBytes: savedPdf.sizeBytes,
        status: "SUBMITTED",
        submittedAt: new Date(now.getTime() - 6 * hourMs),
        attachments: {
          create: {
            uploadedById: secondaryStudent.id,
            originalName: "priya-raft-replication-report.pdf",
            storageKey: savedPdf.storageKey,
            mimeType: "application/pdf",
            sizeBytes: savedPdf.sizeBytes,
            sha256: savedPdf.sha256,
          },
        },
      },
    });
  }

  let clocksAssignment = await prisma.assignment.findFirst({
    where: { courseId: cs401.id, title: "Vector Clocks and Causal Broadcast Worksheet" },
  });
  if (!clocksAssignment) {
    clocksAssignment = await prisma.assignment.create({
      data: {
        courseId: cs401.id,
        createdById: primaryTeacher.id,
        title: "Vector Clocks and Causal Broadcast Worksheet",
        description:
          "Derive Lamport and vector timestamps for concurrent message schedules and prove causal delivery bounds.",
        instructions: "Submit worked solutions in PDF format.",
        maxMarks: 25,
        dueAt: new Date(now.getTime() - 2 * dayMs),
        allowLateSubmissions: true,
        lateDueAt: new Date(now.getTime() + 3 * dayMs),
        allowResubmission: false,
        status: "PUBLISHED",
        isPublished: true,
        publishedAt: new Date(now.getTime() - 8 * dayMs),
      },
    });
  }

  const existingRohanClocksSub = await prisma.assignmentSubmission.findUnique({
    where: {
      assignmentId_studentId: {
        assignmentId: clocksAssignment.id,
        studentId: primaryStudent.id,
      },
    },
  });
  if (!existingRohanClocksSub) {
    const savedPdf = await storage.saveFile(
      buildMinimalDemoPdfBuffer("Rohan Mehta Vector Clocks Worksheet"),
      { folder: "submissions", extension: ".pdf" },
    );
    await prisma.assignmentSubmission.create({
      data: {
        assignmentId: clocksAssignment.id,
        studentId: primaryStudent.id,
        notes: "Attached derivations for Exercises 1 through 4.",
        fileName: "rohan-vector-clocks-solutions.pdf",
        filePath: savedPdf.storageKey,
        fileMimeType: "application/pdf",
        fileSizeBytes: savedPdf.sizeBytes,
        status: "GRADED",
        score: 23,
        feedback: "Clear causal ordering proof and accurate concurrent event detection.",
        gradedById: primaryTeacher.id,
        gradedAt: new Date(now.getTime() - dayMs),
        isGradePublished: true,
        gradePublishedAt: new Date(now.getTime() - dayMs),
        gradePublishedById: primaryTeacher.id,
        submittedAt: new Date(now.getTime() - 3 * dayMs),
        attachments: {
          create: {
            uploadedById: primaryStudent.id,
            originalName: "rohan-vector-clocks-solutions.pdf",
            storageKey: savedPdf.storageKey,
            mimeType: "application/pdf",
            sizeBytes: savedPdf.sizeBytes,
            sha256: savedPdf.sha256,
          },
        },
      },
    });
  }

  const existingSecAssignment = await prisma.assignment.findFirst({
    where: { courseId: cs405.id, title: "Threat Modeling and Session Fixation Audit" },
  });
  if (!existingSecAssignment) {
    await prisma.assignment.create({
      data: {
        courseId: cs405.id,
        createdById: primaryTeacher.id,
        title: "Threat Modeling and Session Fixation Audit",
        description:
          "Audit cookie flags, CSRF token binding, and session rotation behavior for a multi-role web portal.",
        instructions:
          "Provide a STRIDE threat matrix and concrete remediation verification test cases.",
        maxMarks: 40,
        dueAt: new Date(now.getTime() + 10 * dayMs),
        allowLateSubmissions: false,
        allowResubmission: true,
        status: "PUBLISHED",
        isPublished: true,
        publishedAt: new Date(now.getTime() - dayMs),
      },
    });
  }

  // 6. Active Proctored Examination (camera + screen share + fullscreen required!)
  const proctoredExam = await ensureExamWithQuestions({
    courseId: cs405.id,
    createdById: primaryTeacher.id,
    approvedById: primaryAdmin.id,
    title: "CS405 Proctored Assessment: Web Authentication and Browser Isolation",
    description:
      "Live proctored examination covering HttpOnly cookie sessions, CSRF mitigations, scrypt key derivation, and Content Security Policy.",
    instructions:
      "Keep your webcam, screen share, and fullscreen mode active throughout the examination. Under the two-strike policy, the first violation triggers a warning and the second triggers automatic server-side submission.",
    status: "ACTIVE",
    durationMinutes: 45,
    passingMarks: 10,
    maxAttempts: 2,
    windowStart: new Date(now.getTime() - hourMs),
    windowEnd: new Date(now.getTime() + 14 * dayMs),
    allowUnproctoredDev: false,
    submittedForApprovalAt: new Date(now.getTime() - 2 * dayMs),
    approvedAt: new Date(now.getTime() - dayMs),
    activatedAt: new Date(now.getTime() - hourMs),
    questions: [
      {
        orderIndex: 1,
        type: QuestionType.MULTIPLE_CHOICE,
        prompt:
          "Which cookie attribute prevents client-side scripts from reading an authentication session token via document.cookie?",
        marks: 5,
        options: [
          { label: "HttpOnly", isCorrect: true },
          { label: "SameSite=None", isCorrect: false },
          { label: "Domain", isCorrect: false },
          { label: "Max-Age", isCorrect: false },
        ],
      },
      {
        orderIndex: 2,
        type: QuestionType.MULTIPLE_SELECT,
        prompt:
          "Select every defense that directly mitigates Cross-Site Request Forgery (CSRF) on cookie-authenticated state-changing endpoints.",
        marks: 5,
        options: [
          { label: "Session-bound cryptographic CSRF token verified on the server", isCorrect: true },
          { label: "Strict Origin / Referer header verification", isCorrect: true },
          { label: "Storing plaintext passwords in sessionStorage", isCorrect: false },
          { label: "SameSite=Lax or SameSite=Strict cookie attributes", isCorrect: true },
        ],
      },
      {
        orderIndex: 3,
        type: QuestionType.TRUE_FALSE,
        prompt:
          "A browser web application can enumerate every installed browser extension deterministically without false positives.",
        marks: 3,
        options: [
          { label: "True", isCorrect: false },
          { label: "False", isCorrect: true },
        ],
      },
      {
        orderIndex: 4,
        type: QuestionType.SUBJECTIVE_SHORT,
        prompt:
          "Explain why server-side password hashing uses a memory-hard KDF such as scrypt with a per-user random salt rather than unsalted SHA-256.",
        marks: 5,
        expectedWordLimit: 120,
      },
      {
        orderIndex: 5,
        type: QuestionType.SUBJECTIVE_LONG,
        prompt:
          "Design a database-enforced immutability strategy ensuring that finalized examination submissions and answers cannot be altered even by buggy application routes.",
        marks: 7,
        expectedWordLimit: 250,
      },
    ],
  });

  // Ensure explicit proctoring policy on proctoredExam enforcing camera + screen share + fullscreen
  await prisma.proctoringPolicy.upsert({
    where: { examId: proctoredExam.id },
    update: {
      isActive: true,
      requireWebcam: true,
      requireScreenShare: true,
      requireFullscreen: true,
      violationThreshold: 2,
      pauseOnMediaLoss: true,
    },
    create: {
      examId: proctoredExam.id,
      isInstitutionalDefault: false,
      isActive: true,
      updatedById: primaryAdmin.id,
      ...DEFAULT_PROCTORING_POLICY,
      requireWebcam: true,
      requireScreenShare: true,
      requireFullscreen: true,
      violationThreshold: 2,
      pauseOnMediaLoss: true,
    },
  });

  // Seed one finalized AUTO_SUBMITTED attempt on proctoredExam for secondaryStudent (leaving primaryStudent completely free to test manually!)
  const existingPriyaProctoredAttempt = await prisma.examAttempt.findUnique({
    where: {
      examId_studentId_attemptNumber: {
        examId: proctoredExam.id,
        studentId: secondaryStudent.id,
        attemptNumber: 1,
      },
    },
  });
  if (!existingPriyaProctoredAttempt) {
    const snapshots = buildAttemptSnapshots(
      proctoredExam,
      proctoredExam.questions,
      DEFAULT_PROCTORING_POLICY,
    );
    const q1 = proctoredExam.questions[0]!;
    const q1Correct = q1.options.find((o) => o.isCorrect)!;
    const startedAt = new Date(now.getTime() - 40 * 60_000);

    const createdAttempt = await prisma.examAttempt.create({
      data: {
        examId: proctoredExam.id,
        studentId: secondaryStudent.id,
        attemptNumber: 1,
        examVersion: proctoredExam.version,
        policyVersion: 1,
        status: "IN_PROGRESS",
        startedAt,
        expiresAt: new Date(startedAt.getTime() + 45 * 60_000),
        lastHeartbeatAt: new Date(now.getTime() - 32 * 60_000),
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: false,
        violationCount: 2,
        warningCount: 1,
        strikeThreshold: 2,
        questionSnapshotJson: snapshots.questionSnapshot as unknown as object,
        answerKeySnapshotJson: snapshots.answerKeySnapshot as unknown as object,
        policySnapshotJson: snapshots.policySnapshot as unknown as object,
      },
    });

    await prisma.examAnswer.create({
      data: {
        attemptId: createdAttempt.id,
        questionId: q1.id,
        selectedOptionIds: [q1Correct.id],
        isFinalized: false,
        lastClientSequence: 1,
      },
    });

    await prisma.integrityEvent.createMany({
      data: [
        {
          attemptId: createdAttempt.id,
          examId: proctoredExam.id,
          studentId: secondaryStudent.id,
          clientEventId: "demo-evt-priya-strike-1",
          eventType: IntegrityEventType.TAB_SWITCH,
          severity: IntegritySeverity.WARNING,
          source: "CLIENT",
          confidence: "OBSERVED",
          ruleEnabled: true,
          countedAsStrike: true,
          violationNumberAfter: 1,
          dedupGroupKey: "FOCUS_LOSS",
          description: "Candidate switched away from examination tab (Warning 1 of 2).",
          occurredAt: new Date(now.getTime() - 35 * 60_000),
        },
        {
          attemptId: createdAttempt.id,
          examId: proctoredExam.id,
          studentId: secondaryStudent.id,
          clientEventId: "demo-evt-priya-strike-2",
          eventType: IntegrityEventType.FULLSCREEN_EXIT,
          severity: IntegritySeverity.CRITICAL,
          source: "CLIENT",
          confidence: "OBSERVED",
          ruleEnabled: true,
          countedAsStrike: true,
          violationNumberAfter: 2,
          dedupGroupKey: "FULLSCREEN_LOSS",
          description:
            "Candidate exited required fullscreen mode; two-strike threshold reached and attempt auto-submitted.",
          occurredAt: new Date(now.getTime() - 32 * 60_000),
        },
      ],
    });

    await finalizeExamAttempt({
      attemptId: createdAttempt.id,
      reason: SubmissionReason.VIOLATION_THRESHOLD,
      actorId: secondaryStudent.id,
      actorRole: "STUDENT",
    });
  }

  // 7. Active Development-Unproctored Practice Quiz
  await ensureExamWithQuestions({
    courseId: cs401.id,
    createdById: primaryTeacher.id,
    approvedById: primaryAdmin.id,
    title: "CS401 Practice Quiz: Consensus Fundamentals (Dev Unproctored)",
    description:
      "Optional unproctored development quiz for testing question navigation, server autosave, and countdown timers without media prompts.",
    instructions: "Answer all four questions before submitting.",
    status: "ACTIVE",
    durationMinutes: 20,
    passingMarks: 6,
    maxAttempts: 3,
    windowStart: new Date(now.getTime() - hourMs),
    windowEnd: new Date(now.getTime() + 14 * dayMs),
    allowUnproctoredDev: true,
    submittedForApprovalAt: new Date(now.getTime() - 2 * dayMs),
    approvedAt: new Date(now.getTime() - dayMs),
    activatedAt: new Date(now.getTime() - hourMs),
    questions: [
      {
        orderIndex: 1,
        type: QuestionType.MULTIPLE_CHOICE,
        prompt:
          "In a Raft cluster of 5 nodes, how many nodes form the minimum quorum required to commit a log entry?",
        marks: 4,
        options: [
          { label: "2 nodes", isCorrect: false },
          { label: "3 nodes", isCorrect: true },
          { label: "4 nodes", isCorrect: false },
          { label: "5 nodes", isCorrect: false },
        ],
      },
      {
        orderIndex: 2,
        type: QuestionType.TRUE_FALSE,
        prompt: "Raft allows two different leaders to be elected in the same term.",
        marks: 3,
        options: [
          { label: "True", isCorrect: false },
          { label: "False", isCorrect: true },
        ],
      },
      {
        orderIndex: 3,
        type: QuestionType.MULTIPLE_SELECT,
        prompt: "Which RPC types are part of the core Raft consensus specification?",
        marks: 4,
        options: [
          { label: "RequestVote", isCorrect: true },
          { label: "AppendEntries", isCorrect: true },
          { label: "InstallSnapshot", isCorrect: true },
          { label: "TwoPhasePrepare", isCorrect: false },
        ],
      },
      {
        orderIndex: 4,
        type: QuestionType.SUBJECTIVE_SHORT,
        prompt: "State the Election Safety property in one or two sentences.",
        marks: 4,
        expectedWordLimit: 80,
      },
    ],
  });

  // 8. Completed Examination with Finalized Manual Attempt for primaryStudent (student@pariksha.local)
  const completedExam = await ensureExamWithQuestions({
    courseId: cs401.id,
    createdById: primaryTeacher.id,
    approvedById: primaryAdmin.id,
    title: "CS401 Diagnostic Quiz: Distributed Clocks and Quorum Reads",
    description:
      "Completed diagnostic quiz illustrating immutable submission receipts and finalized answer records.",
    instructions: "Closed-book diagnostic check.",
    status: "COMPLETED",
    durationMinutes: 30,
    passingMarks: 8,
    maxAttempts: 1,
    windowStart: new Date(now.getTime() - 5 * dayMs),
    windowEnd: new Date(now.getTime() - 4 * dayMs),
    allowUnproctoredDev: false,
    submittedForApprovalAt: new Date(now.getTime() - 7 * dayMs),
    approvedAt: new Date(now.getTime() - 6 * dayMs),
    activatedAt: new Date(now.getTime() - 5 * dayMs),
    questions: [
      {
        orderIndex: 1,
        type: QuestionType.MULTIPLE_CHOICE,
        prompt:
          "Under read/write quorum rules over N replicas, which inequality prevents stale reads?",
        marks: 5,
        options: [
          { label: "R + W > N", isCorrect: true },
          { label: "R + W = N", isCorrect: false },
          { label: "R * W < N", isCorrect: false },
          { label: "W >= 1", isCorrect: false },
        ],
      },
      {
        orderIndex: 2,
        type: QuestionType.TRUE_FALSE,
        prompt:
          "If event A happens-before event B, Lamport clock L(A) is strictly less than L(B), and the converse also holds.",
        marks: 5,
        options: [
          { label: "True", isCorrect: false },
          { label: "False", isCorrect: true },
        ],
      },
      {
        orderIndex: 3,
        type: QuestionType.MULTIPLE_SELECT,
        prompt: "Which properties are guaranteed by linearizability?",
        marks: 5,
        options: [
          { label: "Real-time ordering of non-overlapping operations", isCorrect: true },
          { label: "Single-object atomic appearance", isCorrect: true },
          { label: "Zero network latency during partitions", isCorrect: false },
        ],
      },
      {
        orderIndex: 4,
        type: QuestionType.SUBJECTIVE_SHORT,
        prompt:
          "Why does NTP clock skew make wall-clock timestamps unsafe for ordering concurrent distributed writes?",
        marks: 5,
        expectedWordLimit: 100,
      },
    ],
  });

  const existingRohanCompletedAttempt = await prisma.examAttempt.findUnique({
    where: {
      examId_studentId_attemptNumber: {
        examId: completedExam.id,
        studentId: primaryStudent.id,
        attemptNumber: 1,
      },
    },
  });
  if (!existingRohanCompletedAttempt) {
    const snapshots = buildAttemptSnapshots(
      completedExam,
      completedExam.questions,
      UNPROCTORED_DEV_POLICY,
    );
    const [cq1, cq2, cq3, cq4] = completedExam.questions;
    const startedAt = new Date(now.getTime() - 5 * dayMs + 10 * 60_000);

    const rohanAttempt = await prisma.examAttempt.create({
      data: {
        examId: completedExam.id,
        studentId: primaryStudent.id,
        attemptNumber: 1,
        examVersion: completedExam.version,
        policyVersion: 1,
        status: "IN_PROGRESS",
        startedAt,
        expiresAt: new Date(startedAt.getTime() + 30 * 60_000),
        lastHeartbeatAt: new Date(startedAt.getTime() + 18 * 60_000),
        cameraActive: true,
        screenShareActive: true,
        fullscreenActive: true,
        violationCount: 0,
        warningCount: 0,
        strikeThreshold: 2,
        questionSnapshotJson: snapshots.questionSnapshot as unknown as object,
        answerKeySnapshotJson: snapshots.answerKeySnapshot as unknown as object,
        policySnapshotJson: DEFAULT_PROCTORING_POLICY as unknown as object,
      },
    });

    await prisma.examAnswer.createMany({
      data: [
        {
          attemptId: rohanAttempt.id,
          questionId: cq1!.id,
          selectedOptionIds: [cq1!.options.find((o) => o.isCorrect)!.id],
          isFinalized: false,
          lastClientSequence: 1,
        },
        {
          attemptId: rohanAttempt.id,
          questionId: cq2!.id,
          selectedOptionIds: [cq2!.options.find((o) => o.isCorrect)!.id],
          isFinalized: false,
          lastClientSequence: 2,
        },
        {
          attemptId: rohanAttempt.id,
          questionId: cq3!.id,
          selectedOptionIds: cq3!.options.filter((o) => o.isCorrect).map((o) => o.id),
          isFinalized: false,
          lastClientSequence: 3,
        },
        {
          attemptId: rohanAttempt.id,
          questionId: cq4!.id,
          subjectiveText:
            "Physical clocks drift independently across hosts and NTP step adjustments can jump backward or lag by tens of milliseconds, violating causal ordering.",
          isFinalized: false,
          lastClientSequence: 4,
        },
      ],
    });

    await finalizeExamAttempt({
      attemptId: rohanAttempt.id,
      reason: SubmissionReason.MANUAL,
      actorId: primaryStudent.id,
      actorRole: "STUDENT",
    });
  }

  // 9. Pending-Approval Examination for Admin Review Queue
  await ensureExamWithQuestions({
    courseId: cs410.id,
    createdById: secondaryTeacher.id,
    title: "CS410 Midterm: MVCC, Write-Ahead Logging and Lock Isolation",
    description:
      "Submitted by instructor and awaiting administrator scheduling review and approval.",
    instructions: "Answer all questions clearly. Partial credit applies to multi-select questions.",
    status: "PENDING_APPROVAL",
    durationMinutes: 60,
    passingMarks: 8,
    maxAttempts: 1,
    windowStart: new Date(now.getTime() + 2 * dayMs),
    windowEnd: new Date(now.getTime() + 9 * dayMs),
    allowUnproctoredDev: false,
    submittedForApprovalAt: new Date(now.getTime() - 3 * hourMs),
    questions: [
      {
        orderIndex: 1,
        type: QuestionType.MULTIPLE_CHOICE,
        prompt:
          "Under ARIES write-ahead logging, what must be flushed to durable storage before a transaction is reported committed?",
        marks: 5,
        options: [
          { label: "All dirty data pages modified by the transaction", isCorrect: false },
          { label: "All log records up to and including the commit record", isCorrect: true },
          { label: "The entire buffer pool checkpoint image", isCorrect: false },
          { label: "Secondary B-tree leaf pages only", isCorrect: false },
        ],
      },
      {
        orderIndex: 2,
        type: QuestionType.TRUE_FALSE,
        prompt:
          "PostgreSQL Snapshot Isolation (Repeatable Read) prevents dirty reads and non-repeatable reads without blocking concurrent readers on writers.",
        marks: 5,
        options: [
          { label: "True", isCorrect: true },
          { label: "False", isCorrect: false },
        ],
      },
      {
        orderIndex: 3,
        type: QuestionType.MULTIPLE_SELECT,
        prompt: "Which anomalies are prevented at the Serializable isolation level?",
        marks: 5,
        options: [
          { label: "Dirty reads", isCorrect: true },
          { label: "Phantom reads", isCorrect: true },
          { label: "Write skew", isCorrect: true },
          { label: "Hardware disk sector corruption", isCorrect: false },
        ],
      },
      {
        orderIndex: 4,
        type: QuestionType.SUBJECTIVE_SHORT,
        prompt:
          "Compare pessimistic two-phase locking (2PL) with multi-version concurrency control (MVCC) for read-heavy workloads.",
        marks: 5,
        expectedWordLimit: 120,
      },
    ],
  });

  // 10. Fresh clearly labelled development-only proctoring regression examination
  //     (preserves historical attempts on CS405 Proctored Assessment untouched)
  const regressionExam = await ensureExamWithQuestions({
    courseId: cs405.id,
    createdById: primaryTeacher.id,
    approvedById: primaryAdmin.id,
    title: "CS405 [DEV REGRESSION] Safari & Browser Proctoring Two-Strike Verification",
    description:
      "Development-only proctoring regression examination for verifying physical macOS Safari and Chromium fullscreen exits, pause/resume recovery, and two-strike automatic submission.",
    instructions:
      "1. Complete camera, screen-share, and fullscreen preflight checks. 2. Exit fullscreen once to verify Strike 1 of 2 and pause recovery. 3. Restore fullscreen and click Resume Examination. 4. Exit fullscreen a second time to verify Strike 2 of 2 automatic submission.",
    status: "ACTIVE",
    durationMinutes: 45,
    passingMarks: 6,
    maxAttempts: 10,
    windowStart: new Date(now.getTime() - hourMs),
    windowEnd: new Date(now.getTime() + 14 * dayMs),
    allowUnproctoredDev: false,
    submittedForApprovalAt: new Date(now.getTime() - hourMs),
    approvedAt: new Date(now.getTime() - hourMs),
    activatedAt: new Date(now.getTime() - hourMs),
    questions: [
      {
        orderIndex: 1,
        type: QuestionType.MULTIPLE_CHOICE,
        prompt:
          "Under Pariksha's two-strike proctoring policy, what occurs on the first confirmed fullscreen exit during an active attempt?",
        marks: 5,
        options: [
          { label: "Strike 1 of 2 is recorded on the server and the attempt pauses until fullscreen is restored", isCorrect: true },
          { label: "The violation is ignored with zero strikes", isCorrect: false },
          { label: "The examination deadline is extended by 15 minutes", isCorrect: false },
          { label: "Raw webcam video is uploaded to public storage", isCorrect: false },
        ],
      },
      {
        orderIndex: 2,
        type: QuestionType.TRUE_FALSE,
        prompt:
          "Resuming a paused proctored examination preserves all previously recorded strikes on the attempt.",
        marks: 5,
        options: [
          { label: "True", isCorrect: true },
          { label: "False", isCorrect: false },
        ],
      },
      {
        orderIndex: 3,
        type: QuestionType.SUBJECTIVE_SHORT,
        prompt:
          "Record any notes during your physical Safari or Chromium proctoring verification run.",
        marks: 5,
        isRequired: false,
        expectedWordLimit: 100,
      },
    ],
  });

  await prisma.proctoringPolicy.upsert({
    where: { examId: regressionExam.id },
    update: {
      isActive: true,
      requireWebcam: true,
      requireScreenShare: true,
      requireFullscreen: true,
      detectFullscreenExit: true,
      detectTabSwitch: true,
      detectWindowBlur: true,
      pauseOnMediaLoss: true,
      dedupWindowSeconds: 3,
      violationThreshold: 2,
    },
    create: {
      examId: regressionExam.id,
      isInstitutionalDefault: false,
      isActive: true,
      updatedById: primaryAdmin.id,
      ...DEFAULT_PROCTORING_POLICY,
      requireWebcam: true,
      requireScreenShare: true,
      requireFullscreen: true,
      detectFullscreenExit: true,
      detectTabSwitch: true,
      detectWindowBlur: true,
      pauseOnMediaLoss: true,
      dedupWindowSeconds: 3,
      violationThreshold: 2,
    },
  });

  console.log("[seed:demo] Development demonstration dataset is ready:");
  console.log(`  - Courses: CS401, CS405, CS410`);
  console.log(`  - Active proctored exam (camera + screen share required): "${proctoredExam.title}" (${proctoredExam.id})`);
  console.log(`  - Dev proctoring regression exam (up to 10 attempts): "${regressionExam.title}" (${regressionExam.id})`);
  console.log(`  - Completed exam with finalized receipt: "${completedExam.title}" (${completedExam.id})`);
}

main()
  .catch((err) => {
    console.error("[seed:demo] Failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
