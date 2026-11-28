/**
 * Phase 7 Multi-Viewport Visual, Light/Dark Theme & Accessibility Verification Suite (pariksha_test).
 *
 * Uses synthetic test data and HTMLCanvasElement media shims (never production credentials or real webcam frames).
 * Captures gitignored screenshots under apps/web/test-results/phase7-visual/.
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "test-results/phase7-visual");

async function installProctoringMediaMock(page: Page) {
  await page.addInitScript(() => {
    let fullscreenEl: Element | null = null;
    const makeFakeStream = (isScreen: boolean): MediaStream => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = isScreen ? "#1e3a8a" : "#065f46";
        ctx.fillRect(0, 0, 320, 180);
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "14px sans-serif";
        ctx.fillText(isScreen ? "SYNTHETIC SCREEN" : "SYNTHETIC CAMERA", 18, 92);
      }
      const stream = canvas.captureStream(15);
      const track = stream.getVideoTracks()[0]!;
      const origGetSettings = track.getSettings.bind(track);
      track.getSettings = () => ({
        ...origGetSettings(),
        ...(isScreen ? { displaySurface: "monitor" } : { width: 320, height: 180 }),
      });
      return stream;
    };

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => makeFakeStream(false),
        getDisplayMedia: async () => makeFakeStream(true),
      },
    });
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenEl,
    });
    Element.prototype.requestFullscreen = async function () {
      fullscreenEl = document.documentElement;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    document.exitFullscreen = async function () {
      fullscreenEl = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
  });
}

async function assertLayoutAndA11y(page: Page, expectedViewportWidth: number) {
  await page.setViewportSize({ width: expectedViewportWidth, height: expectedViewportWidth <= 768 ? 844 : 900 });
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hasMain: Boolean(document.querySelector("main")),
    h1Count: document.querySelectorAll("h1").length,
  }));
  expect(metrics.hasMain).toBe(true);
  expect(metrics.h1Count).toBeGreaterThanOrEqual(1);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

async function saveShot(page: Page, filename: string) {
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, filename), fullPage: false });
}

async function toggleThemeTo(page: Page, target: "dark" | "light") {
  const btn = page.getByRole("button", {
    name: target === "dark" ? "Switch to dark theme" : "Switch to light theme",
  });
  if ((await btn.count()) > 0) {
    await btn.first().click();
  }
}

async function signInAs(page: Page, email: string, expectedUrl: RegExp) {
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(expectedUrl);
}

async function signOutUser(page: Page) {
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

test.describe("Phase 7 Multi-Viewport Visual, Theme & Accessibility Audit", () => {
  test("verifies landing, portals, proctoring, grading, scorecards across viewports and light/dark modes", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    page.setDefaultTimeout(12_000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await installProctoringMediaMock(page);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 401 (Unauthorized)")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Public Landing + Login (1440 / 1280 / 390 + Light/Dark + Keyboard Tab)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await assertLayoutAndA11y(page, 1440);
    await saveShot(page, "01-landing-light-1440.png");

    await toggleThemeTo(page, "dark");
    await saveShot(page, "02-landing-dark-1440.png");
    await toggleThemeTo(page, "light");

    await assertLayoutAndA11y(page, 1920);
    await assertLayoutAndA11y(page, 768);
    await assertLayoutAndA11y(page, 390);
    await saveShot(page, "03-landing-mobile-390.png");

    // Keyboard navigation verification on Login
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/login");
    await assertLayoutAndA11y(page, 1280);
    await page.keyboard.press("Tab");
    const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
    expect(["A", "BUTTON", "INPUT"]).toContain(activeTag);
    await saveShot(page, "04-login-light-1280.png");
    await toggleThemeTo(page, "dark");
    await saveShot(page, "05-login-dark-1280.png");
    await toggleThemeTo(page, "light");

    // Seed an interactive workflow cleanly for screenshots
    const tag = String(Date.now()).slice(-5);
    const courseCode = `P7V${tag}`;
    const courseTitle = `Visual Verification ${tag}`;
    const examTitle = `Phase 7 Verified Exam ${tag}`;

    // 2. Admin workflow & portals
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAs(page, "admin@pariksha.test", /\/admin$/);
    await assertLayoutAndA11y(page, 1440);
    await saveShot(page, "06-admin-dashboard-1440.png");

    // System Health diagnostics
    await page.goto("/admin/system-health");
    await expect(page.getByRole("heading", { name: /System Health/i })).toBeVisible();
    await assertLayoutAndA11y(page, 1440);
    await saveShot(page, "07-admin-system-health-1440.png");

    // Admin Proctoring
    await page.goto("/admin/proctoring");
    await expect(page.getByRole("heading", { name: /Proctoring/i })).toBeVisible();
    await assertLayoutAndA11y(page, 1440);
    await saveShot(page, "08-admin-proctoring-1440.png");

    // Create course + enroll student
    await page.goto("/admin/courses");
    await page.getByRole("button", { name: "Create Course" }).click();
    await page.getByLabel("Course Code").fill(courseCode);
    await page.getByLabel("Course Title").fill(courseTitle);
    await page.getByLabel("Assigned Teacher").selectOption({ label: "Dr. Rao Teacher (teacher@pariksha.test)" });
    await page.getByRole("dialog").getByRole("button", { name: "Create Course" }).click();
    await page.getByRole("link", { name: `${courseCode} — ${courseTitle}` }).click();
    await page.getByRole("button", { name: "Enroll Student" }).click();
    await page.getByLabel("Student", { exact: true }).selectOption({ label: "Rohan Student (student@pariksha.test)" });
    await page.getByRole("dialog").getByRole("button", { name: "Enroll Student" }).click();

    // Mobile Admin drawer check
    await assertLayoutAndA11y(page, 390);
    await saveShot(page, "09-admin-mobile-390.png");
    await page.setViewportSize({ width: 1440, height: 900 });
    await signOutUser(page);

    // 3. Teacher Dashboard, Question Builder
    await signInAs(page, "teacher@pariksha.test", /\/teacher$/);
    await assertLayoutAndA11y(page, 1440);
    await saveShot(page, "10-teacher-dashboard-1440.png");

    await page.goto("/teacher/exams");
    await page.getByRole("button", { name: "New Exam Draft" }).click();
    await page.getByLabel("Assigned Course").selectOption({ label: `${courseCode} — ${courseTitle}` });
    await page.getByLabel("Examination Title").fill(examTitle);
    await page.getByLabel("Duration (min)").fill("30");
    await page.getByLabel("Passing Marks").fill("2");
    await page.getByRole("dialog").getByRole("button", { name: "Create Draft" }).click();
    await expect(page).toHaveURL(/\/teacher\/exams\/[0-9a-f-]+$/);
    const examId = page.url().split("/").pop()!;

    await page.getByLabel("Question Type").selectOption("MULTIPLE_CHOICE");
    await page.getByLabel("Question Prompt").fill("Which lock guarantees serialized strike enforcement?");
    await page.getByLabel("Marks", { exact: true }).fill("3");
    await page.getByPlaceholder("Option A").fill("PostgreSQL SELECT ... FOR UPDATE");
    await page.getByPlaceholder("Option B").fill("Browser localStorage");
    await page.getByPlaceholder("Option C").fill("Session cookie flag");
    await page.getByPlaceholder("Option D").fill("Query parameter");
    await page.getByLabel("Mark option A correct").check();
    await page.getByRole("button", { name: "Add Question" }).click();
    await expect(page.getByRole("heading", { name: /Questions \(1\)/ })).toBeVisible();

    await page.getByLabel("Question Type").selectOption("SUBJECTIVE_SHORT");
    await page.getByLabel("Question Prompt").fill("Explain why published retakes stay isolated.");
    await page.getByLabel("Marks", { exact: true }).fill("2");
    await page.getByRole("button", { name: "Add Question" }).click();
    await expect(page.getByRole("heading", { name: /Questions \(2\)/ })).toBeVisible();
    await saveShot(page, "11-teacher-question-builder-1440.png");

    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await expect(page.getByText("PENDING_APPROVAL", { exact: true }).first()).toBeVisible();
    await signOutUser(page);

    // 4. Admin Approves proctored exam
    await signInAs(page, "admin@pariksha.test", /\/admin$/);
    await page.goto(`/admin/exams/${examId}`);
    const openStart = new Date(Date.now() - 5 * 60_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const openVal = `${openStart.getFullYear()}-${pad(openStart.getMonth() + 1)}-${pad(openStart.getDate())}T${pad(openStart.getHours())}:${pad(openStart.getMinutes())}`;
    await page.getByLabel("Window Start").fill(openVal);
    await page.getByRole("button", { name: "Approve Examination" }).click();
    await expect(page.getByText("ACTIVE", { exact: true }).first()).toBeVisible();
    await saveShot(page, "12-admin-exam-detail-1440.png");
    await signOutUser(page);

    // 5. Student Dashboard, Exams, 7-step Preflight, Active Workspace, Strike-1 & Auto-Submit Receipt
    await signInAs(page, "student@pariksha.test", /\/student$/);
    await assertLayoutAndA11y(page, 1440);
    await saveShot(page, "13-student-dashboard-1440.png");

    await page.goto("/student/exams");
    await expect(page.getByText(examTitle)).toBeVisible();
    await saveShot(page, "14-student-exams-1440.png");

    await page.goto(`/student/exams/${examId}/preflight`);
    await expect(page.getByRole("heading", { name: /Pre-Examination System/i })).toBeVisible();
    await page.getByRole("button", { name: "Enable Camera" }).click();
    await expect(page.getByLabel("Local camera preview")).toBeVisible();
    await page.getByRole("button", { name: "Share Screen" }).click();
    await page.getByRole("button", { name: "Enter Fullscreen" }).click();
    await page.getByRole("checkbox").check();
    await saveShot(page, "15-student-preflight-1440.png");
    await page.getByRole("button", { name: "Launch Proctored Examination" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${examId}/attempt/[0-9a-f-]+$`));

    await page.getByLabel(/PostgreSQL SELECT/).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Answer for question 2").fill("Published scores remain locked until manual review.");
    await page.waitForTimeout(600);
    await saveShot(page, "16-student-exam-workspace-1440.png");

    // Strike 1
    await page.locator("h1").click({ button: "right" });
    await expect(page.getByText(/Proctoring Integrity Warning \(Strike 1 of 2\)/i)).toBeVisible();
    await saveShot(page, "17-student-strike1-warning-1440.png");
    await page.getByRole("button", { name: /Acknowledge & Continue Examination/i }).click();

    // Strike 2 -> Auto-Submit Receipt
    await page.keyboard.press("Control+c");
    await expect(page.getByText("Examination Finalized")).toBeVisible();
    await saveShot(page, "18-student-autosubmit-receipt-1440.png");
    await page.getByRole("link", { name: "Return to Examinations" }).click();
    await signOutUser(page);

    // 6. Teacher Grading Workspace & Publish
    await signInAs(page, "teacher@pariksha.test", /\/teacher$/);
    await page.goto(`/teacher/exams/${examId}`);
    await page.getByRole("button", { name: "Grading & Results" }).click();
    await expect(page.getByText("Rohan Student")).toBeVisible();
    await saveShot(page, "19-teacher-grading-workspace-1440.png");

    await page.getByRole("button", { name: /#1 \(3\.0\)/ }).click();
    const marksInputs = page.getByRole("dialog").getByLabel("Awarded Marks");
    await marksInputs.nth(1).fill("2");
    await page.getByRole("dialog").getByLabel("Instructor Feedback").nth(1).fill("Clear architecture answer.");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).nth(1).click();
    await page.getByRole("dialog").getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "Publish Results" }).click();
    await expect(page.getByText("Published", { exact: true }).first()).toBeVisible();
    await signOutUser(page);

    // 7. Student Results, Scorecard & Admin Institutional Analytics
    await signInAs(page, "student@pariksha.test", /\/student$/);
    await page.goto("/student/results");
    await expect(page.getByText(examTitle)).toBeVisible();
    await saveShot(page, "20-student-results-1440.png");
    await page.getByRole("button", { name: "View Scorecard" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/student/results/${examId}$`));
    await expect(page.getByText("Download Marksheet (PDF)")).toBeVisible();
    await saveShot(page, "21-student-scorecard-1440.png");
    await signOutUser(page);

    await signInAs(page, "admin@pariksha.test", /\/admin$/);
    await page.goto("/admin/analytics");
    await expect(page.getByText(examTitle)).toBeVisible();
    await saveShot(page, "22-admin-analytics-1440.png");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
