import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PROCTORING_POLICY } from "@pariksha/shared";
import { ToastProvider } from "../src/components/ToastProvider";
import {
  clearPendingProctoringStreams,
  setPendingProctoringStreams,
} from "../src/lib/activeProctoringStreams";
import { setInMemoryCsrfToken } from "../src/lib/api";
import { isWindowFullscreenWithoutDomApi } from "../src/lib/fullscreen";
import { StudentExamPreflightPage } from "../src/pages/student/StudentExamPreflightPage";
import { StudentExamTakingPage } from "../src/pages/student/StudentExamTakingPage";

// Mock Socket.IO silent (emits zero events, proving HTTP reconciliation handles Socket.IO loss)
vi.mock("socket.io-client", () => ({
  io: () => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

const EXAM_ID = "22222222-2222-4222-8222-222222222222";
const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";

interface FullscreenHarnessCtl {
  setWebkitFs: (el: Element | null) => void;
  camStopSpy: () => void;
  screenStopSpy: () => void;
  exitFsSpy: () => Promise<void>;
}

function setupBrowserMediaAndSafariFullscreen(): FullscreenHarnessCtl {
  let webkitFsEl: Element | null = null;
  const camStopSpy = vi.fn<() => void>();
  const screenStopSpy = vi.fn<() => void>();
  const exitFsSpy = vi.fn<() => Promise<void>>(async () => {
    webkitFsEl = null;
    document.dispatchEvent(new Event("webkitfullscreenchange"));
  });

  const makeLiveStream = (id: string, stopSpy: () => void, surface?: string) => {
    const track = {
      kind: "video",
      readyState: "live",
      stop: stopSpy,
      getSettings: () => (surface ? { displaySurface: surface } : { width: 640, height: 360 }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    return {
      id,
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;
  };

  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => makeLiveStream("cam-1", camStopSpy)),
      getDisplayMedia: vi.fn(async () => makeLiveStream("scr-1", screenStopSpy, "monitor")),
    },
  });

  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => null,
  });
  Object.defineProperty(document, "webkitFullscreenElement", {
    configurable: true,
    get: () => webkitFsEl,
  });

  (document.documentElement as unknown as Record<string, unknown>).requestFullscreen = undefined;
  (document.documentElement as unknown as Record<string, unknown>).webkitRequestFullscreen = vi.fn(
    () => {
      webkitFsEl = document.documentElement;
      document.dispatchEvent(new Event("webkitfullscreenchange"));
    },
  );
  (document as unknown as Record<string, unknown>).exitFullscreen = undefined;
  (document as unknown as Record<string, unknown>).webkitExitFullscreen = exitFsSpy;

  return {
    setWebkitFs(el) {
      webkitFsEl = el;
      document.dispatchEvent(new Event("webkitfullscreenchange"));
    },
    camStopSpy,
    screenStopSpy,
    exitFsSpy,
  };
}

function buildProctoredAttemptDto(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: ATTEMPT_ID,
    examId: EXAM_ID,
    examTitle: "CS405 Proctored Assessment",
    courseCode: "CS405",
    courseTitle: "Application Security",
    examVersion: 1,
    instructions: "Keep camera, screen share, and fullscreen active.",
    status: "IN_PROGRESS",
    finalizationReason: null,
    attemptNumber: 1,
    startedAt: new Date(now - 10_000).toISOString(),
    expiresAt: new Date(now + 2400_000).toISOString(),
    serverNow: new Date(now).toISOString(),
    submittedAt: null,
    durationMinutes: 45,
    remainingSeconds: 2400,
    totalMarks: 5,
    passingMarks: 2,
    shuffleQuestions: false,
    shuffleOptions: false,
    revision: 1,
    isLocked: false,
    allowUnproctoredDev: false,
    violationCount: 0,
    warningCount: 0,
    strikeThreshold: 2,
    policyVersion: 1,
    pauseReason: null as string | null,
    cameraActive: true,
    screenShareActive: true,
    fullscreenActive: true,
    lastHeartbeatAt: new Date(now).toISOString(),
    recentIntegrityEvents: [] as Array<Record<string, unknown>>,
    policy: { ...DEFAULT_PROCTORING_POLICY },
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
        allowedScreenSurface: "ANY",
        violationThreshold: 2,
        heartbeatIntervalSeconds: 10,
        heartbeatTimeoutSeconds: 30,
        heartbeatGraceSeconds: 15,
        mediaGraceSeconds: 8,
        pauseOnMediaLoss: true,
      },
    },
    questions: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        type: "TRUE_FALSE",
        prompt: "HttpOnly cookies prevent document.cookie reads.",
        marks: 5,
        negativeMarks: 0,
        orderIndex: 1,
        isRequired: true,
        options: [
          { id: "44444444-4444-4444-8444-444444444444", label: "A", text: "True", orderIndex: 1 },
          { id: "66666666-6666-4666-8666-666666666666", label: "B", text: "False", orderIndex: 2 },
        ],
      },
    ],
    answers: [] as Array<Record<string, unknown>>,
    receipt: null as Record<string, unknown> | null,
    ...overrides,
  };
}

