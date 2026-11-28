import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Database,
  GraduationCap,
  Lock,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import type {
  AdminDashboardStatsDto,
  AdminInstitutionalAnalyticsDto,
  AdminSystemHealthDto,
  ExamSummaryDto,
  PaginatedResult,
} from "@pariksha/shared";
import { useAuth } from "@/context/auth-context";
import { apiRequest } from "@/lib/api";
import { formatAuditActionLabel, formatDateTimeShort } from "@/lib/examUi";
import { ContextualOnboarding } from "@/components/ContextualOnboarding";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/ui/metric-card";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

export function AdminDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AdminDashboardStatsDto | null>(null);
  const [pendingExams, setPendingExams] = useState<ExamSummaryDto[]>([]);
  const [analytics, setAnalytics] = useState<AdminInstitutionalAnalyticsDto | null>(null);
  const [health, setHealth] = useState<AdminSystemHealthDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [dashRes, pendingRes, analyticsRes, healthRes] = await Promise.all([
          apiRequest<AdminDashboardStatsDto>("/admin/dashboard"),
          apiRequest<PaginatedResult<ExamSummaryDto>>(
            "/admin/exams?page=1&pageSize=5&status=PENDING_APPROVAL",
            { skipAuthRedirect: true },
          ).catch(() => null),
          apiRequest<AdminInstitutionalAnalyticsDto>("/admin/analytics", {
            skipAuthRedirect: true,
          }).catch(() => null),
          apiRequest<AdminSystemHealthDto>("/admin/analytics/system-health", {
            skipAuthRedirect: true,
          }).catch(() => null),
        ]);
        if (active) {
          setData(dashRes);
          setPendingExams(pendingRes?.items ?? []);
          setAnalytics(analyticsRes);
          setHealth(healthRes);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load administrator overview");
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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Administrator Console"
        description={`Signed in as ${user?.fullName ?? ""} (${user?.email ?? ""}). Institutional command center for academic governance, approval queues, proctoring integrity, and system diagnostics.`}
        actions={
          <>
            <Button asChild size="sm">
              <Link to="/admin/courses">
                Courses &amp; Enrollments
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/calendar">
                <CalendarDays className="h-4 w-4" />
                Calendar
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/analytics">
                <BarChart3 className="h-4 w-4" />
                Analytics
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/system-health">
                <Activity className="h-4 w-4" />
                System Health
              </Link>
            </Button>
          </>
        }
      />

      <ContextualOnboarding
        guideId="admin-overview"
        badgeLabel="Governance Guide"
        title="Institutional Setup & Examination Governance"
        description="Administrators control academic provisioning, proctoring enforcement, and formal schedule approvals."
        steps={[
          {
            title: "Provision Accounts",
            detail: "Create faculty and candidate accounts under User Management with enforced password rotation.",
          },
          {
            title: "Configure Courses & Rosters",
            detail: "Assign instructors and enroll candidates individually or via validated CSV import.",
          },
          {
            title: "Approve & Monitor Exams",
            detail: "Verify question banks, lock proctoring thresholds, and monitor live attempts in real time.",
          },
        ]}
      />

      {error && <Alert variant="destructive">{error}</Alert>}

      {/* Operational Command Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Courses"
          icon={BookOpen}
          loading={loading}
          value={data?.courses.total ?? 0}
          detail={
            loading
              ? "Loading..."
              : `${data?.courses.active ?? 0} Active · ${data?.courses.archived ?? 0} Archived`
          }
        />
        <MetricCard
          label="Registered Users"
          icon={Users}
          loading={loading}
          value={data?.users.total ?? 0}
          detail={
            loading
              ? "Loading..."
              : `${data?.users.byRole.TEACHER ?? 0} Faculty · ${data?.users.byRole.STUDENT ?? 0} Students`
          }
        />
        <MetricCard
          label="Active Enrollments"
          icon={GraduationCap}
          loading={loading}
          value={data?.enrollments.active ?? 0}
          detail={
            loading
              ? "Loading..."
              : `${data?.enrollments.completed ?? 0} completed · ${data?.enrollments.dropped ?? 0} dropped`
          }
        />
        <MetricCard
          label="Live Attempts / Sessions"
          icon={ShieldCheck}
          loading={loading}
          value={
            health
              ? `${health.activeExamAttemptsCount} / ${health.activeSessionsCount}`
              : (data?.assignments.total ?? 0)
          }
          detail={
            health
              ? "Active exam attempts · Authenticated sessions"
              : `${data?.assignments.published ?? 0} Published assignments`
          }
        />
      </div>

      {/* Asymmetric Command Grid: Approval Queue + Academic/Integrity Pulse vs Posture + Audit Feed */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Approval Queue */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Examination Approval Queue</CardTitle>
                  {pendingExams.length > 0 && (
                    <Badge variant="champagne">{pendingExams.length} Pending</Badge>
                  )}
                </div>
                <CardDescription>
                  Faculty-submitted examination drafts awaiting administrative schedule and policy sign-off.
                </CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/admin/exams">Open Control Center</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : pendingExams.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-md border border-border bg-muted/30 px-3.5 py-3 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                  <span>
                    Approval queue is clear. All submitted faculty examinations have been reviewed.
                  </span>
                </div>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {pendingExams.map((ex) => (
                    <li
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {ex.courseCode}
                          </Badge>
                          <p className="truncate font-medium text-foreground">{ex.title}</p>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Instructor: {ex.teacherName} · {ex.questionCount} questions ·{" "}
                          {ex.totalMarks} marks · Window {formatDateTimeShort(ex.windowStart)}
                        </p>
                      </div>
                      <Button asChild size="sm">
                        <Link to={`/admin/exams/${ex.id}`}>Review &amp; Approve</Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Examination Participation, Integrity & Academic Performance */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div className="space-y-1">
                <CardTitle className="text-base">
                  Assessment Participation &amp; Integrity Telemetry
                </CardTitle>
                <CardDescription>
                  Aggregated across {analytics?.overview.totalExams ?? 0} institutional examinations and{" "}
                  {data?.assignments.total ?? 0} coursework assignments.
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link to="/admin/proctoring">Proctoring Monitor</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-md border border-border bg-background/50 p-3">
                  <p className="text-muted-foreground">Total Attempts</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {analytics?.overview.totalAttempts ?? 0}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {analytics?.overview.finalizedAttempts ?? 0} finalized
                  </p>
                </div>
                <div className="rounded-md border border-border bg-background/50 p-3">
                  <p className="text-muted-foreground">Graded / Released</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {analytics?.overview.gradedAttempts ?? 0} /{" "}
                    {analytics?.overview.publishedResults ?? 0}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Official scorecards</p>
                </div>
                <div className="rounded-md border border-border bg-background/50 p-3">
                  <p className="text-muted-foreground">Published Pass Rate</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {analytics && analytics.overview.publishedResults > 0
                      ? `${analytics.overview.overallPassRate}%`
                      : "N/A"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {analytics && analytics.overview.publishedResults > 0
                      ? `Mean ${analytics.overview.overallMeanPercentage}%`
                      : "Awaiting release"}
                  </p>
                </div>
                <div className="rounded-md border border-border bg-background/50 p-3">
                  <p className="text-muted-foreground">Integrity Strikes</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {analytics?.overview.totalStrikeEvents ?? 0}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    of {analytics?.overview.totalIntegrityEvents ?? 0} logged events
                  </p>
                </div>
              </div>

              {analytics && analytics.overview.finalizedAttempts > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Evaluation &amp; Grading Completion</span>
                    <span className="font-mono font-medium">
                      {analytics.overview.gradedAttempts} / {analytics.overview.finalizedAttempts} attempts
                    </span>
                  </div>
                  <Progress
                    label="Institutional grading completion"
                    value={analytics.overview.gradedAttempts}
                    max={Math.max(1, analytics.overview.finalizedAttempts)}
                    tone="success"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* Infrastructure & Security Posture */}
          {health && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Database className="h-4 w-4 text-primary" />
                  Runtime &amp; Security Posture
                </CardTitle>
                <CardDescription>Live probe from internal diagnostic service.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                  <span className="text-muted-foreground">PostgreSQL Probe</span>
                  <div className="flex items-center gap-2">
                    {health.database.latencyMs !== null && (
                      <span className="font-mono text-muted-foreground">
                        {health.database.latencyMs} ms
                      </span>
                    )}
                    <Badge variant={health.database.connected ? "success" : "destructive"}>
                      {health.database.connected ? "Connected" : "Offline"}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Lock className="h-3.5 w-3.5" />
                    Default Strike Policy
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {health.defaultPolicy.violationThreshold} strikes ·{" "}
                    {health.defaultPolicy.dedupWindowSeconds}s dedup
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Malware Screening
                  </span>
                  <Badge variant={health.malwareScannerConfigured ? "success" : "outline"}>
                    {health.malwareScannerConfigured ? "ClamAV Active" : "Dev Bypass"}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Recent Institutional Audit Activity */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="text-base">Recent Institutional Activity</CardTitle>
                <CardDescription>Immutable academic and security audit events.</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link to="/admin/audit-logs">
                  <ScrollText className="h-4 w-4" />
                  View All
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-32 w-full" />
              ) : data && data.recentActivity.length > 0 ? (
                <ul className="divide-y divide-border text-sm">
                  {data.recentActivity.slice(0, 6).map((event) => (
                    <li
                      key={event.id}
                      className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">
                          {formatAuditActionLabel(event.action)}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                          {event.action} · {event.entityType}
                        </p>
                      </div>
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        {event.actorRole ?? "SYSTEM"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No recent activity recorded yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
