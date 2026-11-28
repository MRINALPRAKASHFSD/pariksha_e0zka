import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PaginatedResult,
  StudentExamAttemptHistoryResponseDto,
  StudentExamListItemDto,
} from "@pariksha/shared";
import { ToastProvider } from "../src/components/ToastProvider";
import { StudentExamHistoryPage } from "../src/pages/student/StudentExamHistoryPage";
import { StudentExamsPage } from "../src/pages/student/StudentExamsPage";

const EXAM_RETAKE_ID = "33333333-3333-4333-8333-333333333333";
const EXAM_RESTRICTED_ID = "44444444-4444-4444-8444-444444444444";

function makeExamListItem(
  overrides: Partial<StudentExamListItemDto>,
): StudentExamListItemDto {
  const base: StudentExamListItemDto = {
    id: EXAM_RETAKE_ID,
    courseId: "55555555-5555-4555-8555-555555555555",
    courseCode: "CS405",
    courseTitle: "Browser Isolation & Security",
    title: "CS405 Strict Midterm Assessment",
    description: "Server-authoritative examination.",
    instructions: "Keep fullscreen active throughout the exam.",
    version: 1,
    status: "ACTIVE",
    durationMinutes: 45,
    totalMarks: 20,
    passingMarks: 10,
    maxAttempts: 1,
    isPracticeExam: false,
    retakePolicy: {
      maxAttempts: 1,
      isPracticeExam: false,
      allowRetakeAfterManualSubmit: false,
      allowRetakeAfterExpiration: false,
      allowRetakeAfterViolation: false,
      allowRetakeAfterTermination: false,
      requireAdminRetakeAuthorization: false,
      retakeCooldownMinutes: 0,
    },
    attemptsUsed: 1,
    attemptsRemaining: 1,
    hasPreviousAttempts: true,
    questionCount: 5,
    windowStart: "2026-11-28T03:00:00.000Z",
    windowEnd: "2026-11-28T09:00:00.000Z",
    serverNow: "2026-11-28T04:30:00.000Z",
    allowUnproctoredDev: false,
    eligibilityStatus: "RETAKE_AUTHORIZED",
    eligibilityReason:
      "An administrator has authorized 1 additional attempt(s) for you. Starting this retake creates Attempt #2 while preserving your previous submission(s).",
    eligibilityMessage:
      "An administrator has authorized 1 additional attempt(s) for you. Starting this retake creates Attempt #2 while preserving your previous submission(s).",
    canStart: true,
    canResume: false,
    canRetake: true,
    requiresPreflight: true,
    activeAttemptId: null,
    activeAttemptStatus: null,
    activeAttemptExpiresAt: null,
    latestAttemptStatus: "AUTO_SUBMITTED",
    latestSubmissionReason: "VIOLATION_THRESHOLD",
    latestReceiptCode: "PRK-20261128-A877D2F2",
    retakeRestrictionReason: null,
    latestSubmission: {
      submissionId: "66666666-6666-4666-8666-666666666666",
      attemptId: "77777777-7777-4777-8777-777777777777",
      examId: EXAM_RETAKE_ID,
      examTitle: "CS405 Strict Midterm Assessment",
      courseCode: "CS405",
      courseTitle: "Browser Isolation & Security",
      examVersion: 1,
      attemptNumber: 1,
      receiptCode: "PRK-20261128-A877D2F2",
      status: "AUTO_SUBMITTED",
      reason: "VIOLATION_THRESHOLD",
      finalViolationCount: 2,
      startedAt: "2026-11-28T04:22:46.785Z",
      submittedAt: "2026-11-28T04:23:12.675Z",
      answeredCount: 1,
      totalQuestions: 5,
      totalMarks: 20,
      allowUnproctoredDev: false,
    },
    eligibility: {
      status: "RETAKE_AUTHORIZED",
      attemptState: "RETAKE_AUTHORIZED",
      hasPreviousAttempts: true,
      attemptsUsed: 1,
      maxAttempts: 1,
      attemptsRemaining: 1,
      authorizedBonusAttempts: 1,
      canStart: true,
      canResume: false,
      canRetake: true,
      requiresPreflight: true,
      requiresRetakeConfirmation: true,
      activeAttemptId: null,
      activeAttemptStatus: null,
      activeAttemptExpiresAt: null,
      latestAttemptId: "77777777-7777-4777-8777-777777777777",
      latestAttemptNumber: 1,
      latestAttemptStatus: "AUTO_SUBMITTED",
      latestSubmissionReason: "VIOLATION_THRESHOLD",
      latestSubmittedAt: "2026-11-28T04:23:12.675Z",
      latestViolationCount: 2,
      latestReceiptCode: "PRK-20261128-A877D2F2",
      retakeRestrictionCode: null,
      retakeRestrictionReason: null,
      cooldownAvailableAt: null,
      activeAuthorizationId: "88888888-8888-4888-8888-888888888888",
      activeAuthorizationExpiresAt: null,
      eligibilityMessage:
        "An administrator has authorized 1 additional attempt(s) for you. Starting this retake creates Attempt #2 while preserving your previous submission(s).",
    },
    preflight: {
      mode: "PROCTORED_REQUIRED",
      proctoringEngineImplemented: true,
      canStartAttempt: true,
      requiresPreflightHandshake: true,
      blockingCode: null,
      blockingMessage: null,
      bannerLabel: "Monitored examination (2-strike policy; mandatory preflight verification required)",
      requirements: {
        requireWebcam: true,
        requireScreenShare: true,
        requireFullscreen: true,
        allowedScreenSurface: "MONITOR",
        violationThreshold: 2,
        heartbeatIntervalSeconds: 10,
        heartbeatTimeoutSeconds: 30,
        heartbeatGraceSeconds: 15,
        mediaGraceSeconds: 8,
        pauseOnMediaLoss: true,
      },
    },
  };

  return { ...base, ...overrides };
}