function seedAdoptedLiveStreams(ctl: FullscreenHarnessCtl) {
  const mkTrack = (stopFn: () => void) => ({
    kind: "video",
    readyState: "live",
    stop: stopFn,
    getSettings: () => ({ displaySurface: "monitor" }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  const camTrack = mkTrack(ctl.camStopSpy);
  const scrTrack = mkTrack(ctl.screenStopSpy);

  setPendingProctoringStreams({
    attemptId: ATTEMPT_ID,
    cameraStream: {
      id: "handoff-cam",
      getTracks: () => [camTrack],
      getVideoTracks: () => [camTrack],
    } as unknown as MediaStream,
    screenStream: {
      id: "handoff-scr",
      getTracks: () => [scrTrack],
      getVideoTracks: () => [scrTrack],
    } as unknown as MediaStream,
    displaySurface: "monitor",
  });
}

function renderExamRunner() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/student/exams/${EXAM_ID}/attempt/${ATTEMPT_ID}`]}>
        <Routes>
          <Route
            path="/student/exams/:examId/attempt/:attemptId"
            element={<StudentExamTakingPage />}
          />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("Phase 5.1 Safari WebKit Fullscreen, Authoritative Strike Counter & Recovery UI Regression Tests", () => {
  beforeEach(() => {
    setInMemoryCsrfToken("unit-test-csrf");
    clearPendingProctoringStreams();
  });

  afterEach(() => {
    clearPendingProctoringStreams();
    vi.restoreAllMocks();
  });

  it("Fullscreen exit before attempt start records no strike", async () => {
    const ctl = setupBrowserMediaAndSafariFullscreen();
    const integrityCalls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/integrity-events")) integrityCalls.push(url);
        if (url.endsWith("/api/v1/health")) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({ success: true, data: { status: "ok" } }),
          };
        }
        if (url.endsWith(`/api/v1/student/exams/${EXAM_ID}/preflight`)) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({
              success: true,
              data: {
                examId: EXAM_ID,
                examTitle: "CS405 Proctored Assessment",
                courseCode: "CS405",
                courseTitle: "Application Security",
                instructions: "Test instructions",
                durationMinutes: 45,
                totalMarks: 25,
                allowUnproctoredDev: false,
                policyVersion: 1,
                policy: { ...DEFAULT_PROCTORING_POLICY },
                preflight: buildProctoredAttemptDto().preflight,
                privacyNotice: "Local media verification only.",
                browserLimitations: [],
              },
            }),
          };
        }
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) };
      }),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={[`/student/exams/${EXAM_ID}/preflight`]}>
          <Routes>
            <Route path="/student/exams/:examId/preflight" element={<StudentExamPreflightPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enable Camera" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Enable Camera" }));
    fireEvent.click(screen.getByRole("button", { name: "Share Screen" }));
    fireEvent.click(screen.getByRole("button", { name: "Enter Fullscreen" }));
    fireEvent.click(screen.getByRole("checkbox"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Launch Proctored Examination" })).toBeEnabled();
    });

    act(() => {
      ctl.setWebkitFs(null);
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Launch Proctored Examination" })).toBeDisabled();
    });
    expect(integrityCalls).toHaveLength(0);
  });

  it("Recovery dialog displays server-confirmed strike count", async () => {
    const ctl = setupBrowserMediaAndSafariFullscreen();
    act(() => ctl.setWebkitFs(document.documentElement));
    seedAdoptedLiveStreams(ctl);

    let serverState = buildProctoredAttemptDto();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url.endsWith(`/attempts/${ATTEMPT_ID}`) && method === "GET") {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({ success: true, data: serverState }),
          };
        }
        if (url.endsWith(`/attempts/${ATTEMPT_ID}/integrity-events`)) {
          serverState = {
            ...serverState,
            violationCount: 1,
            warningCount: 1,
            status: "PAUSED",
            pauseReason: "FULLSCREEN_EXIT",
            fullscreenActive: false,
          };
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({
              success: true,
              data: {
                event: {
                  id: "evt-fs-1",
                  attemptId: ATTEMPT_ID,
                  examId: EXAM_ID,
                  studentId: "stu-1",
                  clientEventId: "c-1",
                  eventType: "FULLSCREEN_EXIT",
                  severity: "STRIKE",
                  source: "CLIENT",
                  confidence: "OBSERVED",
                  ruleEnabled: true,
                  countedAsStrike: true,
                  violationNumberAfter: 1,
                  dedupGroupKey: "FULLSCREEN_LOSS",
                  incidentKey: "FULLSCREEN_LOSS:1",
                  deduplicatedIntoId: null,
                  description: "Fullscreen mode exited.",
                  metadata: null,
                  occurredAt: new Date().toISOString(),
                  createdAt: new Date().toISOString(),
                },
                duplicate: false,
                deduplicated: false,
                attemptStatus: "PAUSED",
                violationCount: 1,
                warningCount: 1,
                strikeThreshold: 2,
                remainingStrikes: 1,
                warningIssued: true,
                autoSubmitted: false,
                paused: true,
                pauseReason: "FULLSCREEN_EXIT",
                receipt: null,
              },
            }),
          };
        }
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) };
      }),
    );

    renderExamRunner();
    await waitFor(() => {
      expect(screen.getByText("Strikes: 0 / 2")).toBeInTheDocument();
    });

    act(() => ctl.setWebkitFs(null));

    await waitFor(() => {
      expect(screen.getByText("INTEGRITY WARNING — STRIKE 1 OF 2")).toBeInTheDocument();
    });
    expect(screen.getByText(/Observed event: Fullscreen mode exited\./i)).toBeInTheDocument();
    expect(
      screen.getByText(/Your examination has recorded one integrity violation\./i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Restore fullscreen to continue\. Another qualifying violation will automatically submit your examination\./i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close dialog" })).not.toBeInTheDocument();
  });

  it("Socket.IO notification loss does not leave a permanently stale counter", async () => {
    const ctl = setupBrowserMediaAndSafariFullscreen();
    act(() => ctl.setWebkitFs(document.documentElement));
    seedAdoptedLiveStreams(ctl);

    let serverState = buildProctoredAttemptDto();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url.endsWith(`/attempts/${ATTEMPT_ID}`) && method === "GET") {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({ success: true, data: serverState }),
          };
        }
        if (url.endsWith(`/attempts/${ATTEMPT_ID}/integrity-events`)) {
          serverState = { ...serverState, violationCount: 1, warningCount: 1 };
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({
              success: true,
              data: {
                event: {
                  id: "evt-rc-1",
                  attemptId: ATTEMPT_ID,
                  examId: EXAM_ID,
                  studentId: "stu-1",
                  clientEventId: "rc-1",
                  eventType: "RIGHT_CLICK_ATTEMPT",
                  severity: "STRIKE",
                  source: "CLIENT",
                  confidence: "OBSERVED",
                  ruleEnabled: true,
                  countedAsStrike: true,
                  violationNumberAfter: 1,
                  dedupGroupKey: "CONTEXT_MENU_ACTION",
                  incidentKey: "CONTEXT_MENU_ACTION:1",
                  deduplicatedIntoId: null,
                  description: "Right-click blocked.",
                  metadata: null,
                  occurredAt: new Date().toISOString(),
                  createdAt: new Date().toISOString(),
                },
                duplicate: false,
                deduplicated: false,
                attemptStatus: "IN_PROGRESS",
                violationCount: 1,
                warningCount: 1,
                strikeThreshold: 2,
                remainingStrikes: 1,
                warningIssued: true,
                autoSubmitted: false,
                paused: false,
                pauseReason: null,
                receipt: null,
              },
            }),
          };
        }
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) };
      }),
    );

    renderExamRunner();
    await waitFor(() => {
      expect(screen.getByText("Strikes: 0 / 2")).toBeInTheDocument();
    });

    // Socket.IO is mocked to emit zero events; HTTP response alone updates authoritative counter
    fireEvent.contextMenu(screen.getByText("HttpOnly cookies prevent document.cookie reads."));
    await waitFor(() => {
      expect(screen.getByText("Strikes: 1 / 2")).toBeInTheDocument();
    });
  });

  it("Failed integrity API requests are handled visibly", async () => {
    const ctl = setupBrowserMediaAndSafariFullscreen();
    act(() => ctl.setWebkitFs(document.documentElement));
    seedAdoptedLiveStreams(ctl);

    const serverState = buildProctoredAttemptDto();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url.endsWith(`/attempts/${ATTEMPT_ID}`) && method === "GET") {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({ success: true, data: serverState }),
          };
        }
        if (url.endsWith(`/attempts/${ATTEMPT_ID}/integrity-events`)) {
          return {
            ok: false,
            status: 503,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({
              success: false,
              error: { code: "SERVICE_UNAVAILABLE", message: "Telemetry endpoint unreachable" },
            }),
          };
        }
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) };
      }),
    );

    renderExamRunner();
    await waitFor(() => {
      expect(screen.getByText("Strikes: 0 / 2")).toBeInTheDocument();
    });

    fireEvent.contextMenu(screen.getByText("HttpOnly cookies prevent document.cookie reads."));

    await waitFor(() => {
      expect(screen.getByText("Strikes: 0 / 2 (Sync Pending)")).toBeInTheDocument();
    });
    expect(screen.getByText(/Integrity monitoring sync failed/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry Telemetry Sync/i })).toBeInTheDocument();
  });

  it("Refresh restores server-confirmed strike count", async () => {
    const ctl = setupBrowserMediaAndSafariFullscreen();
    act(() => ctl.setWebkitFs(document.documentElement));
    seedAdoptedLiveStreams(ctl);

    const serverStateWithStrike = buildProctoredAttemptDto({
      violationCount: 1,
      warningCount: 1,
      recentIntegrityEvents: [
        {
          id: "evt-prior",
          attemptId: ATTEMPT_ID,
          examId: EXAM_ID,
          studentId: "stu-1",
          clientEventId: "c-prior",
          eventType: "FULLSCREEN_EXIT",
          severity: "STRIKE",
          source: "CLIENT",
          confidence: "OBSERVED",
          ruleEnabled: true,
          countedAsStrike: true,
          violationNumberAfter: 1,
          dedupGroupKey: "FULLSCREEN_LOSS",
          incidentKey: "FULLSCREEN_LOSS:1",
          deduplicatedIntoId: null,
          description: "Fullscreen mode exited.",
          metadata: null,
          occurredAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ success: true, data: serverStateWithStrike }),
      })),
    );

    const view = renderExamRunner();
    await waitFor(() => {
      expect(screen.getByText("Strikes: 1 / 2")).toBeInTheDocument();
    });

    // Simulate refresh via unmount + remount
    view.unmount();
    seedAdoptedLiveStreams(ctl);
    renderExamRunner();
    await waitFor(() => {
      expect(screen.getByText("Strikes: 1 / 2")).toBeInTheDocument();
    });
  });

  it("Sensitive examination data is not persisted in browser storage", async () => {
    const localSetSpy = vi.spyOn(Storage.prototype, "setItem");
    const sessionSetSpy = vi.spyOn(window.sessionStorage, "setItem");
    const ctl = setupBrowserMediaAndSafariFullscreen();
    act(() => ctl.setWebkitFs(document.documentElement));
    seedAdoptedLiveStreams(ctl);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ success: true, data: buildProctoredAttemptDto({ violationCount: 1 }) }),
      })),
    );

    renderExamRunner();
    await waitFor(() => {
      expect(screen.getByText("Strikes: 1 / 2")).toBeInTheDocument();
    });

    expect(localSetSpy).not.toHaveBeenCalled();
    expect(sessionSetSpy).not.toHaveBeenCalled();
  });

  it("Media tracks and listeners are cleaned up after submission", async () => {
    const ctl = setupBrowserMediaAndSafariFullscreen();
    act(() => ctl.setWebkitFs(document.documentElement));
    seedAdoptedLiveStreams(ctl);

    let serverState = buildProctoredAttemptDto({ violationCount: 1, warningCount: 1 });
    const postSubmitIntegrityCalls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url.endsWith(`/attempts/${ATTEMPT_ID}`) && method === "GET") {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({ success: true, data: serverState }),
          };
        }
        if (url.endsWith(`/attempts/${ATTEMPT_ID}/integrity-events`)) {
          if (serverState.isLocked) {
            postSubmitIntegrityCalls.push(url);
          }
          const receipt = {
            submissionId: "77777777-7777-4777-8777-777777777777",
            attemptId: ATTEMPT_ID,
            examId: EXAM_ID,
            examTitle: serverState.examTitle,
            courseCode: serverState.courseCode,
            courseTitle: serverState.courseTitle,
            examVersion: 1,
            attemptNumber: 1,
            receiptCode: "PRK-20261128-CLEANUP",
            status: "AUTO_SUBMITTED",
            reason: "VIOLATION_THRESHOLD",
            startedAt: serverState.startedAt,
            submittedAt: new Date().toISOString(),
            answeredCount: 0,
            totalQuestions: 1,
            totalMarks: 5,
            allowUnproctoredDev: false,
          };
          serverState = {
            ...serverState,
            violationCount: 2,
            status: "AUTO_SUBMITTED",
            isLocked: true,
            receipt,
          };
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => ({
              success: true,
              data: {
                event: {
                  id: "evt-final",
                  attemptId: ATTEMPT_ID,
                  examId: EXAM_ID,
                  studentId: "stu-1",
                  clientEventId: "c-final",
                  eventType: "FULLSCREEN_EXIT",
                  severity: "CRITICAL",
                  source: "CLIENT",
                  confidence: "OBSERVED",
                  ruleEnabled: true,
                  countedAsStrike: true,
                  violationNumberAfter: 2,
                  dedupGroupKey: "FULLSCREEN_LOSS",
                  incidentKey: "FULLSCREEN_LOSS:2",
                  deduplicatedIntoId: null,
                  description: "Fullscreen mode exited.",
                  metadata: null,
                  occurredAt: new Date().toISOString(),
                  createdAt: new Date().toISOString(),
                },
                duplicate: false,
                deduplicated: false,
                attemptStatus: "AUTO_SUBMITTED",
                violationCount: 2,
                warningCount: 1,
                strikeThreshold: 2,
                remainingStrikes: 0,
                warningIssued: false,
                autoSubmitted: true,
                paused: false,
                pauseReason: null,
                receipt,
              },
            }),
          };
        }
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) };
      }),
    );

    renderExamRunner();
    await waitFor(() => {
      expect(screen.getByText("Strikes: 1 / 2")).toBeInTheDocument();
    });

    // Second strike triggers auto-submit & track teardown
    act(() => ctl.setWebkitFs(null));
    await waitFor(() => {
      expect(screen.getByText("Examination Finalized")).toBeInTheDocument();
    });

    expect(ctl.camStopSpy).toHaveBeenCalled();
    expect(ctl.screenStopSpy).toHaveBeenCalled();

    // Post-submission shortcuts or fullscreen events must not trigger integrity API requests
    fireEvent.contextMenu(document.body);
    fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
    act(() => ctl.setWebkitFs(document.documentElement));
    act(() => ctl.setWebkitFs(null));
    expect(postSubmitIntegrityCalls).toHaveLength(0);
  });

  it("Distinguishes OS window maximization from required DOM document fullscreen", () => {
    setupBrowserMediaAndSafariFullscreen();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1512 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 982 });
    Object.defineProperty(window, "screen", {
      configurable: true,
      value: { width: 1512, height: 982 },
    });

    expect(isWindowFullscreenWithoutDomApi(window, document)).toBe(true);
  });
});
