import axe from "axe-core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PROCTORING_POLICY } from "@pariksha/shared";
import App from "../src/App";
import { UI_PREFERENCES_STORAGE_KEY } from "../src/components/ThemeProvider";

vi.mock("socket.io-client", () => ({
  io: () => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

async function expectZeroAxeStructuralViolations(container: HTMLElement) {
  // jsdom does not implement 2D pixel layout/canvas contrast; real pixel color-contrast is verified in Playwright via @axe-core/playwright
  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
    },
  });
  expect(
    results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`),
  ).toEqual([]);
}

describe("Phase 9 Premium Experience, Command Palette, Calendar, Appearance & Accessibility", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.documentElement.className = "";
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.motion;
  });

  afterEach(() => {
    window.history.pushState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("opens RBAC-scoped Command Palette via Ctrl+K, navigates with keyboard, and passes axe-core checks", async () => {
    window.history.pushState({}, "", "/student");

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input).replace(/^https?:\/\/[^/]+/, "");
      const pathOnly = url.split("?")[0]!;

      if (pathOnly === "/api/v1/auth/me") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: {
                id: "stu-a11y-1",
                email: "student@pariksha.test",
                fullName: "Rohan देवनागरी Student With An Exceptionally Long Institutional Name",
                role: "STUDENT",
                status: "ACTIVE",
                mustChangePassword: false,
                lastLoginAt: new Date().toISOString(),
                createdAt: new Date().toISOString(),
              },
              csrfToken: "csrf-mem-1",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (pathOnly === "/api/v1/student/dashboard") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              profile: {
                id: "stu-a11y-1",
                fullName: "Rohan देवनागरी Student With An Exceptionally Long Institutional Name",
                email: "student@pariksha.test",
              },
              counts: {
                activeEnrollments: 1,
                pendingAssignments: 1,
                submittedAssignments: 0,
                publishedGrades: 0,
                publishedExamResults: 1,
              },
              upcomingDeadlines: [
                {
                  id: "asn-1",
                  courseCode: "CS405",
                  title: "Consensus Safety Proof — सहमति प्रोटोकॉल विश्लेषण",
                  dueAt: new Date(Date.now() + 86400_000).toISOString(),
                  submitted: false,
                },
              ],
              recentActivity: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (pathOnly === "/api/v1/student/courses") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: "crs-1",
                  code: "CS405",
                  title: "Distributed Systems & Fault Tolerance",
                  description: null,
                  department: "CSE",
                  semester: "Fall 2026",
                  capacity: 60,
                  isActive: true,
                  activeEnrollmentCount: 25,
                  teacher: {
                    id: "tch-1",
                    fullName: "Dr. Rao",
                    email: "teacher@pariksha.test",
                  },
                },
              ],
              total: 1,
              page: 1,
              pageSize: 5,
              totalPages: 1,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (pathOnly === "/api/v1/student/exams") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [],
              total: 0,
              page: 1,
              pageSize: 5,
              totalPages: 1,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (pathOnly === "/api/v1/student/assignments") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [],
              total: 0,
              page: 1,
              pageSize: 5,
              totalPages: 1,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (pathOnly === "/api/v1/student/results") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              analytics: {
                publishedExamsCount: 0,
                passedCount: 0,
                passRate: 0,
                averagePercentage: 0,
                highestPercentage: 0,
                lowestPercentage: 0,
                byCourse: [],
                trend: [],
              },
              results: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify({ success: false, error: { code: "NOT_FOUND", message: "Not found" } }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      );
    });

    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Student Portal" })).toBeInTheDocument();
    });

    // Zero passive storage writes on mount
    expect(window.localStorage.length).toBe(0);

    // Structural accessibility check on Student Dashboard with Devanagari + long name
    await expectZeroAxeStructuralViolations(container);

    // Notification Center badge shows 1 genuine upcoming deadline
    const notifBtn = screen.getByRole("button", { name: /Academic notifications/i });
    fireEvent.click(notifBtn);
    await waitFor(() => {
      expect(screen.getByText(/Upcoming due date: Consensus Safety Proof/i)).toBeInTheDocument();
    });
    expect(window.localStorage.length).toBe(0);
    fireEvent.keyDown(document, { key: "Escape" });

    // Open Command Palette via Ctrl+K
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const searchInput = await screen.findByRole("combobox", {
      name: /Search pages, courses, examinations, and actions/i,
    });
    expect(searchInput).toBeInTheDocument();

    // Never fetches /admin/* or /teacher/* endpoints for a STUDENT user
    const calledUrls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calledUrls.some((u) => u.includes("/admin/"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/teacher/"))).toBe(false);

    // Keyboard navigation works and Escape closes
    fireEvent.keyDown(searchInput, { key: "ArrowDown" });
    fireEvent.keyDown(searchInput, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("combobox", {
          name: /Search pages, courses, examinations, and actions/i,
        }),
      ).not.toBeInTheDocument();
    });
  });

  it("renders Consolidated Academic Calendar across Month, Week, and Agenda views without fabricated events", async () => {
    window.history.pushState({}, "", "/teacher/calendar");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const pathOnly = String(input).replace(/^https?:\/\/[^/]+/, "").split("?")[0]!;
        if (pathOnly === "/api/v1/auth/me") {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                user: {
                  id: "tch-cal-1",
                  email: "teacher@pariksha.test",
                  fullName: "Dr. Rao",
                  role: "TEACHER",
                  status: "ACTIVE",
                  mustChangePassword: false,
                  lastLoginAt: null,
                  createdAt: new Date().toISOString(),
                },
                csrfToken: "csrf-tch",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (pathOnly === "/api/v1/teacher/exams") {
          const nowIso = new Date().toISOString();
          const endIso = new Date(Date.now() + 3600_000).toISOString();
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  {
                    id: "ex-cal-1",
                    courseId: "crs-1",
                    courseCode: "CS401",
                    courseTitle: "Distributed Systems",
                    teacherName: "Dr. Rao",
                    title: "CS401 Comprehensive Midterm Examination",
                    status: "ACTIVE",
                    version: 1,
                    durationMinutes: 60,
                    totalMarks: 50,
                    passingMarks: 20,
                    maxAttempts: 1,
                    questionCount: 10,
                    attemptCount: 2,
                    activeAttemptCount: 0,
                    submissionCount: 2,
                    isEnabled: true,
                    allowUnproctoredDev: false,
                    windowStart: nowIso,
                    windowEnd: endIso,
                    rejectionReason: null,
                  },
                ],
                total: 1,
                page: 1,
                pageSize: 100,
                totalPages: 1,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (pathOnly === "/api/v1/teacher/assignments") {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                items: [
                  {
                    id: "asn-cal-1",
                    courseId: "crs-1",
                    courseCode: "CS401",
                    courseTitle: "Distributed Systems",
                    title: "Raft Log Replication Implementation",
                    description: null,
                    instructions: null,
                    maxMarks: 100,
                    dueAt: new Date(Date.now() + 7200_000).toISOString(),
                    allowLateSubmissions: false,
                    allowResubmission: false,
                    status: "PUBLISHED",
                    isPublished: true,
                    attachments: [],
                    createdAt: new Date().toISOString(),
                  },
                ],
                total: 1,
                page: 1,
                pageSize: 100,
                totalPages: 1,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ success: false, error: { code: "NOT_FOUND", message: "Not found" } }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    const { container } = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Academic Calendar" })).toBeInTheDocument();
      expect(
        screen.getAllByText(/CS401 Comprehensive Midterm Examination/i).length,
      ).toBeGreaterThanOrEqual(1);
    });

    // Switch to Weekly and Upcoming List views
    fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
    expect(
      screen.getAllByText(/Raft Log Replication Implementation/i).length,
    ).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: "Upcoming List" }));
    fireEvent.click(screen.getByRole("button", { name: /Examinations \(1\)/i }));
    expect(screen.queryByText(/Raft Log Replication Implementation/i)).not.toBeInTheDocument();

    await expectZeroAxeStructuralViolations(container);
  });

  it("persists only non-sensitive appearance preferences when explicitly changed and disables all global overlays during active examinations", async () => {
    // 1. Verify explicit Appearance Menu update outside exam
    window.history.pushState({}, "", "/");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: false,
            error: { code: "UNAUTHENTICATED", message: "Unauthenticated" },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const view = render(<App />);
    expect(window.localStorage.getItem(UI_PREFERENCES_STORAGE_KEY)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Switch to dark theme/i }));
    const savedRaw = window.localStorage.getItem(UI_PREFERENCES_STORAGE_KEY);
    expect(savedRaw).not.toBeNull();
    const parsed = JSON.parse(savedRaw!);
    expect(Object.keys(parsed).sort()).toEqual([
      "density",
      "dismissedGuides",
      "reducedMotion",
      "sidebarCollapsed",
      "themeMode",
    ]);
    expect(parsed.themeMode).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    view.unmount();

    // 2. Active examination attempt disables Command Palette, Notification Center, Appearance Menu, and storage writes
    window.localStorage.clear();
    const examId = "22222222-2222-4222-8222-222222222222";
    const attemptId = "11111111-1111-4111-8111-111111111111";
    window.history.pushState({}, "", `/student/exams/${examId}/attempt/${attemptId}`);

    const now = Date.now();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const pathOnly = String(input).replace(/^https?:\/\/[^/]+/, "").split("?")[0]!;
        if (pathOnly === "/api/v1/auth/me") {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                user: {
                  id: "stu-exam-1",
                  email: "student@pariksha.test",
                  fullName: "Rohan Mehta",
                  role: "STUDENT",
                  status: "ACTIVE",
                  mustChangePassword: false,
                  lastLoginAt: null,
                  createdAt: new Date(now).toISOString(),
                },
                csrfToken: "csrf-exam",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (pathOnly === `/api/v1/student/exams/${examId}/attempts/${attemptId}`) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                id: attemptId,
                examId,
                examTitle:
                  "अति दीर्घ शीर्षक परीक्षा — Advanced Distributed Consensus, Byzantine Quorum Verification & Cryptographic Ledger Integrity Assessment 2026",
                courseCode: "CS405",
                courseTitle: "Distributed Security",
                examVersion: 1,
                instructions: null,
                status: "IN_PROGRESS",
                finalizationReason: null,
                attemptNumber: 1,
                startedAt: new Date(now).toISOString(),
                expiresAt: new Date(now + 1800_000).toISOString(),
                serverNow: new Date(now).toISOString(),
                submittedAt: null,
                durationMinutes: 30,
                remainingSeconds: 1800,
                totalMarks: 10,
                passingMarks: 4,
                shuffleQuestions: false,
                shuffleOptions: false,
                revision: 1,
                isLocked: false,
                allowUnproctoredDev: true,
                violationCount: 0,
                warningCount: 0,
                strikeThreshold: 2,
                policyVersion: 1,
                pauseReason: null,
                cameraActive: false,
                screenShareActive: false,
                fullscreenActive: false,
                lastHeartbeatAt: null,
                recentIntegrityEvents: [],
                policy: {
                  ...DEFAULT_PROCTORING_POLICY,
                  requireWebcam: false,
                  requireScreenShare: false,
                  requireFullscreen: false,
                },
                preflight: {
                  mode: "UNPROCTORED_DEV",
                  proctoringEngineImplemented: true,
                  canStartAttempt: true,
                  requiresPreflightHandshake: false,
                  blockingCode: null,
                  blockingMessage: null,
                  bannerLabel: "Development-only unproctored mode",
                  requirements: {
                    requireWebcam: false,
                    requireScreenShare: false,
                    requireFullscreen: false,
                    allowedScreenSurface: "ANY",
                    violationThreshold: 2,
                    heartbeatIntervalSeconds: 30,
                    heartbeatTimeoutSeconds: 120,
                    heartbeatGraceSeconds: 60,
                    mediaGraceSeconds: 30,
                    pauseOnMediaLoss: false,
                  },
                },
                questions: [
                  {
                    id: "q-unicode-1",
                    type: "SUBJECTIVE_SHORT",
                    prompt:
                      "सॉफ़्टवेयर अभियांत्रिकी में अपरिवर्तनीय डेटाबेस ट्रिगर (Immutable PostgreSQL Triggers) का महत्व स्पष्ट कीजिए।",
                    marks: 10,
                    negativeMarks: 0,
                    orderIndex: 1,
                    isRequired: true,
                    options: [],
                  },
                ],
                answers: [],
                receipt: null,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    const examView = render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/सॉफ़्टवेयर अभियांत्रिकी में अपरिवर्तनीय/)).toBeInTheDocument();
    });

    // Global navigation, command palette button, notification bell, and appearance controls are absent
    expect(screen.queryByRole("navigation", { name: "Primary navigation" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Open command palette/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Academic notifications/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Appearance preferences/i })).toBeNull();

    // Pressing Ctrl+K during an active examination does NOT open the Command Palette
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(
      screen.queryByRole("combobox", {
        name: /Search pages, courses, examinations, and actions/i,
      }),
    ).toBeNull();

    expect(window.localStorage.length).toBe(0);
    await expectZeroAxeStructuralViolations(examView.container);
  });
});
