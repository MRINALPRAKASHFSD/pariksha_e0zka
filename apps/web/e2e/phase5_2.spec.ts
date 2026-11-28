/**
 * Phase 5.2 Cross-Browser Attempt Management, Retake Restrictions & Submission History E2E Suite
 * (Runs in both Chromium and WebKit against isolated pariksha_test).
 */
import { expect, test, type Page } from "@playwright/test";

async function installProctoringBrowserHarness(page: Page, browserName: string) {
  await page.addInitScript((isWebKit: boolean) => {
    let fsEl: Element | null = null;

    const makeStream = (isScreen: boolean): MediaStream => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = isScreen ? "#1e3a8a" : "#065f46";
        ctx.fillRect(0, 0, 160, 90);
      }
      const keepAlive = window.setInterval(() => {
        if (ctx) ctx.fillRect(0, 0, 2, 2);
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
        // Ignore sealed WebIDL descriptor
      }
      return stream;
    };

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => makeStream(false),
        getDisplayMedia: async () => makeStream(true),
      },
    });

    if (isWebKit) {
      for (const target of [Document.prototype, document]) {
        try {
          Object.defineProperty(target, "fullscreenElement", {
            configurable: true,
            get: () => null,
          });
        } catch {
          // Ignore
        }
        try {
          Object.defineProperty(target, "webkitFullscreenElement", {
            configurable: true,
            get: () => fsEl,
          });
        } catch {
          // Ignore
        }
      }
      try {
        Object.defineProperty(Element.prototype, "requestFullscreen", {
          configurable: true,
          writable: true,
          value: undefined,
        });
      } catch {
        // Ignore
      }
      Object.defineProperty(Element.prototype, "webkitRequestFullscreen", {
        configurable: true,
        writable: true,
        value: function (this: Element) {
          fsEl = document.documentElement ?? this;
          document.dispatchEvent(new Event("webkitfullscreenchange"));
        },
      });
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
          // Ignore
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

    (window as unknown as Record<string, unknown>).__parikshaPhase52Ctl = {
      exitFullscreen() {
        fsEl = null;
        document.dispatchEvent(new Event(isWebKit ? "webkitfullscreenchange" : "fullscreenchange"));
      },
    };
  }, browserName === "webkit");
}

