import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, BookOpen, CheckCircle2, ShieldAlert, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AdminInstitutionalAnalyticsDto } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { getExamStatusBadgeVariant } from "@/lib/examUi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminInstitutionalAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminInstitutionalAnalyticsDto>("/admin/analytics");
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load institutional analytics.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-4xl rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        {error ?? "Institutional analytics unavailable."}
      </div>
    );
  }

  const { overview } = data;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Institutional Assessment &amp; Integrity Analytics
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Live aggregations computed from PostgreSQL courses, attempts, official results, and proctoring integrity telemetry.
        </p>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <BookOpen className="h-3.5 w-3.5" />
              Active Courses / Exams
            </CardDescription>
            <CardTitle className="text-2xl">
              {overview.activeCourses} / {overview.totalExams}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Users className="h-3.5 w-3.5" />
              Active Students / Attempts
            </CardDescription>
            <CardTitle className="text-2xl">
              {overview.totalStudents} / {overview.totalAttempts}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Institutional Pass Rate (Published)
            </CardDescription>
            <CardTitle className="text-2xl">
              {overview.publishedResults > 0
                ? `${overview.overallPassRate}% (Mean ${overview.overallMeanPercentage}%)`
                : "N/A"}
            </CardTitle>
            <p className="pt-1 text-xs text-muted-foreground">
              {overview.publishedResults > 0
                ? `${overview.publishedResults} published official result(s)`
                : "Mean: N/A · 0 published results"}
            </p>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              Integrity Events / Strikes
            </CardDescription>
            <CardTitle className="text-2xl">
              {overview.totalIntegrityEvents} / {overview.totalStrikeEvents}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4" />
              Score Distribution (Published Results)
            </CardTitle>
            <CardDescription>
              Percentage bands computed strictly from published official results.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {overview.publishedResults === 0 ? (
              <div className="flex min-h-[10rem] flex-col items-center justify-center rounded-md border border-dashed px-4 py-8 text-center">
                <BarChart3 className="h-7 w-7 text-muted-foreground/60" />
                <p className="mt-2 text-sm font-medium text-foreground">No published results yet</p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  Score distribution appears once instructors or administrators publish official examination results.
                </p>
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.scoreDistribution}>
                    <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" opacity={0.65} />
                    <XAxis
                      dataKey="bucket"
                      tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                      axisLine={{ stroke: "hsl(var(--border))" }}
                      tickLine={{ stroke: "hsl(var(--border))" }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                      axisLine={{ stroke: "hsl(var(--border))" }}
                      tickLine={{ stroke: "hsl(var(--border))" }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        color: "hsl(var(--foreground))",
                        borderRadius: "0.5rem",
                      }}
                    />
                    <Bar dataKey="count" name="Students" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="text-base">Submission &amp; Integrity Breakdown</CardTitle>
            <CardDescription>
              Finalized attempts: {overview.finalizedAttempts} · Graded attempts:{" "}
              {overview.gradedAttempts} · Published results: {overview.publishedResults}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                Finalization Reasons
              </p>
              <div className="flex flex-wrap gap-2">
                {data.submissionBreakdown.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No finalized attempts yet.</span>
                ) : (
                  data.submissionBreakdown.map((item) => (
                    <Badge key={item.reason} variant="outline">
                      {item.reason}: {item.count}
                    </Badge>
                  ))
                )}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                Integrity Telemetry by Type
              </p>
              <div className="flex flex-wrap gap-2">
                {data.integrityBreakdown.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No integrity events logged.</span>
                ) : (
                  data.integrityBreakdown.map((item) => (
                    <Badge
                      key={item.eventType}
                      variant={item.strikeCount > 0 ? "destructive" : "outline"}
                    >
                      {item.eventType}: {item.totalCount} ({item.strikeCount} strikes)
                    </Badge>
                  ))
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Per-Exam Performance Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Examination Performance Summary</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Examination</th>
                <th className="py-2 pr-3">Course</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Attempts / Finalized / Graded</th>
                <th className="py-2 pr-3">Published</th>
                <th className="py-2 pr-3">Mean Score</th>
                <th className="py-2 pr-3">Pass Rate</th>
                <th className="py-2">Manage</th>
              </tr>
            </thead>
            <tbody>
              {data.examPerformance.map((ex) => (
                <tr key={ex.examId} className="border-b last:border-0">
                  <td className="py-2.5 pr-3 font-medium">{ex.title}</td>
                  <td className="py-2.5 pr-3 text-xs">{ex.courseCode}</td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={getExamStatusBadgeVariant(ex.status)}>{ex.status}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-xs tabular-nums">
                    {ex.attemptsCount} / {ex.finalizedCount} / {ex.gradedCount}
                  </td>
                  <td className="py-2.5 pr-3 text-xs tabular-nums">{ex.publishedCount}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs tabular-nums">
                    {ex.publishedCount > 0 ? `${ex.meanPercentage}%` : "N/A"}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-xs tabular-nums">
                    {ex.publishedCount > 0 ? `${ex.passRate}%` : "N/A"}
                  </td>
                  <td className="py-2.5">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/admin/exams/${ex.examId}`}>Open</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
