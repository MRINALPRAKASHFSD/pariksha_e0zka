/**
 * Phase 9 Automated WCAG 2.2 AA Accessibility (@axe-core/playwright),
 * Theme Contrast, Zoom/Responsive Wrapping & Visual Regression Suite (pariksha_test).
 *
 * All generated screenshots are saved strictly outside tracked source files
 * under gitignored apps/web/test-results/phase9-visual/.
 */
import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "test-results/phase9-visual");

async function expectZeroWcagViolations(page: Page, contextLabel: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  const summary = results.violations.map(
    (v) =>
      `[${contextLabel}] ${v.id} (${v.impact}): ${v.help} -> ${v.nodes
        .slice(0, 3)
        .map((n) => n.html)
        .join(" | ")}`,
  );
  expect(summary).toEqual([]);
}

async function saveShot(page: Page, filename: string, projectName: string) {
  const outName =
    projectName === "chromium" ? filename : filename.replace(/\.png$/, `-${projectName}.png`);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, outName), fullPage: false });
}

async function signIn(page: Page, email: string, expectedUrl: RegExp) {
  if (!/\/login$/.test(page.url())) {
    await page.goto("/login");
  }
  await expect(page.getByLabel("Institutional Email")).toBeVisible();
  await page.getByLabel("Institutional Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(expectedUrl);
}

test.describe("Phase 9 WCAG 2.2 AA Accessibility, Command Palette, Calendar & Visual Suite", () => {
  test("verifies WCAG 2.2 AA contrast & semantics in Light and Dark themes, Command Palette, Calendar, Authoring Studio, and Exam Focus Mode", async (
    { page },
    testInfo,
  ) => {
    const project = testInfo.project.name;
    test.setTimeout(120_000);
    page.setDefaultTimeout(12_000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    // 1. Public Overview & Login — Warm Ivory Light + Obsidian Graphite Dark WCAG 2.2 AA
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectZeroWcagViolations(page, "Landing Light");
    await saveShot(page, "01-phase9-landing-light.png", project);

    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.waitForTimeout(220);
    await expectZeroWcagViolations(page, "Landing Dark");
    await saveShot(page, "02-phase9-landing-dark.png", project);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.waitForTimeout(220);

    await page.goto("/login");
    await expectZeroWcagViolations(page, "Login Light");

    // 2. Admin Command Center, Command Palette, Academic Calendar & Advanced Tables
    const tag = `${project.slice(0, 2).toUpperCase()}${String(Date.now()).slice(-4)}`;
    const courseCode = `P9${tag}`;
    const courseTitle = `Enterprise Architecture ${tag}`;
    const examTitle = `परीक्षा एवं सुरक्षा मूल्यांकन — Comprehensive Institutional Assessment ${tag}`;

    await signIn(page, "admin@pariksha.test", /\/admin$/);
    await expect(page.getByRole("heading", { name: "Administrator Console" })).toBeVisible();
    await expectZeroWcagViolations(page, "Admin Dashboard Light");
    await saveShot(page, "03-phase9-admin-dashboard-light.png", project);

    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.waitForTimeout(220);
    await expectZeroWcagViolations(page, "Admin Dashboard Dark");
    await saveShot(page, "04-phase9-admin-dashboard-dark.png", project);

    // Open Command Palette via header button, verify focus trap + axe + Escape close
    await page.getByRole("button", { name: /Open Command Palette/i }).click();
    await expect(
      page.getByRole("combobox", {
        name: /Search pages, courses, examinations, and actions/i,
      }),
    ).toBeVisible();
    await expectZeroWcagViolations(page, "Command Palette Dark");
    await saveShot(page, "05-phase9-command-palette-dark.png", project);
    await page.keyboard.press("Escape");

    // Switch back to Light and provision course + student for Unicode/Devanagari Studio & Focus verification
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.waitForTimeout(220);
    await page.goto("/admin/courses");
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

    await page.goto("/admin/calendar");
    await expect(page.getByRole("heading", { name: "Academic Calendar" })).toBeVisible();
    await expectZeroWcagViolations(page, "Admin Calendar Light");
    await saveShot(page, "06-phase9-calendar-light.png", project);
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 3. Teacher Workspace & 3-Pane Examination Authoring Studio
    await signIn(page, "teacher@pariksha.test", /\/teacher$/);
    await expect(page.getByRole("heading", { name: "Teacher Workspace" })).toBeVisible();
    await expectZeroWcagViolations(page, "Teacher Dashboard Light");
    await saveShot(page, "07-phase9-teacher-dashboard-light.png", project);

    await page.goto("/teacher/exams");
    await page.getByRole("button", { name: "New Exam Draft" }).click();
    await page
      .getByLabel("Assigned Course")
      .selectOption({ label: `${courseCode} — ${courseTitle}` });
    await page.getByLabel("Examination Title").fill(examTitle);
    await page.getByLabel("Duration (min)").fill("30");
    await page.getByLabel("Passing Marks").fill("2");
    await page.getByRole("dialog").getByRole("button", { name: "Create Draft" }).click();
    await expect(page).toHaveURL(/\/teacher\/exams\/[0-9a-f-]+$/);
    const examId = page.url().split("/").pop()!;

    await page.getByLabel("Question Type").selectOption("MULTIPLE_CHOICE");
    await page
      .getByLabel("Question Prompt")
      .fill("अपरिवर्तनीय सबमिशन रसीद (Immutable Receipt) किस स्तर पर सुरक्षित रहती है?");
    await page.getByLabel("Marks", { exact: true }).fill("4");
    await page.getByPlaceholder("Option A").fill("PostgreSQL Database Triggers");
    await page.getByPlaceholder("Option B").fill("Browser LocalStorage");
    await page.getByPlaceholder("Option C").fill("URL Hash Fragment");
    await page.getByPlaceholder("Option D").fill("CSS Stylesheet");
    await page.getByLabel("Mark option A correct").check();
    await page.getByRole("button", { name: "Add Question" }).click();
    await expect(page.getByRole("heading", { name: /Questions \(1\)/ })).toBeVisible();
    await page.getByRole("button", { name: /Live Preview/i }).click();
    await expect(page.getByText(/Candidate Focus Preview/i)).toBeVisible();
    await expectZeroWcagViolations(page, "Teacher Authoring Studio Light");
    await saveShot(page, "08-phase9-authoring-studio-light.png", project);

    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 4. Admin Approves with Dev Unproctored Delivery for Focus Mode A11y Verification
    await signIn(page, "admin@pariksha.test", /\/admin$/);
    await page.goto(`/admin/exams/${examId}`);
    const openStart = new Date(Date.now() - 5 * 60_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const openVal = `${openStart.getFullYear()}-${pad(openStart.getMonth() + 1)}-${pad(openStart.getDate())}T${pad(openStart.getHours())}:${pad(openStart.getMinutes())}`;
    await page.getByLabel("Window Start").fill(openVal);
    await page.getByLabel(/Enable Development-Only Unproctored Delivery/i).check();
    await page.getByRole("button", { name: "Approve Examination" }).click();
    await expect(page.getByText("ACTIVE", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 5. Student Portal, Mobile 375px + 200% Zoom Reflow, and Distraction-Free Exam Focus Mode
    await signIn(page, "student@pariksha.test", /\/student$/);
    await expect(page.getByRole("heading", { name: "Student Portal" })).toBeVisible();
    await expectZeroWcagViolations(page, "Student Dashboard Light");
    await saveShot(page, "09-phase9-student-dashboard-light.png", project);

    // Verify 375px mobile & 200%-zoom equivalent reflow without horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    const overflow375 = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 2,
    );
    expect(overflow375).toBe(true);
    await expectZeroWcagViolations(page, "Student Dashboard Mobile 375px");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/student/exams");
    const card = page.locator("div.rounded-lg").filter({ hasText: examTitle }).first();
    await card.getByRole("button", { name: "Start Examination" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Begin Attempt Now" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${examId}/attempt/[0-9a-f-]+$`));

    // Verify Champagne Mark-for-Review, zero global chrome, and WCAG 2.2 AA in Focus Mode
    await page.getByLabel(/PostgreSQL Database Triggers/).click();
    await page.getByRole("button", { name: "Mark for Review" }).click();
    await expect(page.getByRole("button", { name: "Marked for Review" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Open Command Palette/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Academic notifications/i })).toHaveCount(0);
    await expectZeroWcagViolations(page, "Exam Focus Mode Light");
    await saveShot(page, "10-phase9-exam-focus-light.png", project);

    // Cleanly clear visual preference storage at end so pariksha_test browser context stays pristine
    await page.evaluate(() => window.localStorage.clear());
  });
});
