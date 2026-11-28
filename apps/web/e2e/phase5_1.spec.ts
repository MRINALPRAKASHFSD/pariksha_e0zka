/**
 * Phase 5.1 Cross-Browser Proctoring Verification Suite (Chromium + WebKit / pariksha_test).
 *
 * SCOPE DISCLOSURE:
 * - Real browser DOM event dispatch (`fullscreenchange` and WebKit `webkitfullscreenchange`,
 *   `visibilitychange`, `blur`/`focus`, and MediaStreamTrack `ended` events), React hooks,
 *   recovery overlays, CSRF/cookie auth, and PostgreSQL transactions are exercised end-to-end.
 * - Headless `getUserMedia` / `getDisplayMedia` streams and document fullscreen element state are
 *   shimmed via `page.addInitScript` because headless CI/automation cannot click macOS TCC camera
 *   or screen-recording permission sheets. Physical macOS Safari hardware verification must still
 *   be repeated manually using the steps in the Phase 5.1 report.
 */
import { expect, test, type Page } from "@playwright/test";

async function installCrossBrowserProctoringHarness(page: Page, browserName: string) {
  await page.addInitScript((isWebKit: boolean) => {
    let lastScreenTrack: MediaStreamTrack | null = null;
    let fsEl: Element | null = null;
    let mockVisibility: DocumentVisibilityState = "visible";

    const makeFakeStream = (isScreen: boolean): MediaStream => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = isScreen ? "#1e3a8a" : "#065f46";
        ctx.fillRect(0, 0, 160, 90);
      }

      // Draw periodic frames so WebKit CanvasCaptureMediaStreamTrack stays live
      const keepAlive = window.setInterval(() => {
        if (ctx) {
          ctx.fillRect(0, 0, 2, 2);
        }
      }, 250);

      const stream = canvas.captureStream(15);
      const track = stream.getVideoTracks()[0]!;
      track.addEventListener("ended", () => window.clearInterval(keepAlive), { once: true });

      const origGetSettings = track.getSettings ? track.getSettings.bind(track) : () => ({});
      try {
        Object.defineProperty(track, "getSettings", {
          configurable: true,
          value: () => ({
            ...origGetSettings(),
            ...(isScreen ? { displaySurface: "monitor" } : { width: 160, height: 90 }),
          }),
        });
      } catch {
        // Ignore if WebIDL prototype is sealed
      }

      if (isScreen) {
        lastScreenTrack = track;
      }
      return stream;
    };

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => makeFakeStream(false),
        getDisplayMedia: async () => makeFakeStream(true),
      },
    });

    // Expose fullscreen state via WebKit-prefixed API on WebKit and standard Fullscreen API on Chromium.
    // Note: addInitScript runs before <html> exists in WebKit, so patch Element.prototype / Document.prototype
    // rather than document.documentElement.
    if (isWebKit) {
      for (const target of [Document.prototype, document]) {
        try {
          Object.defineProperty(target, "fullscreenElement", {
            configurable: true,
            get: () => null,
          });
        } catch {
          // Ignore non-configurable WebIDL descriptor if present on instance
        }
        try {
          Object.defineProperty(target, "webkitFullscreenElement", {
            configurable: true,
            get: () => fsEl,
          });
        } catch {
          // Ignore non-configurable WebIDL descriptor if present on instance
        }
        try {
          Object.defineProperty(target, "webkitCurrentFullScreenElement", {
            configurable: true,
            get: () => fsEl,
          });
        } catch {
          // Ignore non-configurable WebIDL descriptor if present on instance
        }
      }

      try {
        Object.defineProperty(Element.prototype, "requestFullscreen", {
          configurable: true,
          writable: true,
          value: undefined,
        });
      } catch {
        // Ignore if sealed
      }
      Object.defineProperty(Element.prototype, "webkitRequestFullscreen", {
        configurable: true,
        writable: true,
        value: function (this: Element) {
          fsEl = document.documentElement ?? this;
          document.dispatchEvent(new Event("webkitfullscreenchange"));
        },
      });

      try {
        Object.defineProperty(Document.prototype, "exitFullscreen", {
          configurable: true,
          writable: true,
          value: undefined,
        });
      } catch {
        // Ignore if sealed
      }
      Object.defineProperty(Document.prototype, "webkitExitFullscreen", {
        configurable: true,
        writable: true,
        value: function () {
          fsEl = null;
          document.dispatchEvent(new Event("webkitfullscreenchange"));
        },
      });
    } else {
      for (const target of [Document.prototype, document]) {
        try {
          Object.defineProperty(target, "fullscreenElement", {
            configurable: true,
            get: () => fsEl,
          });
        } catch {
          // Ignore if non-configurable on instance
        }
      }
      Element.prototype.requestFullscreen = async function (this: Element) {
        fsEl = document.documentElement ?? this;
        document.dispatchEvent(new Event("fullscreenchange"));
      };
      Document.prototype.exitFullscreen = async function () {
        fsEl = null;
        document.dispatchEvent(new Event("fullscreenchange"));
      };
    }

    for (const target of [Document.prototype, document]) {
      try {
        Object.defineProperty(target, "visibilityState", {
          configurable: true,
          get: () => mockVisibility,
        });
      } catch {
        // Ignore if non-configurable on instance
      }
    }

    (window as unknown as Record<string, unknown>).__parikshaCrossBrowserCtl = {
      exitFullscreen() {
        fsEl = null;
        document.dispatchEvent(new Event(isWebKit ? "webkitfullscreenchange" : "fullscreenchange"));
      },
      simulateTabSwitchWithFullscreenLoss() {
        mockVisibility = "hidden";
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("blur"));
        fsEl = null;
        document.dispatchEvent(new Event(isWebKit ? "webkitfullscreenchange" : "fullscreenchange"));
      },
      restoreTabVisibility() {
        mockVisibility = "visible";
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("focus"));
      },
      interruptScreenShare() {
        if (!lastScreenTrack) return;
        lastScreenTrack.stop();
        lastScreenTrack.dispatchEvent(new Event("ended"));
      },
    };
  }, browserName === "webkit");
}

