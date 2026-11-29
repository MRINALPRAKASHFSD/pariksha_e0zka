import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, BookOpen, CheckCircle2, Search, ShieldAlert, Users } from "lucide-react";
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
import { CHART_THEME } from "@/lib/chartTheme";
import { getExamStatusBadgeVariant } from "@/lib/examUi";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { Input } from "@/components/ui/input";
import { MetricCard } from "@/components/ui/metric-card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ExamPerfSortField = "title" | "attemptsCount" | "meanPercentage" | "passRate";

export function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminInstitutionalAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tableSearch, setTableSearch] = useState("");
  const [sortField, setSortField] = useState<ExamPerfSortField>("attemptsCount");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [showMeanCol, setShowMeanCol] = useState(true);
  const [showPassCol, setShowPassCol] = useState(true);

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

  const sortedPerformance = useMemo(() => {
    const rows = data?.examPerformance ?? [];
    const q = tableSearch.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (ex) =>
            ex.title.toLowerCase().includes(q) || ex.courseCode.toLowerCase().includes(q),
        )
      : rows;
    return [...filtered].sort((a, b) => {
      const mul = sortDir === "asc" ? 1 : -1;
      if (sortField === "title") return a.title.localeCompare(b.title) * mul;
      return ((a[sortField] ?? 0) - (b[sortField] ?? 0)) * mul;
    });
  }, [data?.examPerformance, tableSearch, sortField, sortDir]);

  const toggleSort = (field: ExamPerfSortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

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
      <div className="mx-auto max-w-4xl">
        <Alert variant="destructive">{error ?? "Institutional analytics unavailable."}</Alert>
      </div>
    );
  }

  const { overview } = data;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Institutional Assessment &amp; Integrity Analytics"
        description="Live aggregations computed from PostgreSQL courses, attempts, official results, and proctoring integrity telemetry."
      />

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Active Courses / Exams"
          icon={BookOpen}
          value={`${overview.activeCourses} / ${overview.totalExams}`}
          detail="Active academic catalog"
        />
        <MetricCard
          label="Active Students / Attempts"
          icon={Users}
          value={`${overview.totalStudents} / ${overview.totalAttempts}`}
          detail={`${overview.finalizedAttempts} finalized attempts`}
        />
        <MetricCard
          label="Published Pass Rate"
          icon={CheckCircle2}
          value={overview.publishedResults > 0 ? `${overview.overallPassRate}%` : "N/A"}
          detail={
            overview.publishedResults > 0
              ? `Mean ${overview.overallMeanPercentage}% · ${overview.publishedResults} published result(s)`
              : "Mean: N/A · 0 published results"
          }
        />
        <MetricCard
          label="Integrity Events / Strikes"
          icon={ShieldAlert}
          value={`${overview.totalIntegrityEvents} / ${overview.totalStrikeEvents}`}
          detail="Logged telemetry vs counted strikes"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-primary" />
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
                    <CartesianGrid {...CHART_THEME.grid} />
                    <XAxis
                      dataKey="bucket"
                      tick={CHART_THEME.axis.tick}
                      axisLine={CHART_THEME.axis.line}
                      tickLine={CHART_THEME.axis.line}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={CHART_THEME.axis.tick}
                      axisLine={CHART_THEME.axis.line}
                      tickLine={CHART_THEME.axis.line}
                    />
                    <Tooltip cursor={CHART_THEME.cursor} contentStyle={CHART_THEME.tooltip} />
                    <Bar
                      dataKey="count"
                      name="Students"
                      fill={CHART_THEME.series.primary}
                      maxBarSize={48}
                      radius={[4, 4, 0, 0]}
                    />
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
          <CardContent className="space-y-5">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Finalization Reasons
              </p>
              {data.submissionBreakdown.length === 0 ? (
                <span className="text-xs text-muted-foreground">No finalized attempts yet.</span>
              ) : (
                <ul className="divide-y divide-border border-y border-border text-xs">
                  {data.submissionBreakdown.map((item) => (
                    <li key={item.reason} className="flex items-center justify-between py-2">
                      <span className="font-medium capitalize text-foreground">
                        {item.reason.replace(/_/g, " ").toLowerCase()}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">
                        {item.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Integrity Telemetry by Type
              </p>
              {data.integrityBreakdown.length === 0 ? (
                <span className="text-xs text-muted-foreground">No integrity events logged.</span>
              ) : (
                <ul className="divide-y divide-border border-y border-border text-xs">
                  {data.integrityBreakdown.map((item) => (
                    <li key={item.eventType} className="flex items-center justify-between gap-2 py-2">
                      <span className="font-medium capitalize text-foreground">
                        {item.eventType.replace(/_/g, " ").toLowerCase()}
                      </span>
                      <span className="flex items-center gap-2 font-mono tabular-nums">
                        <span className="text-muted-foreground">{item.totalCount} total</span>
                        {item.strikeCount > 0 && (
                          <Badge variant="destructive">{item.strikeCount} strikes</Badge>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Per-Exam Performance Table */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="text-lg">Examination Performance Summary</CardTitle>
            <CardDescription>
              Sortable per-examination participation, grading, and release summary.
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Filter examination performance table"
              placeholder="Filter exam or course..."
              className="pl-8"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
            />
          </div>
        </CardHeader>
        <DataTableToolbar
          summary={`${sortedPerformance.length} examination(s)`}
          filterChips={
            tableSearch.trim()
              ? [
                  {
                    key: "q",
                    label: `Search: ${tableSearch.trim()}`,
                    onRemove: () => setTableSearch(""),
                  },
                ]
              : []
          }
          columns={[
            {
              id: "mean",
              label: "Mean Score",
              visible: showMeanCol,
              onToggle: () => setShowMeanCol((p) => !p),
            },
            {
              id: "pass",
              label: "Pass Rate",
              visible: showPassCol,
              onToggle: () => setShowPassCol((p) => !p),
            },
          ]}
        />
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="Examination"
                  active={sortField === "title"}
                  direction={sortDir}
                  onSort={() => toggleSort("title")}
                />
                <TableHead>Course</TableHead>
                <TableHead>Status</TableHead>
                <SortableTableHead
                  label="Attempts / Finalized / Graded"
                  active={sortField === "attemptsCount"}
                  direction={sortDir}
                  onSort={() => toggleSort("attemptsCount")}
                />
                <TableHead>Published</TableHead>
                {showMeanCol && (
                  <SortableTableHead
                    label="Mean Score"
                    active={sortField === "meanPercentage"}
                    direction={sortDir}
                    onSort={() => toggleSort("meanPercentage")}
                  />
                )}
                {showPassCol && (
                  <SortableTableHead
                    label="Pass Rate"
                    active={sortField === "passRate"}
                    direction={sortDir}
                    onSort={() => toggleSort("passRate")}
                  />
                )}
                <TableHead className="text-right">Manage</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedPerformance.map((ex) => (
                <TableRow key={ex.examId}>
                  <TableCell className="font-medium">{ex.title}</TableCell>
                  <TableCell className="font-mono text-xs">{ex.courseCode}</TableCell>
                  <TableCell>
                    <Badge variant={getExamStatusBadgeVariant(ex.status)}>{ex.status}</Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {ex.attemptsCount} / {ex.finalizedCount} / {ex.gradedCount}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {ex.publishedCount}
                  </TableCell>
                  {showMeanCol && (
                    <TableCell className="font-mono text-xs tabular-nums">
                      {ex.publishedCount > 0 ? `${ex.meanPercentage}%` : "N/A"}
                    </TableCell>
                  )}
                  {showPassCol && (
                    <TableCell className="font-mono text-xs tabular-nums">
                      {ex.publishedCount > 0 ? `${ex.passRate}%` : "N/A"}
                    </TableCell>
                  )}
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/admin/exams/${ex.examId}`}>Open</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
