import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Download, ShieldCheck, XCircle } from "lucide-react";
import type { StudentPublishedResultDetailDto } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { useToast } from "@/context/toast-context";
import {
  formatAttemptStatusLabel,
  formatDateTimeShort,
  formatQuestionTypeLabel,
  formatSubmissionReasonLabel,
} from "@/lib/examUi";
import { ParikshaLogo } from "@/components/ParikshaLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function StudentResultDetailPage() {
  const { examId } = useParams<{ examId: string }>();
  const { pushToast } = useToast();

  const [detail, setDetail] = useState<StudentPublishedResultDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!examId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<StudentPublishedResultDetailDto>(`/student/results/${examId}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load scorecard.");
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleDownloadPdf = async () => {
    if (!detail) return;
    try {
      const response = await fetch(`/api/v1/student/results/${detail.result.examId}/marksheet.pdf`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `marksheet-${detail.result.examId}.pdf`;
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
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link to="/student/results">
            <ArrowLeft className="h-4 w-4" />
            Back to Exam Results
          </Link>
        </Button>
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {error ?? "Result scorecard not available."}
        </div>
      </div>
    );
  }

  const { result, attemptHistory, questions } = detail;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-1.5">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link to="/student/results">
              <ArrowLeft className="h-4 w-4" />
              Back to Exam Results
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <ParikshaLogo variant="monogram" size="xs" decorative />
            <Badge variant="outline">{result.courseCode}</Badge>
            <Badge variant={result.passed ? "success" : "destructive"}>
              {result.passed ? "PASSED" : "NOT PASSED"}
            </Badge>
            <Badge variant="outline">Official Attempt #{result.attemptNumber}</Badge>
            <Badge variant="outline">{result.selectionPolicy.replace(/_/g, " ")}</Badge>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{result.examTitle}</h1>
          <p className="text-sm text-muted-foreground">
            {result.courseTitle} · Published {formatDateTimeShort(result.publishedAt)}
            {result.receiptCode ? ` · Receipt: ${result.receiptCode}` : ""}
          </p>
        </div>

        <Button onClick={() => void handleDownloadPdf()}>
          <Download className="h-4 w-4" />
          Download Marksheet (PDF)
        </Button>
      </div>

      {/* Official Score Summary */}
      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Total Score</CardDescription>
            <CardTitle className="text-2xl">
              {result.obtainedMarks} / {result.totalMarks}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Percentage</CardDescription>
            <CardTitle className="text-2xl">{result.percentage}%</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Auto-Graded Marks</CardDescription>
            <CardTitle className="text-2xl">{result.autoGradedMarks}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Subjective / Manual Marks</CardDescription>
            <CardTitle className="text-2xl">{result.manualGradedMarks}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {result.remarks && (
        <div className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-sm">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div>
            <strong>Publication Remarks:</strong> {result.remarks}
          </div>
        </div>
      )}

      {/* Multi-Attempt Comparison */}
      {attemptHistory.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Attempt Score Comparison</CardTitle>
            <CardDescription>
              All finalized attempts remain preserved separately. Official result selection policy:{" "}
              <strong>{result.selectionPolicy.replace(/_/g, " ")}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Attempt</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Submission Reason</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Receipt</th>
                  <th className="py-2">Official</th>
                </tr>
              </thead>
              <tbody>
                {attemptHistory.map((att) => (
                  <tr key={att.attemptId} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">#{att.attemptNumber}</td>
                    <td className="py-2 pr-3 text-xs">{formatAttemptStatusLabel(att.status)}</td>
                    <td className="py-2 pr-3 text-xs">
                      {formatSubmissionReasonLabel(att.submissionReason)}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">
                      {att.obtainedMarks} ({att.percentage}%)
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">{att.receiptCode ?? "—"}</td>
                    <td className="py-2">
                      {att.isOfficialAttempt ? (
                        <Badge variant="success">Official</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Archived</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Question-by-Question Scorecard */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Question-by-Question Scorecard</CardTitle>
          <CardDescription>
            {result.allowReview
              ? "Review your recorded responses, awarded marks, feedback, and answer explanations."
              : "Review your recorded responses, awarded marks, and instructor feedback."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {questions.map((q) => (
            <div key={q.questionId} className="space-y-3 rounded-md border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">Q{q.orderIndex}</Badge>
                  <Badge variant="default">{formatQuestionTypeLabel(q.type)}</Badge>
                  <Badge variant="outline">
                    {q.isAutoGraded ? "Auto-Graded" : "Instructor Graded"}
                  </Badge>
                </div>
                <Badge
                  variant={
                    q.awardedMarks >= q.maxMarks
                      ? "success"
                      : q.awardedMarks > 0
                        ? "warning"
                        : "destructive"
                  }
                >
                  {q.awardedMarks} / {q.maxMarks} marks
                </Badge>
              </div>

              <p className="text-sm font-medium whitespace-pre-wrap">{q.prompt}</p>

              {q.options.length > 0 ? (
                <ul className="space-y-1.5 text-xs">
                  {q.options.map((opt) => {
                    const selected = q.selectedOptionIds.includes(opt.id);
                    return (
                      <li
                        key={opt.id}
                        className={`flex items-center justify-between rounded border px-3 py-1.5 ${
                          opt.isCorrect
                            ? "border-success-border bg-success-subtle text-success-foreground"
                            : selected
                              ? "border-destructive-border bg-destructive-subtle text-destructive-subtle-foreground"
                              : ""
                        }`}
                      >
                        <span>
                          <strong>{opt.label}.</strong> {opt.text}
                        </span>
                        <span className="flex items-center gap-2">
                          {selected && <Badge variant="outline">Your Selection</Badge>}
                          {opt.isCorrect === true && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                          )}
                          {opt.isCorrect === false && selected && (
                            <XCircle className="h-3.5 w-3.5 text-destructive" />
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="rounded-md border bg-muted/30 p-3 text-xs">
                  <p className="font-semibold text-muted-foreground">Your Response:</p>
                  <p className="mt-1 whitespace-pre-wrap">
                    {q.textAnswer && q.textAnswer.trim() ? q.textAnswer : "No response submitted."}
                  </p>
                </div>
              )}

              {q.feedback && (
                <div className="rounded-md border border-primary/20 bg-primary/5 p-2.5 text-xs">
                  <strong>Feedback:</strong> {q.feedback}
                </div>
              )}

              {q.explanation && (
                <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                  <strong>Explanation:</strong> {q.explanation}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
