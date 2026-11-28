import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  FileText,
  GraduationCap,
  ScrollText,
  Users,
} from "lucide-react";
import type { AdminDashboardStatsDto } from "@pariksha/shared";
import { useAuth } from "@/context/auth-context";
import { apiRequest } from "@/lib/api";
import { formatAuditActionLabel } from "@/lib/examUi";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/ui/metric-card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export function AdminDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AdminDashboardStatsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<AdminDashboardStatsDto>("/admin/dashboard");
        if (active) setData(res);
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
        description={`Signed in as ${user?.fullName ?? ""} (${user?.email ?? ""}). Live institutional academic, governance, and audit telemetry.`}
        actions={
          <>
            <Button asChild size="sm">
              <Link to="/admin/courses">
                Courses &amp; Enrollments
                <ArrowRight className="h-4 w-4" />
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

      {error && <Alert variant="destructive">{error}</Alert>}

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
          label="Users"
          icon={Users}
          loading={loading}
          value={data?.users.total ?? 0}
          detail={
            loading
              ? "Loading..."
              : `${data?.users.byRole.TEACHER ?? 0} Teachers · ${data?.users.byRole.STUDENT ?? 0} Students`
          }
        />
        <MetricCard
          label="Enrollments"
          icon={GraduationCap}
          loading={loading}
          value={data?.enrollments.active ?? 0}
          detail={
            loading
              ? "Loading..."
              : `Active (${data?.enrollments.dropped ?? 0} dropped, ${data?.enrollments.completed ?? 0} completed)`
          }
        />
        <MetricCard
          label="Assignments"
          icon={FileText}
          loading={loading}
          value={data?.assignments.total ?? 0}
          detail={
            loading
              ? "Loading..."
              : `${data?.assignments.published ?? 0} Published · ${data?.assignments.submissions ?? 0} Submissions`
          }
        />
      </div>

      {/* Recent Academic & Security Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Recent Institutional Activity</CardTitle>
            <CardDescription>Latest recorded academic and security audit events.</CardDescription>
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
            <Skeleton className="h-28 w-full" />
          ) : data && data.recentActivity.length > 0 ? (
            <ul className="divide-y text-sm">
              {data.recentActivity.map((event) => (
                <li key={event.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {formatAuditActionLabel(event.action)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono text-[11px]">{event.action}</span> ·{" "}
                      {event.entityType}
                      {event.entityId ? ` · ${event.entityId.slice(0, 8)}...` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline">{event.actorRole ?? "SYSTEM"}</Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      {new Date(event.createdAt).toLocaleString()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No recent activity recorded yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
