import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ExamAnalyticsDto, SubmissionReason } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { formatQuestionTypeLabel, formatSubmissionReasonLabel } from "@/lib/examUi";
import { useToast } from "@/context/toast-context";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface ExamAnalyticsPanelProps {
  examId: string;
  rolePrefix: "teacher" | "admin";
}

export function ExamAnalyticsPanel({ examId, rolePrefix }: ExamAnalyticsPanelProps) {
  const { pushToast } = useToast();
  const [analytics, setAnalytics] = useState<ExamAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ExamAnalyticsDto>(`/${rolePrefix}/exams/${examId}/analytics`);
      setAnalytics(data);
    } catch (error) {
      pushToast({
        title: "Failed to load examination analytics",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setLoading(false);
    }
  }, [examId, pushToast, rolePrefix]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !analytics) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!analytics) {
    return null;
  }

  const hasPublished = analytics.publishedResultsCount > 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Mean / Median Score (Published)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {hasPublished
                ? `${analytics.meanPercentage.toFixed(1)}% / ${analytics.medianPercentage.toFixed(1)}%`
                : "N/A"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {analytics.officialResultsCount} evaluated result(s) from {analytics.enrolledStudentsCount}{" "}
            enrolled
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pass Rate (Published)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {hasPublished ? `${analytics.passRate.toFixed(1)}%` : "N/A"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {hasPublished
              ? `${analytics.passCount} passed • ${analytics.failCount} failed`
              : "Awaiting official result publication"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Score Range / Highest</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {hasPublished
                ? `${analytics.lowestPercentage.toFixed(1)}% – ${analytics.highestPercentage.toFixed(1)}%`
                : "N/A"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Passing threshold: {analytics.passingMarks} / {analytics.totalMarks}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Finalized Attempts</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{analytics.finalizedAttemptsCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {analytics.officialResultsCount} graded/evaluated • {analytics.publishedResultsCount}{" "}
            published to students
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base">Score Distribution (Published Results)</CardTitle>
            <CardDescription>
              Percentage bands across published candidate results stored in PostgreSQL.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!hasPublished ? (
              <div className="flex min-h-[10rem] flex-col items-center justify-center rounded-md border border-dashed px-4 py-8 text-center">
                <p className="text-sm font-medium text-foreground">No published results yet</p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  The score distribution chart populates once official examination results are published.
                </p>
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.scoreDistribution}>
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
                    <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">Submission Finalization Reasons</CardTitle>
            <CardDescription>
              Breakdown of manual, timer-expired, and violation-triggered submissions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {analytics.submissionReasons.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No finalized submissions yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {analytics.submissionReasons.map((item) => (
                  <div
                    key={item.reason}
                    className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                  >
                    <span>{formatSubmissionReasonLabel(item.reason as SubmissionReason)}</span>
                    <Badge variant="outline">{item.count}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Question-Level Item Analysis</CardTitle>
          <CardDescription>
            Average awarded marks and accuracy rate per question across finalized attempts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {analytics.questionAnalytics.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No question analytics available yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Question</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Responses</th>
                    <th className="py-2 pr-3">Avg Marks</th>
                    <th className="py-2">Full-Credit Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.questionAnalytics.map((q) => (
                    <tr key={q.questionId} className="border-b last:border-0">
                      <td className="py-2.5 pr-3 font-medium">Q{q.orderIndex}</td>
                      <td className="py-2.5 pr-3 max-w-md truncate">{q.prompt}</td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="outline">{formatQuestionTypeLabel(q.type)}</Badge>
                      </td>
                      <td className="py-2.5 pr-3">{q.responsesCount}</td>
                      <td className="py-2.5 pr-3">
                        {q.averageMarks.toFixed(2)} / {q.maxMarks}
                      </td>
                      <td className="py-2.5 font-medium">{q.correctRate.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
