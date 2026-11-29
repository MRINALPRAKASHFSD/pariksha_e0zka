import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, FilePlus2 } from "lucide-react";
import type {
  CourseSummaryDto,
  ExamSummaryDto,
  PaginatedResult,
  TeacherCourseAnalyticsDto,
  TeacherDashboardStatsDto,
} from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { getExamStatusBadgeVariant } from "@/lib/examUi";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function TeacherDashboardPage() {
  const [data, setData] = useState<TeacherDashboardStatsDto | null>(null);
  const [examAnalytics, setExamAnalytics] = useState<TeacherCourseAnalyticsDto | null>(null);
  const [examsList, setExamsList] = useState<ExamSummaryDto[]>([]);
  const [coursesList, setCoursesList] = useState<CourseSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [res, analyticsRes, examsRes, coursesRes] = await Promise.all([
          apiRequest<TeacherDashboardStatsDto>("/teacher/dashboard"),
          apiRequest<TeacherCourseAnalyticsDto>("/teacher/exams/analytics", {
            skipAuthRedirect: true,
          }).catch(() => null),
          apiRequest<PaginatedResult<ExamSummaryDto>>("/teacher/exams?page=1&pageSize=8", {
            skipAuthRedirect: true,
          }).catch(() => null),
          apiRequest<PaginatedResult<CourseSummaryDto>>("/teacher/courses?page=1&pageSize=8", {
            skipAuthRedirect: true,
          }).catch(() => null),
        ]);
        if (active) {
          setData(res);
          setExamAnalytics(analyticsRes);
          setExamsList(examsRes?.items ?? []);
          setCoursesList(coursesRes?.items ?? []);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : "Failed to load teacher portal.");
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

  const evaluationQueue = useMemo(() => {
    const tasks: Array<{
      id: string;
      badge: string;
      badgeVariant: "champagne" | "destructive" | "default";
      title: string;
      detail: string;
      href: string;
      cta: string;
    }> = [];

    for (const ex of examAnalytics?.exams ?? []) {
      if (ex.pendingSubjectiveCount > 0) {
        tasks.push({
          id: `subj-${ex.examId}`,
          badge: "Subjective Evaluation",
          badgeVariant: "champagne",
          title: `${ex.courseCode} · ${ex.title}`,
          detail: `${ex.pendingSubjectiveCount} subjective answer(s) awaiting rubric evaluation across ${ex.finalizedAttemptsCount} finalized attempt(s).`,
          href: `/teacher/exams/${ex.examId}`,
          cta: "Evaluate Responses",
        });
      }
    }

    for (const ex of examsList) {
      if (ex.status === "REJECTED") {
        tasks.push({
          id: `rej-${ex.id}`,
          badge: "Returned by Admin",
          badgeVariant: "destructive",
          title: `${ex.courseCode} · ${ex.title}`,
          detail: ex.rejectionReason ?? "Update draft instructions or questions and resubmit.",
          href: `/teacher/exams/${ex.id}`,
          cta: "Revise Draft",
        });
      } else if (ex.status === "DRAFT") {
        tasks.push({
          id: `draft-${ex.id}`,
          badge: "Authoring Draft",
          badgeVariant: "default",
          title: `${ex.courseCode} · ${ex.title}`,
          detail: `${ex.questionCount} question(s) · ${ex.totalMarks} marks configured. Submit when ready for approval.`,
          href: `/teacher/exams/${ex.id}`,
          cta: "Open Studio",
        });
      }
    }

    return tasks;
  }, [examAnalytics?.exams, examsList]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Teacher Workspace"
        description={
          data
            ? `${data.profile.fullName} (${data.profile.email}) · Faculty evaluation queue, examination authoring, and coursework management.`
            : "Manage your assigned courses, assessments, and student evaluations."
        }
        actions={
          <>
            <Button asChild size="sm">
              <Link to="/teacher/exams">
                <FilePlus2 className="h-4 w-4" />
                Examination Studio
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/teacher/assignments">
                Manage Assignments
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </>
        }
      />

      {error && <Alert variant="destructive">{error}</Alert>}

      {/* Editorial Continuous Productivity Ledger (Concept B) */}
      <section
        aria-label="Faculty Productivity Summary"
        className="grid divide-y divide-border rounded-xl border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Assigned Courses</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "—" : (data?.counts.assignedCourses ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data?.counts.totalEnrolledStudents ?? 0} enrolled across courses
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Published Assignments</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-foreground">
            {loading ? "—" : (data?.counts.publishedAssignments ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data?.counts.pendingSubmissions ?? 0} awaiting student upload
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Coursework Queue</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-champagne-foreground">
            {loading ? "—" : (data?.counts.awaitingGrading ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Submitted assignments to grade</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Subjective Exam Queue</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-primary">
            {loading ? "—" : (examAnalytics?.pendingSubjectiveCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {examAnalytics?.finalizedAttemptsCount ?? 0} finalized exam attempts
          </p>
        </div>
      </section>

      {/* Faculty Workspace Split: Evaluation Queue + Exam Grading Matrix (8 cols) | Grading Progress & Courses (4 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Priority Evaluation & Authoring Tasks */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Priority Evaluation &amp; Authoring Queue</CardTitle>
                  <CardDescription>
                    Subjective examination responses, returned drafts, and ungraded coursework requiring instructor action.
                  </CardDescription>
                </div>
                {(data?.counts.awaitingGrading ?? 0) > 0 && (
                  <Badge variant="champagne">
                    {data?.counts.awaitingGrading} Coursework Pending
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {loading ? (
                <Skeleton className="h-28 w-full" />
              ) : evaluationQueue.length === 0 && (data?.counts.awaitingGrading ?? 0) === 0 ? (
                <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                  <span>
                    All subjective examination evaluations and coursework submissions are up to date.
                  </span>
                </div>
              ) : (
                <ul className="divide-y divide-border text-xs">
                  {evaluationQueue.map((task) => (
                    <li
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge variant={task.badgeVariant}>{task.badge}</Badge>
                          <span className="truncate font-semibold text-foreground">
                            {task.title}
                          </span>
                        </div>
                        <p className="text-muted-foreground">{task.detail}</p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link to={task.href}>{task.cta}</Link>
                      </Button>
                    </li>
                  ))}
                  {(data?.counts.awaitingGrading ?? 0) > 0 && (
                    <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="space-y-1">
                        <Badge variant="champagne">Coursework Grading</Badge>
                        <p className="font-semibold text-foreground">
                          {data?.counts.awaitingGrading} student assignment submission(s) awaiting score &amp; feedback
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link to="/teacher/assignments">Grade Submissions</Link>
                      </Button>
                    </li>
                  )}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Course Examination Analytics & Grading Table */}
          {examAnalytics && examAnalytics.exams.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Course Examination Analytics &amp; Grading Progress
                </CardTitle>
                <CardDescription>
                  {examAnalytics.publishedResultsCount > 0
                    ? `Published mean ${examAnalytics.overallMeanPercentage.toFixed(1)}% · Pass rate ${examAnalytics.overallPassRate.toFixed(1)}% across ${examAnalytics.publishedResultsCount} published result(s)`
                    : "Mean score: N/A · Pass rate: N/A (0 published results)"}{" "}
                  · {examAnalytics.finalizedAttemptsCount} finalized attempt(s)
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Examination</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Finalized / Graded</TableHead>
                      <TableHead>Pending Subj.</TableHead>
                      <TableHead>Published</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {examAnalytics.exams.map((ex) => (
                      <TableRow key={ex.examId}>
                        <TableCell>
                          <p className="font-medium text-foreground">{ex.title}</p>
                          <p className="font-mono text-xs text-muted-foreground">{ex.courseCode}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant={getExamStatusBadgeVariant(ex.status)}>{ex.status}</Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {ex.finalizedAttemptsCount} / {ex.gradedAttemptsCount}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {ex.pendingSubjectiveCount > 0 ? (
                            <Badge variant="champagne">{ex.pendingSubjectiveCount} pending</Badge>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {ex.publishedResultsCount > 0 ? (
                            <span className="text-success font-medium">
                              {ex.publishedResultsCount} ({ex.averagePercentage.toFixed(1)}%)
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Unpublished</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild size="sm" variant="outline">
                            <Link to={`/teacher/exams/${ex.examId}`}>Open</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* Recent Student Submissions */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Recent Student Submissions</CardTitle>
              <CardDescription>Latest coursework files uploaded across your courses.</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : data && data.recentSubmissions.length > 0 ? (
                <ul className="divide-y divide-border text-sm">
                  {data.recentSubmissions.map((sub) => (
                    <li
                      key={sub.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/teacher/assignments/${sub.assignmentId}`}
                          className="block truncate font-medium text-primary hover:underline"
                        >
                          {sub.studentName} — {sub.assignmentTitle}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {sub.courseCode} · {new Date(sub.submittedAt).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant={sub.status === "GRADED" ? "success" : "champagne"}>
                        {sub.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No student submissions received yet.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-4">
          {/* Grading Progress Summary */}
          {examAnalytics && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Grading &amp; Release Progress</CardTitle>
                <CardDescription>Completion status across finalized attempts.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Evaluated Attempts</span>
                    <span className="font-mono font-medium">
                      {examAnalytics.gradedAttemptsCount} / {examAnalytics.finalizedAttemptsCount}
                    </span>
                  </div>
                  <Progress
                    label="Evaluated examination attempts"
                    value={examAnalytics.gradedAttemptsCount}
                    max={Math.max(1, examAnalytics.finalizedAttemptsCount)}
                    tone="primary"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Published Scorecards</span>
                    <span className="font-mono font-medium">
                      {examAnalytics.publishedResultsCount} released
                    </span>
                  </div>
                  <Progress
                    label="Published examination scorecards"
                    value={examAnalytics.publishedResultsCount}
                    max={Math.max(1, examAnalytics.gradedAttemptsCount)}
                    tone="success"
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Assigned Courses Roster Summary */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Assigned Courses</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/teacher/courses">All</Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="text-xs">
              {coursesList.length === 0 ? (
                <p className="text-muted-foreground">
                  Assigned courses appear here once provisioned by administration.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {coursesList.map((course) => (
                    <li key={course.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/teacher/courses/${course.id}`}
                        className="group flex items-center justify-between gap-3 rounded-sm transition-colors hover:text-primary"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-primary">{course.code}</p>
                          <p className="truncate font-medium text-foreground group-hover:text-primary">
                            {course.title}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                          {course.activeEnrollmentCount} enrolled
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Upcoming Assignment Deadlines */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Upcoming Assignment Deadlines</CardTitle>
              <CardDescription>Published coursework with active due dates.</CardDescription>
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
                          to={`/teacher/assignments/${item.id}`}
                          className="block truncate text-xs font-medium text-primary hover:underline"
                        >
                          {item.courseCode} · {item.title}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">
                          Due {new Date(item.dueAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Badge variant="outline" className="shrink-0">
                        {item.submissionCount} submitted
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No upcoming assignment deadlines.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
