import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  History,
  Receipt,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { StudentExamAttemptHistoryResponseDto } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import {
  formatAttemptStatusLabel,
  formatDateTimeShort,
  formatEligibilityStatusLabel,
  formatSubmissionReasonLabel,
  getAttemptStatusBadgeVariant,
  getEligibilityBadgeVariant,
} from "@/lib/examUi";
import { ParikshaLogo } from "@/components/ParikshaLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function StudentExamHistoryPage() {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();

  const [history, setHistory] = useState<StudentExamAttemptHistoryResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!examId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<StudentExamAttemptHistoryResponseDto>(
        `/student/exams/${examId}/attempts`,
      );
      setHistory(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load attempt history.");
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !history) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link to="/student/exams">
            <ArrowLeft className="h-4 w-4" />
            Back to Examinations
          </Link>
        </Button>
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {error ?? "Examination attempt history not found."}
        </div>
      </div>
    );
  }

  const { eligibility, retakePolicy } = history;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-1.5">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link to="/student/exams">
              <ArrowLeft className="h-4 w-4" />
              Back to Examinations
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <ParikshaLogo variant="monogram" size="xs" decorative />
            <Badge variant="outline">{history.courseCode}</Badge>
            <Badge variant={getEligibilityBadgeVariant(eligibility.status)}>
              {formatEligibilityStatusLabel(eligibility.status, eligibility.canResume)}
            </Badge>
            <Badge variant="outline">
              Attempts Used: {eligibility.attemptsUsed} / {retakePolicy.maxAttempts}
            </Badge>
            <Badge variant="outline">Remaining: {eligibility.attemptsRemaining}</Badge>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{history.examTitle}</h1>
          <p className="text-sm text-muted-foreground">
            {history.courseTitle} · Complete immutable record of your examination attempts and receipts
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {eligibility.canResume && eligibility.activeAttemptId && (
            <Button
              onClick={() =>
                navigate(`/student/exams/${history.examId}/attempt/${eligibility.activeAttemptId}`)
              }
            >
              Resume Active Attempt
            </Button>
          )}
          {eligibility.canRetake && (
            <Button variant="outline" onClick={() => navigate("/student/exams")}>
              <RotateCcw className="h-4 w-4" />
              Return to Start Retake
            </Button>
          )}
        </div>
      </div>

      {/* Authoritative Eligibility & Retake Rules Banner */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            {eligibility.retakeRestrictionReason ? (
              <ShieldAlert className="h-4 w-4 text-destructive" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-success" />
            )}
            Authoritative Attempt &amp; Retake Status
          </CardTitle>
          <CardDescription>{eligibility.eligibilityMessage}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 text-xs">
          <Badge variant="outline">
            Assessment Type: {retakePolicy.isPracticeExam ? "Practice / Multi-Attempt" : "Strict Assessment"}
          </Badge>
          <Badge variant="outline">
            Violation Auto-Submit:{" "}
            {retakePolicy.allowRetakeAfterViolation ? "Retake Permitted" : "Blocks Retakes"}
          </Badge>
          {retakePolicy.retakeCooldownMinutes > 0 && (
            <Badge variant="outline">Cooldown: {retakePolicy.retakeCooldownMinutes} min</Badge>
          )}
          {eligibility.authorizedBonusAttempts > 0 && (
            <Badge variant="success">
              Admin Retake Authorized ({eligibility.authorizedBonusAttempts} remaining)
            </Badge>
          )}
        </CardContent>
      </Card>

      {/* Attempt History Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <History className="h-5 w-5" />
            Attempt &amp; Submission History ({history.attempts.length})
          </CardTitle>
          <CardDescription>
            Every finalized attempt and submission receipt is preserved permanently and cannot be overwritten by later retakes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {history.attempts.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Clock className="mx-auto h-8 w-8 text-muted-foreground/60" />
              <p className="mt-2 font-medium">You have not started any attempts for this examination yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2.5 pr-3">Attempt</th>
                    <th className="py-2.5 pr-3">Started</th>
                    <th className="py-2.5 pr-3">Submitted</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3">Submission Reason</th>
                    <th className="py-2.5 pr-3">Answered</th>
                    <th className="py-2.5 pr-3">Violations</th>
                    <th className="py-2.5 pr-3">Receipt</th>
                    <th className="py-2.5 pr-3">Result Status</th>
                    <th className="py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {history.attempts.map((item) => (
                    <tr key={item.attemptId} className="border-b last:border-0">
                      <td className="py-3 pr-3 font-medium">
                        <div>Attempt #{item.attemptNumber}</div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <span className="text-xs text-muted-foreground">v{item.examVersion}</span>
                          {item.retakeAuthorized && (
                            <Badge variant="outline">
                              Admin Authorized
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-xs text-muted-foreground">
                        {formatDateTimeShort(item.startedAt)}
                      </td>
                      <td className="py-3 pr-3 text-xs text-muted-foreground">
                        {item.submittedAt ? formatDateTimeShort(item.submittedAt) : "Active"}
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant={getAttemptStatusBadgeVariant(item.status)}>
                          {formatAttemptStatusLabel(item.status)}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {formatSubmissionReasonLabel(item.submissionReason)}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {item.answeredCount} / {item.totalQuestions}
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs">
                        <span className={item.finalViolationCount > 0 ? "font-semibold text-destructive" : ""}>
                          {item.finalViolationCount} / {item.strikeThreshold}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs">
                        {item.receiptCode ? (
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                            {item.receiptCode}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {item.resultPublished && item.publishedResult ? (
                          <div>
                            <Badge variant={item.publishedResult.passed ? "success" : "destructive"}>
                              {item.publishedResult.obtainedMarks} / {item.publishedResult.totalMarks} (
                              {item.publishedResult.percentage}%)
                            </Badge>
                          </div>
                        ) : (
                          <Badge variant="outline">Pending Publication</Badge>
                        )}
                      </td>
                      <td className="py-3">
                        {item.receiptCode ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              navigate(`/student/exams/${history.examId}/attempt/${item.attemptId}`)
                            }
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            View Receipt
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() =>
                              navigate(`/student/exams/${history.examId}/attempt/${item.attemptId}`)
                            }
                          >
                            Open Attempt
                          </Button>
                        )}
                      </td>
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