test.describe("Phase 5.1 Cross-Browser Fullscreen, Incident Lifecycle & Two-Strike Verification", () => {
  test("verifies preflight exit (0 strikes), Strike 1 fullscreen exit + pause + warning, resume preservation, Strike 2 fullscreen auto-submit, tab-switch burst dedup, media interruption, and admin timeline", async ({
    page,
    browserName,
  }) => {
    test.setTimeout(90_000);
    page.setDefaultTimeout(12_000);
    await installCrossBrowserProctoringHarness(page, browserName);

    const tag = `${browserName.slice(0, 3).toUpperCase()}${String(Date.now()).slice(-4)}`;
    const courseCode = `FS${tag}`;
    const courseTitle = `Fullscreen Verification ${tag}`;
    const fsExamTitle = `Safari Fullscreen Two-Strike ${tag}`;
    const tabMediaExamTitle = `Tab & Media Incident ${tag}`;

    // 1. Admin creates course & enrolls student
    await page.goto("/login");
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    await nav.getByRole("link", { name: "Courses & Enrollments" }).click();
    await page.getByRole("button", { name: "Create Course" }).click();
    await page.getByLabel("Course Code").fill(courseCode);
    await page.getByLabel("Course Title").fill(courseTitle);
    await page
      .getByLabel("Assigned Teacher")
      .selectOption({ label: "Dr. Rao Teacher (teacher@pariksha.test)" });
    await page.getByRole("dialog").getByRole("button", { name: "Create Course" }).click();

    await page.getByRole("link", { name: `${courseCode} — ${courseTitle}` }).click();
    await page.getByRole("button", { name: "Enroll Student" }).click();
    await page
      .getByLabel("Student", { exact: true })
      .selectOption({ label: "Rohan Student (student@pariksha.test)" });
    await page.getByRole("dialog").getByRole("button", { name: "Enroll Student" }).click();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 2. Teacher authors two proctored exams
    await page.getByLabel("Institutional Email").fill("teacher@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/teacher$/);

    const authorExam = async (title: string): Promise<string> => {
      await nav.getByRole("link", { name: "Examinations" }).click();
      await page.getByRole("button", { name: "New Exam Draft" }).click();
      await page
        .getByLabel("Assigned Course")
        .selectOption({ label: `${courseCode} — ${courseTitle}` });
      await page.getByLabel("Examination Title").fill(title);
      await page.getByLabel("Duration (min)").fill("45");
      await page.getByLabel("Passing Marks").fill("1");
      await page.getByRole("dialog").getByRole("button", { name: "Create Draft" }).click();
      await expect(page).toHaveURL(/\/teacher\/exams\/[0-9a-f-]+$/);
      const id = page.url().split("/").pop()!;

      await page.getByLabel("Question Type").selectOption("MULTIPLE_CHOICE");
      await page.getByLabel("Question Prompt").fill("Which layer enforces strike counts?");
      await page.getByPlaceholder("Option A").fill("Server PostgreSQL Transaction");
      await page.getByPlaceholder("Option B").fill("Browser LocalStorage");
      await page.getByPlaceholder("Option C").fill("Session Storage");
      await page.getByPlaceholder("Option D").fill("Query String");
      await page.getByLabel("Mark option A correct").check();
      await page.getByRole("button", { name: "Add Question" }).click();
      await expect(page.getByRole("heading", { name: /Questions \(1\)/ })).toBeVisible();

      await page.getByRole("button", { name: "Submit for Approval" }).click();
      await expect(page.getByText("PENDING_APPROVAL", { exact: true }).first()).toBeVisible();
      return id;
    };

    const fsExamId = await authorExam(fsExamTitle);
    const tabMediaExamId = await authorExam(tabMediaExamTitle);
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 3. Admin approves both proctored exams
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    for (const id of [fsExamId, tabMediaExamId]) {
      await page.goto(`/admin/exams/${id}`);
      const openStart = new Date(Date.now() - 5 * 60_000);
      const pad = (n: number) => String(n).padStart(2, "0");
      const val = `${openStart.getFullYear()}-${pad(openStart.getMonth() + 1)}-${pad(openStart.getDate())}T${pad(openStart.getHours())}:${pad(openStart.getMinutes())}`;
      await page.getByLabel("Window Start").fill(val);
      await page.getByRole("button", { name: "Approve Examination" }).click();
      await expect(page.getByText("ACTIVE", { exact: true }).first()).toBeVisible();
    }
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 4. Student Preflight: verify exiting fullscreen during preflight disables Launch and records 0 strikes
    await page.getByLabel("Institutional Email").fill("student@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/student$/);
    await page.goto(`/student/exams/${fsExamId}/preflight`);

    await page.getByRole("button", { name: "Enable Camera" }).click();
    await page.getByRole("button", { name: "Share Screen" }).click();
    await page.getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("checkbox").check();
    const launchBtn = page.getByRole("button", { name: "Launch Proctored Examination" });
    await expect(launchBtn).toBeEnabled();

    await page.evaluate(() => {
      (window as unknown as { __parikshaCrossBrowserCtl: { exitFullscreen: () => void } }).__parikshaCrossBrowserCtl.exitFullscreen();
    });
    await expect(launchBtn).toBeDisabled();

    // Re-enter fullscreen and launch attempt
    await page.getByRole("button", { name: "Enter Fullscreen" }).click();
    await expect(launchBtn).toBeEnabled();
    await launchBtn.click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${fsExamId}/attempt/[0-9a-f-]+$`));

    // Confirm preflight exit recorded 0 strikes and save Answer 1
    await expect(page.getByText("Strikes: 0 / 2")).toBeVisible();
    await page.getByLabel(/Server PostgreSQL Transaction/).click();
    await expect(page.getByText(/Saved /)).toBeVisible();

    // 5. First Fullscreen Exit -> Strike 1 of 2 + Paused Recovery Warning Dialog
    await page.evaluate(() => {
      (window as unknown as { __parikshaCrossBrowserCtl: { exitFullscreen: () => void } }).__parikshaCrossBrowserCtl.exitFullscreen();
    });

    await expect(page.getByText("INTEGRITY WARNING — STRIKE 1 OF 2")).toBeVisible();
    await expect(page.getByText("Observed event: Fullscreen mode exited.")).toBeVisible();
    await expect(
      page.getByText("Your examination has recorded one integrity violation."),
    ).toBeVisible();
    await expect(page.getByText("Strikes: 1 / 2")).toBeVisible();

    // Restore fullscreen & Resume -> Strike remains 1 / 2
    await page.getByRole("dialog").getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Resume Examination" }).click();
    await expect(page.getByText("INTEGRITY WARNING — STRIKE 1 OF 2")).not.toBeVisible();
    await expect(page.getByText("Strikes: 1 / 2")).toBeVisible();

    // 6. Second Independent Fullscreen Exit -> Strike 2 of 2 + Automatic Submission + Immutable Receipt
    await page.evaluate(() => {
      (window as unknown as { __parikshaCrossBrowserCtl: { exitFullscreen: () => void } }).__parikshaCrossBrowserCtl.exitFullscreen();
    });

    await expect(page.getByText("Examination Finalized")).toBeVisible();
    await expect(page.getByText("VIOLATION_THRESHOLD")).toBeVisible();
    await expect(page.getByText("Final Strikes: 2 / 2")).toBeVisible();
    await expect(page.getByText("1 / 1")).toBeVisible();

    // 7. Exam 2: Tab-switch + blur + fullscreen-exit burst counts ONCE (1/2), then screen-share loss auto-submits (2/2)
    await page.goto(`/student/exams/${tabMediaExamId}/preflight`);
    await page.getByRole("button", { name: "Enable Camera" }).click();
    await page.getByRole("button", { name: "Share Screen" }).click();
    await page.getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Launch Proctored Examination" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${tabMediaExamId}/attempt/[0-9a-f-]+$`));
    // Wait for attempt workspace & lockdown listeners to mount before simulating violation burst
    await expect(page.getByText("Strikes: 0 / 2")).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as {
        __parikshaCrossBrowserCtl: { simulateTabSwitchWithFullscreenLoss: () => void };
      }).__parikshaCrossBrowserCtl.simulateTabSwitchWithFullscreenLoss();
    });

    // Combined visibilitychange + blur + fullscreenchange burst counted as Strike 1 of 2 (not 3!)
    await expect(page.getByText("INTEGRITY WARNING — STRIKE 1 OF 2")).toBeVisible();
    await expect(page.getByText("Strikes: 1 / 2")).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as {
        __parikshaCrossBrowserCtl: { restoreTabVisibility: () => void };
      }).__parikshaCrossBrowserCtl.restoreTabVisibility();
    });
    await page.getByRole("dialog").getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Resume Examination" }).click();
    await expect(page.getByText("Strikes: 1 / 2")).toBeVisible();

    // Screen-share interruption after recovery -> Strike 2 / 2 -> Automatic Submission
    await page.evaluate(() => {
      (window as unknown as {
        __parikshaCrossBrowserCtl: { interruptScreenShare: () => void };
      }).__parikshaCrossBrowserCtl.interruptScreenShare();
    });
    await expect(page.getByText("Examination Finalized")).toBeVisible();
    await expect(page.getByText("VIOLATION_THRESHOLD")).toBeVisible();
    await expect(page.getByText("Final Strikes: 2 / 2")).toBeVisible();

    // Verify zero browser storage writes
    const storageCheck = await page.evaluate(() => ({
      local: window.localStorage.length,
      session: window.sessionStorage.length,
    }));
    expect(storageCheck.local).toBe(0);
    expect(storageCheck.session).toBe(0);

    await page.goto("/student/exams");
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 8. Admin verifies persisted FULLSCREEN_EXIT and SCREEN_SHARE_INTERRUPTED in Integrity Timeline
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/proctoring?tab=events");
    await expect(page.locator("table").getByText("FULLSCREEN_EXIT").first()).toBeVisible();
    await expect(page.locator("table").getByText("SCREEN_SHARE_INTERRUPTED").first()).toBeVisible();
  });
});
