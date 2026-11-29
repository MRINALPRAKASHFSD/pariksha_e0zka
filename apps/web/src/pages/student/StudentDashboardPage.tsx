import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ClipboardCheck,
  Clock,
  Play,
  Receipt,
} from "lucide-react";
import type {
  PaginatedResult,
  StudentDashboardStatsDto,
  StudentExamListItemDto,
  StudentResultsDashboardDto,
} from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import {
  formatDateTimeShort,
  formatEligibilityStatusLabel,
  getEligibilityBadgeVariant,
} from "@/lib/examUi";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

export function StudentDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<StudentDashboardStatsDto | null>(null);
  const [exams, setExams] = useState<StudentExamListItemDto[]>([]);
  const [resultsData, setResultsData] = useState<StudentResultsDashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [res, examsRes, resultsRes] = await Promise.all([
          apiRequest<StudentDashboardStatsDto>("/student/dashboard"),
          apiRequest<PaginatedResult<StudentExamListItemDto>>(
            "/student/exams?page=1&pageSize=12&filter=all",
            { skipAuthRedirect: true },
          ).catch(() => null),
          apiRequest<StudentResultsDashboardDto>("/student/results", {
            skipAuthRedirect: true,
          }).catch(() => null),
        ]);
        if (active) {
          setData(res);
          setExams(examsRes?.items ?? []);
          setResultsData(resultsRes);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : "Failed to load student portal.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  // Prioritize active/resumable -> retake-authorized -> available -> next upcoming examination
  const spotlightExam = useMemo(() => {
    const inProgress = exams.find((e) => e.canResume);
    if (inProgress) return inProgress;
    const retakeAuth = exams.find((e) => e.eligibilityStatus === "RETAKE_AUTHORIZED");
    if (retakeAuth) return retakeAuth;
    const available = exams.find((e) => e.canStart);
    if (available) return available;
    const upcoming = exams.find((e) => new Date(e.windowEnd).getTime() > Date.now());
    return upcoming ?? null;
  }, [exams]);

  const attemptedExams = useMemo(
    () => exams.filter((e) => e.hasPreviousAttempts && e.latestSubmission),
    [exams],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Student Portal"
        description={
          data
            ? `${data.profile.fullName} (${data.profile.email}) · Examination readiness, coursework deadlines, and official scorecards.`
            : "Access your enrolled courses, scheduled examinations, assignments, and published results."
        }
        actions={
          <>
            <Button asChild size="sm">
              <Link to="/student/exams">
                Examinations
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/student/assignments">View Assignments</Link>
            </Button>
          </>
        }
      />

      {error && <Alert variant="destructive">{error}</Alert>}

      {/* Candidate Priority Examination Spotlight (Concept C Action Stage) */}
      {spotlightExam && (
        <section
          aria-label="Priority Assessment"
          className="flex flex-col justify-between gap-5 rounded-xl bg-brand-institutional p-5 text-brand-institutional-foreground sm:p-6 md:flex-row md:items-center"
        >
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-brand-institutional-gold/20 px-2 py-0.5 text-xs font-semibold text-brand-institutional-gold">
                Priority Assessment
              </span>
              <Badge variant={getEligibilityBadgeVariant(spotlightExam.eligibilityStatus)}>
                {formatEligibilityStatusLabel(
                  spotlightExam.eligibilityStatus,
                  spotlightExam.canResume,
                )}
              </Badge>
              <span className="font-mono text-xs tabular-nums text-brand-institutional-foreground/80">
                {spotlightExam.courseCode} · {spotlightExam.durationMinutes} min ·{" "}
                {spotlightExam.totalMarks} marks
              </span>
            </div>
            <h2 className="break-words font-display text-xl font-semibold tracking-tight text-brand-institutional-foreground">
              {spotlightExam.title}
            </h2>
            <p className="flex flex-wrap items-center gap-2 text-xs text-brand-institutional-foreground/80">
              <Clock className="h-3.5 w-3.5 text-brand-institutional-gold" />
              <span>
                Window: {formatDateTimeShort(spotlightExam.windowStart)} &rarr;{" "}
                {formatDateTimeShort(spotlightExam.windowEnd)}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {spotlightExam.canResume && spotlightExam.activeAttemptId ? (
              <Button
                className="rounded-full bg-brand-institutional-foreground text-brand-institutional hover:bg-brand-institutional-foreground/90"
                onClick={() =>
                  navigate(
                    `/student/exams/${spotlightExam.id}/attempt/${spotlightExam.activeAttemptId}`,
                  )
                }
              >
                <Play className="h-4 w-4" />
                Resume Examination
              </Button>
            ) : spotlightExam.canStart && spotlightExam.requiresPreflight ? (
              <Button
                className="rounded-full bg-brand-institutional-foreground text-brand-institutional hover:bg-brand-institutional-foreground/90"
                onClick={() => navigate(`/student/exams/${spotlightExam.id}/preflight`)}
              >
                <Play className="h-4 w-4" />
                System Preflight &amp; Start
              </Button>
            ) : (
              <Button
                asChild
                className="rounded-full bg-brand-institutional-foreground text-brand-institutional hover:bg-brand-institutional-foreground/90"
              >
                <Link to="/student/exams">
                  <ClipboardCheck className="h-4 w-4" />
                  Open Examinations
                </Link>
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Calm Academic Progress Ledger (Concept B Editorial Strip) */}
      <section
        aria-label="Academic Progress Summary"
        className="grid divide-y divide-border rounded-xl border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Active Courses</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "—" : (data?.counts.activeEnrollments ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Enrolled terms</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Pending Assignments</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-champagne-foreground">
            {loading ? "—" : (data?.counts.pendingAssignments ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data?.counts.submittedAssignments ?? 0} submitted
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Assignment Grades</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "—" : (data?.counts.publishedGrades ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Released marks &amp; feedback</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Exam Scorecards</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-primary">
            {loading ? "—" : (data?.counts.publishedExamResults ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {resultsData && resultsData.analytics.publishedExamsCount > 0
              ? `Mean ${resultsData.analytics.averagePercentage}%`
              : "Official released results"}
          </p>
        </div>
      </section>

      {/* Candidate Split Layout: Deadlines & Coursework (5 cols) | Published Results & Attempt Receipts (7 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Upcoming Deadlines</CardTitle>
              <CardDescription>Published assignments across your active courses.</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : data && data.upcomingDeadlines.length > 0 ? (
                <ul className="divide-y divide-border text-sm">
                  {data.upcomingDeadlines.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/student/assignments/${item.id}`}
                          className="block truncate font-medium text-primary hover:underline"
                        >
                          {item.courseCode} · {item.title}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">
                          Due {new Date(item.dueAt).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant={item.submitted ? "success" : "champagne"}>
                        {item.submitted ? "Submitted" : "Pending"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No upcoming assignment deadlines.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Recent Coursework Activity</CardTitle>
              <CardDescription>Latest submissions and released assignment marks.</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : data && data.recentActivity.length > 0 ? (
                <ul className="divide-y divide-border text-sm">
                  {data.recentActivity.map((act) => (
                    <li
                      key={act.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/student/assignments/${act.assignmentId}`}
                          className="block truncate font-medium text-primary hover:underline"
                        >
                          {act.courseCode} · {act.assignmentTitle}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          Submitted {new Date(act.submittedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Badge variant={act.isGradePublished ? "success" : "outline"}>
                        {act.isGradePublished && act.score !== null
                          ? `${act.score} / ${act.maxMarks}`
                          : act.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No coursework submission activity recorded yet.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-7">
          {/* Published Exam Scorecards */}
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
              <div className="min-w-0">
                <CardTitle className="text-base">Recent Published Examination Results</CardTitle>
                <CardDescription>
                  Official released scores and downloadable PDF marksheets.
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link to="/student/results">All Results</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {resultsData && resultsData.analytics.publishedExamsCount > 0 && (
                <div className="space-y-1.5 border-b border-border pb-3 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Cumulative Exam Average</span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {resultsData.analytics.averagePercentage}% · Pass rate{" "}
                      {resultsData.analytics.passRate}%
                    </span>
                  </div>
                  <Progress
                    label="Cumulative examination average percentage"
                    value={resultsData.analytics.averagePercentage}
                    max={100}
                    tone="success"
                  />
                </div>
              )}

              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : resultsData && resultsData.results.length > 0 ? (
                <ul className="divide-y divide-border">
                  {resultsData.results.slice(0, 4).map((res) => (
                    <li
                      key={res.resultId}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-primary">
                            {res.courseCode}
                          </span>
                          <Badge variant={res.passed ? "success" : "destructive"}>
                            {res.passed ? "PASSED" : "NOT PASSED"}
                          </Badge>
                        </div>
                        <p className="break-words text-sm font-medium text-foreground">
                          {res.examTitle}
                        </p>
                        <p className="font-mono text-muted-foreground tabular-nums">
                          Score: {res.obtainedMarks} / {res.totalMarks} ({res.percentage}%)
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/student/results/${res.examId}`}>View Scorecard</Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Published examination scorecards appear here once released by faculty or administration.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Examination Attempt & Immutable Receipt History */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Recent Examination Attempt Receipts</CardTitle>
              <CardDescription>
                Immutable submission receipts from your completed examination attempts.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {attemptedExams.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No finalized examination receipts recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-border text-xs">
                  {attemptedExams.slice(0, 4).map((ex) => (
                    <li
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="break-words font-medium text-foreground">
                          {ex.courseCode} · {ex.title}
                        </p>
                        <p className="break-all font-mono text-muted-foreground">
                          Attempt #{ex.latestSubmission!.attemptNumber} ·{" "}
                          {ex.latestSubmission!.receiptCode}
                        </p>
                      </div>
                      <Button asChild size="sm" variant="ghost">
                        <Link to={`/student/exams/${ex.id}/history`}>
                          <Receipt className="h-3.5 w-3.5" />
                          Attempt History
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