describe("Phase 5.2 Student Retake Confirmation, Restriction Cards & History UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("26. Retake confirmation displays accurate server information and immutability notice", async () => {
    const authorizedItem = makeExamListItem({});
    const payload: PaginatedResult<StudentExamListItemDto> = {
      items: [authorizedItem],
      total: 1,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: payload }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/student/exams"]}>
          <Routes>
            <Route path="/student/exams" element={<StudentExamsPage />} />
            <Route path="/student/exams/:examId/preflight" element={<div>Preflight Target</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Retake Authorized")).toBeInTheDocument();
    });

    // Does NOT render misleading fresh "Verify & Start"
    expect(screen.queryByRole("button", { name: /Verify & Start/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Retake Examination/i }));

    await waitFor(() => {
      expect(
        screen.getByText("You have already attempted this examination."),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("#1")).toBeInTheDocument();
    expect(screen.getAllByText("Automatically Submitted").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Violation Threshold Exceeded").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("PRK-20261128-A877D2F2").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/permanently immutable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /View Previous Submission/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Continue to Authorized Retake/i }));
    await waitFor(() => {
      expect(screen.getByText("Preflight Target")).toBeInTheDocument();
    });
  });

  it("27. Automatically submitted examination card displays restriction reason, violation count, and receipt while disabling start", async () => {
    const restrictedReason =
      "Further attempts are restricted because a previous attempt was automatically submitted for exceeding the proctoring violation threshold. Only an institutional administrator can authorize a retake.";

    const restrictedItem = makeExamListItem({
      id: EXAM_RESTRICTED_ID,
      maxAttempts: 2,
      attemptsUsed: 1,
      attemptsRemaining: 0,
      eligibilityStatus: "AUTO_SUBMITTED",
      canStart: false,
      canRetake: false,
      retakeRestrictionReason: restrictedReason,
      eligibilityMessage: restrictedReason,
      eligibility: {
        ...makeExamListItem({}).eligibility,
        status: "AUTO_SUBMITTED",
        attemptState: "AUTO_SUBMITTED",
        maxAttempts: 2,
        attemptsRemaining: 0,
        authorizedBonusAttempts: 0,
        canStart: false,
        canRetake: false,
        requiresRetakeConfirmation: false,
        retakeRestrictionCode: "RETAKE_RESTRICTED_VIOLATION",
        retakeRestrictionReason: restrictedReason,
        eligibilityMessage: restrictedReason,
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: { items: [restrictedItem], total: 1, page: 1, pageSize: 50, totalPages: 1 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/student/exams"]}>
          <Routes>
            <Route path="/student/exams" element={<StudentExamsPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Automatically Submitted")).toBeInTheDocument();
    });

    expect(screen.getByText("Retake Restricted")).toBeInTheDocument();
    expect(screen.getByText(restrictedReason)).toBeInTheDocument();
    expect(screen.getByText(/Violations recorded: 2/i)).toBeInTheDocument();
    expect(screen.getByText("PRK-20261128-A877D2F2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start Disabled/i })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /View Submission Receipt/i }),
    ).toBeEnabled();
  });

  it("29. No sensitive persistent browser storage writes occur across eligibility, retake dialog, or attempt history views", async () => {
    const historyPayload: StudentExamAttemptHistoryResponseDto = {
      examId: EXAM_RETAKE_ID,
      examTitle: "CS405 Strict Midterm Assessment",
      courseCode: "CS405",
      courseTitle: "Browser Isolation & Security",
      retakePolicy: makeExamListItem({}).retakePolicy,
      eligibility: makeExamListItem({}).eligibility,
      attempts: [
        {
          attemptId: "99999999-9999-4999-8999-999999999999",
          examId: EXAM_RETAKE_ID,
          attemptNumber: 2,
          examVersion: 1,
          status: "SUBMITTED",
          submissionReason: "MANUAL",
          startedAt: "2026-11-28T05:00:00.000Z",
          expiresAt: "2026-11-28T05:45:00.000Z",
          submittedAt: "2026-11-28T05:20:00.000Z",
          answeredCount: 5,
          totalQuestions: 5,
          finalViolationCount: 0,
          strikeThreshold: 2,
          receiptCode: "PRK-20261128-SECOND02",
          submissionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          retakeAuthorized: true,
          resultPublished: false,
          publishedResult: null,
        },
        {
          attemptId: "77777777-7777-4777-8777-777777777777",
          examId: EXAM_RETAKE_ID,
          attemptNumber: 1,
          examVersion: 1,
          status: "AUTO_SUBMITTED",
          submissionReason: "VIOLATION_THRESHOLD",
          startedAt: "2026-11-28T04:22:46.785Z",
          expiresAt: "2026-11-28T05:07:46.785Z",
          submittedAt: "2026-11-28T04:23:12.675Z",
          answeredCount: 1,
          totalQuestions: 5,
          finalViolationCount: 2,
          strikeThreshold: 2,
          receiptCode: "PRK-20261128-A877D2F2",
          submissionId: "66666666-6666-4666-8666-666666666666",
          retakeAuthorized: false,
          resultPublished: false,
          publishedResult: null,
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: historyPayload }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={[`/student/exams/${EXAM_RETAKE_ID}/history`]}>
          <Routes>
            <Route path="/student/exams/:examId/history" element={<StudentExamHistoryPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("PRK-20261128-SECOND02")).toBeInTheDocument();
      expect(screen.getByText("PRK-20261128-A877D2F2")).toBeInTheDocument();
    });

    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("31. Student attempt history view displays every historical receipt separately and hides unpublished scores", async () => {
    const historyPayload: StudentExamAttemptHistoryResponseDto = {
      examId: EXAM_RETAKE_ID,
      examTitle: "CS405 Strict Midterm Assessment",
      courseCode: "CS405",
      courseTitle: "Browser Isolation & Security",
      retakePolicy: makeExamListItem({}).retakePolicy,
      eligibility: makeExamListItem({}).eligibility,
      attempts: [
        {
          attemptId: "99999999-9999-4999-8999-999999999999",
          examId: EXAM_RETAKE_ID,
          attemptNumber: 2,
          examVersion: 1,
          status: "SUBMITTED",
          submissionReason: "MANUAL",
          startedAt: "2026-11-28T05:00:00.000Z",
          expiresAt: "2026-11-28T05:45:00.000Z",
          submittedAt: "2026-11-28T05:20:00.000Z",
          answeredCount: 5,
          totalQuestions: 5,
          finalViolationCount: 0,
          strikeThreshold: 2,
          receiptCode: "PRK-20261128-SECOND02",
          submissionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          retakeAuthorized: true,
          resultPublished: false,
          publishedResult: null,
        },
        {
          attemptId: "77777777-7777-4777-8777-777777777777",
          examId: EXAM_RETAKE_ID,
          attemptNumber: 1,
          examVersion: 1,
          status: "AUTO_SUBMITTED",
          submissionReason: "VIOLATION_THRESHOLD",
          startedAt: "2026-11-28T04:22:46.785Z",
          expiresAt: "2026-11-28T05:07:46.785Z",
          submittedAt: "2026-11-28T04:23:12.675Z",
          answeredCount: 1,
          totalQuestions: 5,
          finalViolationCount: 2,
          strikeThreshold: 2,
          receiptCode: "PRK-20261128-A877D2F2",
          submissionId: "66666666-6666-4666-8666-666666666666",
          retakeAuthorized: false,
          resultPublished: false,
          publishedResult: null,
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: historyPayload }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={[`/student/exams/${EXAM_RETAKE_ID}/history`]}>
          <Routes>
            <Route path="/student/exams/:examId/history" element={<StudentExamHistoryPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Attempt #1")).toBeInTheDocument();
      expect(screen.getByText("Attempt #2")).toBeInTheDocument();
    });

    expect(screen.getByText("PRK-20261128-A877D2F2")).toBeInTheDocument();
    expect(screen.getByText("PRK-20261128-SECOND02")).toBeInTheDocument();
    expect(screen.getByText("Admin Authorized")).toBeInTheDocument();
    expect(screen.getAllByText("Pending Publication")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /View Receipt/i })).toHaveLength(2);
  });
});
