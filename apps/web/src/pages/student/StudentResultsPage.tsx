import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  GraduationCap,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { StudentResultsDashboardDto } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { useToast } from "@/context/toast-context";
import { formatDateTimeShort } from "@/lib/examUi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function StudentResultsPage() {
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [data, setData] = useState<StudentResultsDashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadResults = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<StudentResultsDashboardDto>("/student/results");
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load examination results.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  const handleDownloadMarksheet = async (examId: string, examTitle: string) => {
    try {
      const response = await fetch(`/api/v1/student/results/${examId}/marksheet.pdf`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `marksheet-${examTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      pushToast({ title: "Could not download marksheet PDF" });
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
      <div className="mx-auto max-w-4xl rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        {error ?? "Unable to load examination results."}
      </div>
    );
  }

  const { analytics, results } = data;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Exam Results &amp; Performance</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          View officially published examination scores, detailed question scorecards, and downloadable PDF marksheets. Unpublished grades remain hidden until released by faculty or administration.
        </p>
      </div>

      {/* Performance Analytics Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <GraduationCap className="h-3.5 w-3.5" />
              Published Exams
            </CardDescription>
            <CardTitle className="text-2xl">{analytics.publishedExamsCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <TrendingUp className="h-3.5 w-3.5" />
              Average Percentage
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {analytics.publishedExamsCount > 0 ? `${analytics.averagePercentage}%` : "N/A"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Pass Rate
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {analytics.publishedExamsCount > 0
                ? `${analytics.passRate}% (${analytics.passedCount}/${analytics.publishedExamsCount})`
                : "N/A"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Award className="h-3.5 w-3.5 text-amber-600" />
              Highest Score
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {analytics.publishedExamsCount > 0 ? `${analytics.highestPercentage}%` : "N/A"}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Trend & Course Breakdown */}
      {analytics.trend.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="h-4 w-4" />
                Published Examination Score Trend
              </CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.trend}>
                  <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" opacity={0.65} />
                  <XAxis
                    dataKey="courseCode"
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    axisLine={{ stroke: "hsl(var(--border))" }}
                    tickLine={{ stroke: "hsl(var(--border))" }}
                  />
                  <YAxis
                    domain={[0, 100]}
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
                  <Bar dataKey="percentage" name="Score (%)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="text-base">Performance by Course</CardTitle>
              <CardDescription>Aggregated across published results</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {analytics.byCourse.map((c) => (
                <div
                  key={c.courseCode}
                  className="flex items-center justify-between rounded-md border p-3 text-sm"
                >
                  <div>
                    <div className="font-medium">
                      {c.courseCode} — {c.courseTitle}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {c.examsCount} exam(s) · {c.passedCount} passed
                    </div>
                  </div>
                  <Badge variant="outline" className="font-mono">
                    {c.averagePercentage}%
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Published Results List */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Published Examination Results ({results.length})</CardTitle>
          <CardDescription>
            Official scores calculated according to each examination&apos;s institutional result-selection policy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <GraduationCap className="mx-auto h-10 w-10 text-muted-foreground/60" />
              <p className="mt-3 font-medium">No published examination results yet</p>
              <p className="mt-1">
                Once your instructor or administrator publishes results for a completed examination, your scorecard and PDF marksheet will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((item) => (
                <div
                  key={item.resultId}
                  className="flex flex-col justify-between gap-4 rounded-lg border p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{item.courseCode}</Badge>
                      <Badge variant={item.passed ? "success" : "destructive"}>
                        {item.passed ? "PASSED" : "NOT PASSED"}
                      </Badge>
                      <Badge variant="outline">Official Attempt #{item.attemptNumber}</Badge>
                      <Badge variant="outline">{item.selectionPolicy.replace(/_/g, " ")}</Badge>
                    </div>
                    <p className="text-base font-semibold">{item.examTitle}</p>
                    <p className="text-xs text-muted-foreground">
                      Score:{" "}
                      <strong className="text-foreground">
                        {item.obtainedMarks} / {item.totalMarks} ({item.percentage}%)
                      </strong>{" "}
                      · Passing: {item.passingMarks} · Published: {formatDateTimeShort(item.publishedAt)}
                      {item.receiptCode ? ` · Receipt: ${item.receiptCode}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleDownloadMarksheet(item.examId, item.examTitle)}
                    >
                      <Download className="h-4 w-4" />
                      Marksheet PDF
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => navigate(`/student/results/${item.examId}`)}
                    >
                      <Eye className="h-4 w-4" />
                      View Scorecard
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