test.describe("Phase 5.2 Attempt Management, Violation Retake Restrictions, Admin Retake Grants & Practice Exams", () => {
  test("enforces strict violation retake lock, blocks direct API bypass, executes audited admin single-use retake workflow, preserves all historical receipts, and supports multi-attempt practice exams", async ({
    page,
    browserName,
  }) => {
    test.setTimeout(120_000);
    page.setDefaultTimeout(12_000);
    await installProctoringBrowserHarness(page, browserName);

    const tag = `${browserName.slice(0, 3).toUpperCase()}${String(Date.now()).slice(-4)}`;
    const courseCode = `RT${tag}`;
    const courseTitle = `Retake Governance ${tag}`;
    const strictExamTitle = `Strict Single-Attempt Final ${tag}`;
    const practiceExamTitle = `Practice Multi-Attempt Quiz ${tag}`;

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

    // 2. Teacher authors strict single-attempt exam AND 3-attempt practice exam
    await page.getByLabel("Institutional Email").fill("teacher@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/teacher$/);

    const createDraftAndSubmit = async (title: string, maxAttempts: string): Promise<string> => {
      await nav.getByRole("link", { name: "Examinations" }).click();
      await page.getByRole("button", { name: "New Exam Draft" }).click();
      await page
        .getByLabel("Assigned Course")
        .selectOption({ label: `${courseCode} — ${courseTitle}` });
      await page.getByLabel("Examination Title").fill(title);
      await page.getByLabel("Duration (min)").fill("45");
      await page.getByLabel("Passing Marks").fill("1");
      const maxAttInput = page.getByRole("dialog").getByLabel(/Max Attempts/i);
      if (await maxAttInput.count()) {
        await maxAttInput.fill(maxAttempts);
      }
      await page.getByRole("dialog").getByRole("button", { name: "Create Draft" }).click();
      await expect(page).toHaveURL(/\/teacher\/exams\/[0-9a-f-]+$/);
      const id = page.url().split("/").pop()!;

      if (maxAttempts !== "1") {
        await page.getByRole("button", { name: "Exam Settings" }).click();
        await page.getByLabel("Max Attempts").fill(maxAttempts);
        await page.getByLabel(/Practice \/ Multi-Attempt Examination Proposal/i).check();
        await page.getByRole("button", { name: "Save Settings" }).click();
        await page.getByRole("button", { name: /Question Builder/i }).click();
      }

      await page.getByLabel("Question Type").selectOption("MULTIPLE_CHOICE");
      await page.getByLabel("Question Prompt").fill("Which service enforces retake restrictions?");
      await page.getByPlaceholder("Option A").fill("PostgreSQL Server Eligibility Engine");
      await page.getByPlaceholder("Option B").fill("Client Session Storage");
      await page.getByPlaceholder("Option C").fill("URL Hash Parameter");
      await page.getByPlaceholder("Option D").fill("Browser History");
      await page.getByLabel("Mark option A correct").check();
      await page.getByRole("button", { name: "Add Question" }).click();
      await expect(page.getByRole("heading", { name: /Questions \(1\)/ })).toBeVisible();

      await page.getByRole("button", { name: "Submit for Approval" }).click();
      await expect(page.getByText("PENDING_APPROVAL", { exact: true }).first()).toBeVisible();
      return id;
    };

    const strictExamId = await createDraftAndSubmit(strictExamTitle, "1");
    const practiceExamId = await createDraftAndSubmit(practiceExamTitle, "3");
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 3. Admin approves strict single-attempt proctored exam AND unproctored multi-attempt practice exam
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    const openStart = new Date(Date.now() - 5 * 60_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const openVal = `${openStart.getFullYear()}-${pad(openStart.getMonth() + 1)}-${pad(openStart.getDate())}T${pad(openStart.getHours())}:${pad(openStart.getMinutes())}`;

    await page.goto(`/admin/exams/${strictExamId}`);
    await page.getByRole("button", { name: "Strict Single-Attempt Preset" }).click();
    await page.getByLabel("Window Start").fill(openVal);
    await page.getByRole("button", { name: "Approve Examination" }).click();
    await expect(page.getByText("ACTIVE", { exact: true }).first()).toBeVisible();

    await page.goto(`/admin/exams/${practiceExamId}`);
    await page.getByRole("button", { name: "Practice Multi-Attempt Preset" }).click();
    await page.getByLabel(/Enable Development-Only Unproctored Delivery/i).check();
    await page.getByLabel("Window Start").fill(openVal);
    await page.getByRole("button", { name: "Approve Examination" }).click();
    await expect(page.getByText("ACTIVE", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 4. Student starts strict single-attempt proctored exam -> Strike 1 pause -> Recover -> Strike 2 auto-submit
    await page.getByLabel("Institutional Email").fill("student@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/student$/);
    await nav.getByRole("link", { name: "Examinations" }).click();

    const strictCard = page.locator("div.rounded-lg", { hasText: strictExamTitle }).first();
    await expect(strictCard.getByText("Preflight Required")).toBeVisible();
    await expect(strictCard.getByText("Attempts Used: 0 / 1")).toBeVisible();
    await strictCard.getByRole("button", { name: "Verify & Start" }).click();

    await page.getByRole("button", { name: "Enable Camera" }).click();
    await page.getByRole("button", { name: "Share Screen" }).click();
    await page.getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Launch Proctored Examination" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${strictExamId}/attempt/[0-9a-f-]+$`));

    await page.getByLabel(/PostgreSQL Server Eligibility Engine/).click();
    await expect(page.getByText(/Saved /)).toBeVisible();

    // Strike 1 -> Warning & Pause
    await page.evaluate(() => {
      (window as unknown as { __parikshaPhase52Ctl: { exitFullscreen: () => void } }).__parikshaPhase52Ctl.exitFullscreen();
    });
    await expect(page.getByText("INTEGRITY WARNING — STRIKE 1 OF 2")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Resume Examination" }).click();
    await expect(page.getByText("Strikes: 1 / 2")).toBeVisible();

    // Strike 2 -> Automatic Submission
    await page.evaluate(() => {
      (window as unknown as { __parikshaPhase52Ctl: { exitFullscreen: () => void } }).__parikshaPhase52Ctl.exitFullscreen();
    });
    await expect(page.getByText("Examination Finalized")).toBeVisible();
    await expect(page.getByText("VIOLATION_THRESHOLD")).toBeVisible();
    const attempt1Receipt = (await page.locator("p.font-mono").first().innerText()).trim();
    expect(attempt1Receipt).toMatch(/^PRK-/);

    // 5. Return to Examinations -> Card shows Automatically Submitted, Retake Restricted, receipt accessible, start blocked
    await page.getByRole("link", { name: "Return to Examinations" }).click();
    await expect(page).toHaveURL(/\/student\/exams$/);

    await expect(strictCard.getByText("Automatically Submitted").first()).toBeVisible();
    await expect(strictCard.getByText("Retake Restricted")).toBeVisible();
    await expect(strictCard.getByText(attempt1Receipt)).toBeVisible();
    await expect(strictCard.getByRole("button", { name: "Start Disabled" })).toBeDisabled();
    await expect(strictCard.getByRole("button", { name: "View Submission Receipt" })).toBeEnabled();

    // Direct API bypass attempt must be rejected with 409 RETAKE_RESTRICTED_VIOLATION
    const bypassStatus = await page.evaluate(async (id) => {
      const csrfRes = await fetch("/api/v1/auth/csrf", { credentials: "include" });
      const csrf = (await csrfRes.json()).data.csrfToken;
      const startRes = await fetch(`/api/v1/student/exams/${id}/start`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ confirmRetake: true }),
      });
      const json = await startRes.json();
      return { status: startRes.status, code: json?.error?.code };
    }, strictExamId);
    expect(bypassStatus.status).toBe(409);

    // 6. Verify legitimate multi-attempt practice exam works with explicit Retake Confirmation Dialog
    const practiceCard = page.locator("div.rounded-lg", { hasText: practiceExamTitle }).first();
    await practiceCard.getByRole("button", { name: "Start Examination" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Begin Attempt Now" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${practiceExamId}/attempt/[0-9a-f-]+$`));
    await page.getByRole("button", { name: "Submit Exam" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Final Submit" }).click();
    await expect(page.getByText("Examination Finalized")).toBeVisible();
    await page.getByRole("link", { name: "Return to Examinations" }).click();

    await expect(practiceCard.getByText("Previously Attempted")).toBeVisible();
    await expect(practiceCard.getByText("Retake Available")).toBeVisible();
    await expect(practiceCard.getByText("Attempts Used: 1 / 3")).toBeVisible();
    await practiceCard.getByRole("button", { name: "Retake Examination" }).click();
    await expect(page.getByText("You have already attempted this examination.")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Continue to Authorized Retake" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${practiceExamId}/attempt/[0-9a-f-]+$`));
    await expect(page.getByText(/Attempt #2/i).first()).toBeVisible();
    await page.getByRole("button", { name: "Submit Exam" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Final Submit" }).click();
    await expect(page.getByText("Examination Finalized")).toBeVisible();
    await page.getByRole("link", { name: "Return to Examinations" }).click();

    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 7. Administrator inspects student's Attempt #1 & integrity logs and authorizes 1 additional attempt
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto(`/admin/exams/${strictExamId}`);
    await page.getByRole("button", { name: /Retake Authorizations/i }).click();
    await page.getByRole("button", { name: "Authorize Student Retake" }).click();

    await expect(page.getByRole("dialog").getByText(attempt1Receipt)).toBeVisible();
    await page
      .getByLabel("Mandatory Authorization Reason")
      .fill("Approved one-time retake after verifying hardware fullscreen interruption.");
    await page.getByRole("button", { name: "Confirm Retake Authorization" }).click();
    await expect(page.locator("table").getByText("ACTIVE").first()).toBeVisible();

    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 8. Student sees Retake Authorized, confirms in dialog, passes mandatory preflight again, and completes Attempt #2
    await page.getByLabel("Institutional Email").fill("student@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/student$/);
    await nav.getByRole("link", { name: "Examinations" }).click();

    await expect(strictCard.getByText("Retake Authorized")).toBeVisible();
    await strictCard.getByRole("button", { name: "Retake Examination" }).click();
    await expect(page.getByText("You have already attempted this examination.")).toBeVisible();
    await expect(page.getByRole("dialog").getByText(attempt1Receipt)).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Continue to Authorized Retake" }).click();

    // Mandatory preflight required again for Attempt #2!
    await expect(page).toHaveURL(new RegExp(`/student/exams/${strictExamId}/preflight`));
    await expect(page.getByText(/Authorized Repeat Attempt — Starting Attempt #2/i)).toBeVisible();

    await page.getByRole("button", { name: "Enable Camera" }).click();
    await page.getByRole("button", { name: "Share Screen" }).click();
    await page.getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Launch Proctored Examination" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${strictExamId}/attempt/[0-9a-f-]+$`));

    await page.getByLabel(/PostgreSQL Server Eligibility Engine/).click();
    await expect(page.getByText(/Saved /)).toBeVisible();
    await page.getByRole("button", { name: "Submit Exam" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Final Submit" }).click();
    await expect(page.getByText("Examination Finalized")).toBeVisible();

    const attempt2Receipt = (await page.locator("p.font-mono").first().innerText()).trim();
    expect(attempt2Receipt).toMatch(/^PRK-/);
    expect(attempt2Receipt).not.toBe(attempt1Receipt);

    // 9. Verify Attempt History preserves BOTH Attempt #1 and Attempt #2 receipts, and blocks Attempt #3
    await page.getByRole("link", { name: /View All Attempts & Receipts/i }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${strictExamId}/history$`));
    await expect(page.locator("table").getByText("Attempt #1")).toBeVisible();
    await expect(page.locator("table").getByText("Attempt #2")).toBeVisible();
    await expect(page.locator("table").getByText(attempt1Receipt)).toBeVisible();
    await expect(page.locator("table").getByText(attempt2Receipt)).toBeVisible();
    await expect(page.locator("table").getByText("Admin Authorized")).toBeVisible();

    const thirdAttemptCheck = await page.evaluate(async (id) => {
      const csrfRes = await fetch("/api/v1/auth/csrf", { credentials: "include" });
      const csrf = (await csrfRes.json()).data.csrfToken;
      const res = await fetch(`/api/v1/student/exams/${id}/preflight`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          cameraStatus: "GRANTED",
          screenShareStatus: "GRANTED",
          displaySurface: "monitor",
          fullscreenStatus: "GRANTED",
          connectivityOk: true,
          consentAccepted: true,
        }),
      });
      return res.status;
    }, strictExamId);
    expect(thirdAttemptCheck).toBe(409);

    const storageCounts = await page.evaluate(() => ({
      local: window.localStorage.length,
      session: window.sessionStorage.length,
    }));
    expect(storageCounts.local).toBe(0);
    expect(storageCounts.session).toBe(0);
  });
});
