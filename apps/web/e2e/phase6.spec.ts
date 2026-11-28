/**
 * Phase 6 End-to-End Grading, Result Publication, Scorecards & Analytics Suite
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.describe("Phase 6 Grading, Results, Scorecards & Analytics", () => {
  test("executes full grading workflow: auto-graded objective + manual subjective revision history + result publication + student scorecard + institutional analytics", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    page.setDefaultTimeout(12_000);
    const shotsDir = process.env.PARIKSHA_ACCEPTANCE_SHOTS_DIR?.trim() || "";
    if (shotsDir) {
      fs.mkdirSync(shotsDir, { recursive: true });
    }

    const tag = String(Date.now()).slice(-5);
    const courseCode = `P6C${tag}`;
    const courseTitle = `Phase 6 Evaluation ${tag}`;
    const examTitle = `Phase 6 Grading Assessment ${tag}`;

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

    // 2. Teacher creates exam with MCQ (3 marks) + Subjective Short (2 marks)
    await page.getByLabel("Institutional Email").fill("teacher@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/teacher$/);

    await nav.getByRole("link", { name: "Examinations" }).click();
    await page.getByRole("button", { name: "New Exam Draft" }).click();
    await page
      .getByLabel("Assigned Course")
      .selectOption({ label: `${courseCode} — ${courseTitle}` });
    await page.getByLabel("Examination Title").fill(examTitle);
    await page.getByLabel("Duration (min)").fill("30");
    await page.getByLabel("Passing Marks").fill("3");
    await page.getByRole("dialog").getByRole("button", { name: "Create Draft" }).click();
    await expect(page).toHaveURL(/\/teacher\/exams\/[0-9a-f-]+$/);
    const examId = page.url().split("/").pop()!;

    // Q1: MCQ
    await page.getByLabel("Question Type").selectOption("MULTIPLE_CHOICE");
    await page.getByLabel("Question Prompt").fill("Which HTTP code represents Forbidden?");
    await page.getByLabel("Marks", { exact: true }).fill("3");
    await page.getByPlaceholder("Option A").fill("403 Forbidden");
    await page.getByPlaceholder("Option B").fill("200 OK");
    await page.getByPlaceholder("Option C").fill("302 Found");
    await page.getByPlaceholder("Option D").fill("201 Created");
    await page.getByLabel("Mark option A correct").check();
    await page.getByRole("button", { name: "Add Question" }).click();
    await expect(page.getByRole("heading", { name: /Questions \(1\)/ })).toBeVisible();

    // Q2: Subjective Short
    await page.getByLabel("Question Type").selectOption("SUBJECTIVE_SHORT");
    await page.getByLabel("Question Prompt").fill("Explain result selection policies.");
    await page.getByLabel("Marks", { exact: true }).fill("2");
    await page.getByRole("button", { name: "Add Question" }).click();
    await expect(page.getByRole("heading", { name: /Questions \(2\)/ })).toBeVisible();

    await page.getByRole("button", { name: "Submit for Approval" }).click();
    await expect(page.getByText("PENDING_APPROVAL", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Sign Out" }).click();

    // 3. Admin approves exam with unproctored dev delivery for clean grading E2E flow
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    const openStart = new Date(Date.now() - 5 * 60_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const openVal = `${openStart.getFullYear()}-${pad(openStart.getMonth() + 1)}-${pad(openStart.getDate())}T${pad(openStart.getHours())}:${pad(openStart.getMinutes())}`;

    await page.goto(`/admin/exams/${examId}`);
    await page.getByLabel("Window Start").fill(openVal);
    await page.getByLabel(/Enable Development-Only Unproctored Delivery/i).check();
    await page.getByRole("button", { name: "Approve Examination" }).click();
    await expect(page.getByText("ACTIVE", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Sign Out" }).click();

    // 4. Student completes exam attempt
    await page.getByLabel("Institutional Email").fill("student@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/student$/);

    await nav.getByRole("link", { name: "Examinations" }).click();
    await page.getByLabel("Search student exams").fill(examTitle);
    const examCard = page.locator("div.rounded-lg").filter({ hasText: examTitle }).first();
    await examCard.getByRole("button", { name: "Start Examination" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Begin Attempt Now" }).click();
    await expect(page).toHaveURL(new RegExp(`/student/exams/${examId}/attempt/[0-9a-f-]+$`));

    await page.getByLabel(/403 Forbidden/).click();
    await expect(page.getByText(/Saved /)).toBeVisible();
    await page.getByRole("button", { name: "Jump to question 2" }).click();
    await page
      .getByLabel("Answer for question 2")
      .fill(
        "Policies select highest, latest, first, or average score without mutating past submissions.",
      );
    await page.waitForTimeout(600);
    await expect(page.getByText(/Saved /)).toBeVisible();

    await page.getByRole("button", { name: "Submit Exam" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Final Submit" }).click();
    await expect(page.getByText("Examination Finalized")).toBeVisible();

    // Verify unpublished result is NOT yet visible on /student/results and API blocks direct scorecard/PDF access
    await page.goto("/student/results");
    await expect(page).toHaveURL(/\/student\/results$/);
    await expect(page.getByText(examTitle)).toHaveCount(0);
    const prePubDetailStatus = await page.evaluate(async (id) => {
      const res = await fetch(`/api/v1/student/results/${id}`, { credentials: "include" });
      return res.status;
    }, examId);
    expect(prePubDetailStatus).toBe(403);
    const prePubPdfStatus = await page.evaluate(async (id) => {
      const res = await fetch(`/api/v1/student/results/${id}/marksheet.pdf`, { credentials: "include" });
      return res.status;
    }, examId);
    expect(prePubPdfStatus).toBe(403);
    await page.getByRole("button", { name: "Sign Out" }).click();

    // 5. Teacher grades subjective question, checks revision history, and publishes results
    await page.getByLabel("Institutional Email").fill("teacher@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/teacher$/);

    await page.goto(`/teacher/exams/${examId}`);
    await page.getByRole("button", { name: "Grading & Results" }).click();
    await expect(page.getByText("Rohan Student")).toBeVisible();
    await page.getByRole("button", { name: /#1 \(3\.0\)/ }).click();

    const marksInputs = page.getByRole("dialog").getByLabel("Awarded Marks");
    await marksInputs.nth(1).fill("1.5");
    await page
      .getByRole("dialog")
      .getByLabel("Instructor Feedback")
      .nth(1)
      .fill("Accurate explanation.");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).nth(1).click();
    await expect(page.getByRole("dialog").getByText(/Grading Revision History/i)).toBeVisible();
    if (shotsDir) {
      await page.screenshot({ path: path.join(shotsDir, "acceptance-grading-workspace.png"), fullPage: true });
    }
    await page.getByRole("dialog").getByRole("button", { name: "Close dialog" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Publish Results" }).click();
    await expect(page.getByText("Published", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Analytics" }).click();
    await expect(page.getByText("Score Distribution")).toBeVisible();
    await page.getByRole("button", { name: "Sign Out" }).click();

    // 6. Student views published result scorecard, downloads PDF marksheet, and checks analytics
    await page.getByLabel("Institutional Email").fill("student@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/student$/);

    await nav.getByRole("link", { name: "Exam Results" }).click();
    await expect(page.getByText(examTitle)).toBeVisible();
    await expect(page.getByText(/4\.5 \/ 5/)).toBeVisible();
    if (shotsDir) {
      await page.screenshot({ path: path.join(shotsDir, "acceptance-student-results.png"), fullPage: true });
    }
    await page.getByRole("button", { name: "View Scorecard" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/student/results/${examId}$`));
    await expect(page.getByText("Download Marksheet (PDF)")).toBeVisible();
    await expect(page.getByText("Accurate explanation.")).toBeVisible();
    if (shotsDir) {
      await page.screenshot({ path: path.join(shotsDir, "acceptance-student-scorecard.png"), fullPage: true });
    }

    // Verify actual PDF marksheet bytes download with %PDF- signature
    const pdfPayload = await page.evaluate(async (id) => {
      const res = await fetch(`/api/v1/student/results/${id}/marksheet.pdf`, { credentials: "include" });
      const buf = new Uint8Array(await res.arrayBuffer());
      const header = String.fromCharCode(...buf.slice(0, 5));
      let binary = "";
      for (let i = 0; i < buf.length; i += 1) binary += String.fromCharCode(buf[i]!);
      return {
        status: res.status,
        contentType: res.headers.get("content-type") ?? "",
        header,
        byteLength: buf.length,
        base64: btoa(binary),
      };
    }, examId);
    expect(pdfPayload.status).toBe(200);
    expect(pdfPayload.contentType).toContain("application/pdf");
    expect(pdfPayload.header).toBe("%PDF-");
    expect(pdfPayload.byteLength).toBeGreaterThan(500);
    if (shotsDir) {
      fs.writeFileSync(path.join(shotsDir, "acceptance-marksheet.pdf"), Buffer.from(pdfPayload.base64, "base64"));
    }

    await page.getByRole("button", { name: "Sign Out" }).click();

    // 7. Admin views institutional analytics
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await nav.getByRole("link", { name: "Institutional Analytics" }).click();
    await expect(page).toHaveURL(/\/admin\/analytics$/);
    await expect(page.getByText("Institutional Analytics")).toBeVisible();
    await expect(page.getByText(examTitle)).toBeVisible();
    if (shotsDir) {
      await page.screenshot({ path: path.join(shotsDir, "acceptance-admin-analytics.png"), fullPage: true });
    }
  });
});
