import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  StudentPublishedResultDetailDto,
  StudentResultsDashboardDto,
} from "@pariksha/shared";
import { ToastProvider } from "../src/components/ToastProvider";
import { StudentResultsPage } from "../src/pages/student/StudentResultsPage";
import { StudentResultDetailPage } from "../src/pages/student/StudentResultDetailPage";

const EXAM_ID = "77777777-7777-4777-8777-777777777777";

const MOCK_DASHBOARD: StudentResultsDashboardDto = {
  analytics: {
    publishedExamsCount: 1,
    passedCount: 1,
    passRate: 100,
    averagePercentage: 85,
    highestPercentage: 85,
    lowestPercentage: 85,
    byCourse: [
      {
        courseCode: "CS401",
        courseTitle: "Distributed Systems",
        examsCount: 1,
        averagePercentage: 85,
        passedCount: 1,
      },
    ],
    trend: [
      {
        examTitle: "CS401 Midterm",
        courseCode: "CS401",
        percentage: 85,
        passed: true,
        publishedAt: "2026-11-28T05:00:00.000Z",
      },
    ],
  },
  results: [
    {
      resultId: "res-1",
      examId: EXAM_ID,
      attemptId: "att-1",
      attemptNumber: 1,
      examTitle: "CS401 Midterm",
      courseId: "course-1",
      courseCode: "CS401",
      courseTitle: "Distributed Systems",
      obtainedMarks: 17,
      totalMarks: 20,
      percentage: 85,
      passed: true,
      passingMarks: 10,
      selectionPolicy: "HIGHEST_SCORE",
      autoGradedMarks: 12,
      manualGradedMarks: 5,
      publishedAt: "2026-11-28T05:00:00.000Z",
      receiptCode: "PRK-20261128-TEST0001",
      remarks: "Well done.",
      allowReview: true,
    },
  ],
};

const MOCK_SCORECARD: StudentPublishedResultDetailDto = {
  result: MOCK_DASHBOARD.results[0]!,
  gradingPolicy: {
    resultSelectionPolicy: "HIGHEST_SCORE",
    partialCreditEnabled: true,
    negativeMarkingEnabled: true,
    allowReview: true,
  },
  attemptHistory: [
    {
      attemptId: "att-1",
      attemptNumber: 1,
      status: "SUBMITTED",
      submissionReason: "MANUAL",
      submittedAt: "2026-11-28T04:45:00.000Z",
      receiptCode: "PRK-20261128-TEST0001",
      obtainedMarks: 17,
      percentage: 85,
      isOfficialAttempt: true,
    },
  ],
  questions: [
    {
      questionId: "q-1",
      orderIndex: 1,
      type: "MULTIPLE_CHOICE",
      prompt: "Which consensus algorithm uses Raft terms?",
      maxMarks: 2,
      negativeMarks: 0,
      awardedMarks: 2,
      isAutoGraded: true,
      feedback: null,
      explanation: "Raft uses monotonically increasing term numbers.",
      selectedOptionIds: ["opt-1"],
      textAnswer: null,
      options: [
        { id: "opt-1", label: "A", text: "Raft", isCorrect: true },
        { id: "opt-2", label: "B", text: "Bubble Sort", isCorrect: false },
      ],
    },
  ],
};

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

describe("Phase 6 Student Results & Scorecard UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders published results and performance analytics without writing to browser storage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: MOCK_DASHBOARD }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(
      <MemoryRouter initialEntries={["/student/results"]}>
        <ToastProvider>
          <Routes>
            <Route path="/student/results" element={<StudentResultsPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("CS401 Midterm")).toBeInTheDocument();
    });

    expect(screen.getByText(/17(\.00)? \/ 20/)).toBeInTheDocument();
    expect(screen.getAllByText(/85%/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Marksheet PDF/i)).toBeInTheDocument();
    expect(screen.getByText(/View Scorecard/i)).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("renders detailed student scorecard with question feedback and attempt history", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: MOCK_SCORECARD }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(
      <MemoryRouter initialEntries={[`/student/results/${EXAM_ID}`]}>
        <ToastProvider>
          <Routes>
            <Route path="/student/results/:examId" element={<StudentResultDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Which consensus algorithm uses Raft terms\?/)).toBeInTheDocument();
    });

    expect(screen.getByText(/PRK-20261128-TEST0001/)).toBeInTheDocument();
    expect(screen.getByText(/Download Marksheet \(PDF\)/i)).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("displays N/A KPIs when zero published examination results exist", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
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
        ),
      ),
    );

    render(
      <MemoryRouter initialEntries={["/student/results"]}>
        <ToastProvider>
          <Routes>
            <Route path="/student/results" element={<StudentResultsPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No published examination results yet/i)).toBeInTheDocument();
    });
    expect(screen.getAllByText("N/A")).toHaveLength(3);
  });
});
