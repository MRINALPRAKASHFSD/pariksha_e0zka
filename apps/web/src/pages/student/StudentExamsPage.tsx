import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  Lock,
  Play,
  Receipt,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  PaginatedResult,
  StudentExamAttemptDto,
  StudentExamListItemDto,
} from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { useToast } from "@/context/toast-context";
import {
  formatAttemptStatusLabel,
  formatDateTimeShort,
  formatEligibilityStatusLabel,
  formatSubmissionReasonLabel,
  getEligibilityBadgeVariant,
} from "@/lib/examUi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ContextualOnboarding } from "@/components/ContextualOnboarding";

type ExamFilter = "all" | "available" | "in_progress" | "upcoming" | "completed";

export function StudentExamsPage() {
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [data, setData] = useState<PaginatedResult<StudentExamListItemDto> | null>(null);
  const [filter, setFilter] = useState<ExamFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedStartExam, setSelectedStartExam] = useState<StudentExamListItemDto | null>(null);
  const [selectedRetakeExam, setSelectedRetakeExam] = useState<StudentExamListItemDto | null>(null);
  const [startingExamId, setStartingExamId] = useState<string | null>(null);

  const loadSeqRef = useRef(0);

  const loadExams = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: "1",
        pageSize: "50",
        filter,
      });
      if (search.trim()) params.set("search", search.trim());
      const res = await apiRequest<PaginatedResult<StudentExamListItemDto>>(
        `/student/exams?${params.toString()}`,
      );
      if (seq !== loadSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(err instanceof ApiClientError ? err.message : "Failed to load examinations.");
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [filter, search]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const handleStartExam = async (exam: StudentExamListItemDto, isRetake = false) => {
    setStartingExamId(exam.id);
    try {
      const attempt = await apiRequest<StudentExamAttemptDto>(`/student/exams/${exam.id}/start`, {
        method: "POST",
        body: JSON.stringify(isRetake ? { confirmRetake: true } : {}),
      });
      setSelectedStartExam(null);
      setSelectedRetakeExam(null);
      navigate(`/student/exams/${exam.id}/attempt/${attempt.id}`);
    } catch (err) {
      pushToast({
        title: "Unable to enter examination",
        description: err instanceof ApiClientError ? err.message : "Check exam availability.",
      });
      await loadExams();
    } finally {
      setStartingExamId(null);
    }
  };

  const handleContinueAuthorizedRetake = async (exam: StudentExamListItemDto) => {
    if (exam.requiresPreflight) {
      setSelectedRetakeExam(null);
      navigate(`/student/exams/${exam.id}/preflight?retake=1`);
      return;
    }
    await handleStartExam(exam, true);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Examinations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            View upcoming and active examinations, track attempt eligibility, and inspect your immutable submission receipts.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search student exams"
            placeholder="Search exam or course..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <ContextualOnboarding
        guideId="student-exams"
        badgeLabel="Candidate Readiness"
        title="Preparing for Proctored Examinations"
        description="Review hardware preflight requirements and submission receipt guarantees before launching an attempt."
        steps={[
          {
            title: "Complete Preflight First",
            detail: "Camera, screen share, and fullscreen checks run before the server clock begins.",
          },
          {
            title: "Server-Synced Autosave",
            detail: "Every response saves directly to PostgreSQL; avoid refreshing unnecessarily or exiting fullscreen.",
          },
          {
            title: "Immutable Receipts",
            detail: "Finalized attempts issue a permanent PRK receipt code and preserve history across retakes.",
          },
        ]}
      />

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "All"],
            ["available", "Available"],
            ["in_progress", "In Progress"],
            ["upcoming", "Upcoming"],
            ["completed", "Completed"],
          ] as Array<[ExamFilter, string]>
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={filter === key ? "default" : "outline"}
            onClick={() => setFilter(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-40 w-full" />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {data.items.map((exam) => {
            const elig = exam.eligibility;
            const isFinalizedNoRetake =
              exam.hasPreviousAttempts && !exam.canResume && !exam.canRetake;

            return (
              <Card key={exam.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{exam.courseCode}</Badge>
                    <Badge variant={getEligibilityBadgeVariant(exam.eligibilityStatus)}>
                      {formatEligibilityStatusLabel(exam.eligibilityStatus, exam.canResume)}
                    </Badge>
                    {exam.eligibilityStatus === "RETAKE_AVAILABLE" && (
                      <Badge variant="success">Retake Available</Badge>
                    )}
                    {exam.eligibilityStatus === "RETAKE_AUTHORIZED" && (
                      <Badge variant="outline">Previously Attempted</Badge>
                    )}
                    {exam.eligibilityStatus === "AUTO_SUBMITTED" && !exam.canRetake && (
                      <Badge variant="destructive">Retake Restricted</Badge>
                    )}
                    {isFinalizedNoRetake && exam.eligibilityStatus === "ALREADY_SUBMITTED" && (
                      <Badge variant="outline">COMPLETED</Badge>
                    )}
                    <Badge variant="outline">v{exam.version}</Badge>
                    {exam.isPracticeExam && <Badge variant="outline">Practice Exam</Badge>}
                    {exam.allowUnproctoredDev ? (
                      <Badge variant="warning">Dev Unproctored</Badge>
                    ) : (
                      <Badge variant="outline">Proctoring Required</Badge>
                    )}
                  </div>

                  <div>
                    <CardTitle className="text-lg">{exam.title}</CardTitle>
                    <CardDescription className="mt-1">
                      {exam.courseTitle} · {exam.questionCount} questions · {exam.totalMarks} marks
                      (Pass {exam.passingMarks})
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        Duration: {exam.durationMinutes} min
                      </span>
                      <span className="font-medium text-foreground">
                        Attempts Used: {exam.attemptsUsed} / {exam.maxAttempts}
                      </span>
                      <span>Remaining: {exam.attemptsRemaining}</span>
                    </div>
                    <div>
                      Window: {formatDateTimeShort(exam.windowStart)} →{" "}
                      {formatDateTimeShort(exam.windowEnd)}
                    </div>
                  </div>

                  {/* Previous Submission / Attempt Context Box */}
                  {exam.hasPreviousAttempts && exam.latestSubmission && !exam.canResume && (
                    <div
                      className={`space-y-1 rounded-md border px-3 py-2 text-xs ${
                        exam.latestAttemptStatus === "AUTO_SUBMITTED"
                          ? "border-destructive/40 bg-destructive/5"
                          : "bg-muted/40"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          Attempt #{exam.latestSubmission.attemptNumber}:{" "}
                          {formatAttemptStatusLabel(exam.latestSubmission.status)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-xs">
                          <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                          {exam.latestSubmission.receiptCode}
                        </span>
                      </div>
                      <div className="text-muted-foreground">
                        Reason: <strong>{formatSubmissionReasonLabel(exam.latestSubmission.reason)}</strong>{" "}
                        · Submitted {formatDateTimeShort(exam.latestSubmission.submittedAt)}
                        {exam.latestSubmission.finalViolationCount > 0 && (
                          <span className="ml-1 font-medium text-destructive">
                            · Violations recorded: {exam.latestSubmission.finalViolationCount}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Eligibility / Restriction Message */}
                  {(exam.retakeRestrictionReason || exam.eligibilityMessage) && (
                    <div
                      className={`rounded-md border px-3 py-2 text-xs ${
                        exam.retakeRestrictionReason && isFinalizedNoRetake
                          ? "border-warning-border bg-warning-subtle text-warning-foreground"
                          : exam.eligibilityStatus === "RETAKE_AUTHORIZED"
                            ? "border-success-border bg-success-subtle text-success-foreground"
                            : "bg-muted/40 text-muted-foreground"
                      }`}
                    >
                      <span className="flex items-start gap-1.5">
                        {exam.retakeRestrictionReason && isFinalizedNoRetake ? (
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                        ) : exam.eligibilityStatus === "RETAKE_AUTHORIZED" ? (
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                        ) : null}
                        <span>{exam.retakeRestrictionReason ?? exam.eligibilityMessage}</span>
                      </span>
                    </div>
                  )}

                  {/* Primary & Historical Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {exam.canResume && exam.activeAttemptId ? (
                        <Button
                          onClick={() =>
                            navigate(`/student/exams/${exam.id}/attempt/${exam.activeAttemptId}`)
                          }
                        >
                          <Play className="h-4 w-4" />
                          Resume Examination
                        </Button>
                      ) : exam.canRetake && exam.hasPreviousAttempts ? (
                        <Button
                          variant={exam.eligibilityStatus === "RETAKE_AUTHORIZED" ? "default" : "outline"}
                          onClick={() => setSelectedRetakeExam(exam)}
                        >
                          <RotateCcw className="h-4 w-4" />
                          Retake Examination
                        </Button>
                      ) : exam.canStart && !exam.hasPreviousAttempts && exam.requiresPreflight ? (
                        <Button onClick={() => navigate(`/student/exams/${exam.id}/preflight`)}>
                          <Play className="h-4 w-4" />
                          Verify &amp; Start
                        </Button>
                      ) : exam.canStart && !exam.hasPreviousAttempts ? (
                        <Button onClick={() => setSelectedStartExam(exam)}>
                          <Play className="h-4 w-4" />
                          Start Examination
                        </Button>
                      ) : (
                        <Button variant="outline" disabled>
                          <Lock className="h-4 w-4" />
                          {exam.hasPreviousAttempts ? "Start Disabled" : "Unavailable"}
                        </Button>
                      )}

                      {exam.latestSubmission && !exam.canResume && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            navigate(
                              `/student/exams/${exam.id}/attempt/${exam.latestSubmission!.attemptId}`,
                            )
                          }
                        >
                          <Receipt className="h-4 w-4" />
                          View Submission Receipt
                        </Button>
                      )}
                    </div>

                    {exam.hasPreviousAttempts && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/student/exams/${exam.id}/history`)}
                      >
                        <History className="h-4 w-4" />
                        Attempt History ({elig.attemptsUsed})
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ClipboardCheck className="h-10 w-10 text-muted-foreground/60" />
            <p className="mt-3 text-base font-medium">No examinations found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Examinations for your actively enrolled courses will appear here once scheduled by administration.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Fresh Unproctored Start Dialog */}
      <Dialog
        open={selectedStartExam !== null}
        onOpenChange={(open) => !open && setSelectedStartExam(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selectedStartExam?.title}</DialogTitle>
            <DialogDescription>
              Review rules and server-timed policy before starting your examination attempt.
            </DialogDescription>
          </DialogHeader>

          {selectedStartExam && (
            <div className="space-y-4 text-sm">
              <div className="rounded-md border border-warning-border bg-warning-subtle p-3 text-xs text-warning-foreground">
                <strong>Delivery Mode:</strong> {selectedStartExam.preflight.bannerLabel}
              </div>

              <ul className="space-y-1 text-xs text-muted-foreground">
                <li>• Duration: {selectedStartExam.durationMinutes} minutes (capped at window close)</li>
                <li>
                  • Questions: {selectedStartExam.questionCount} ({selectedStartExam.totalMarks} marks)
                </li>
                <li>
                  • Attempts used: {selectedStartExam.attemptsUsed} of {selectedStartExam.maxAttempts}
                </li>
                <li>• Answers autosave directly to the server; no browser localStorage is used.</li>
              </ul>

              {selectedStartExam.instructions && (
                <div className="rounded-md border bg-muted/40 p-3 text-xs">
                  <p className="font-semibold">Instructor Instructions</p>
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                    {selectedStartExam.instructions}
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setSelectedStartExam(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={startingExamId === selectedStartExam.id}
                  onClick={() => void handleStartExam(selectedStartExam, false)}
                >
                  {startingExamId === selectedStartExam.id ? "Starting..." : "Begin Attempt Now"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Mandatory Retake Confirmation Dialog */}
      <Dialog
        open={selectedRetakeExam !== null}
        onOpenChange={(open) => !open && setSelectedRetakeExam(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              You have already attempted this examination.
            </DialogTitle>
            <DialogDescription>
              Confirm your previous attempt record and applicable retake rules before creating a new examination attempt.
            </DialogDescription>
          </DialogHeader>

          {selectedRetakeExam && (
            <div className="space-y-4 text-sm">
              <div className="grid gap-2 rounded-md border bg-muted/40 p-3 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Previous Attempt:</span>{" "}
                  <strong>#{selectedRetakeExam.eligibility.latestAttemptNumber ?? 1}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Previous Status:</span>{" "}
                  <strong>
                    {formatAttemptStatusLabel(selectedRetakeExam.eligibility.latestAttemptStatus)}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Previous Reason:</span>{" "}
                  <strong>
                    {formatSubmissionReasonLabel(
                      selectedRetakeExam.eligibility.latestSubmissionReason,
                    )}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Submission Date:</span>{" "}
                  <strong>
                    {formatDateTimeShort(selectedRetakeExam.eligibility.latestSubmittedAt)}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Attempts Consumed:</span>{" "}
                  <strong>{selectedRetakeExam.attemptsUsed}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Remaining Attempts:</span>{" "}
                  <strong>{selectedRetakeExam.attemptsRemaining}</strong>
                </div>
                {selectedRetakeExam.eligibility.latestReceiptCode && (
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground">Previous Receipt:</span>{" "}
                    <strong className="font-mono">
                      {selectedRetakeExam.eligibility.latestReceiptCode}
                    </strong>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 rounded-md border border-warning-border bg-warning-subtle p-3 text-xs text-warning-foreground">
                <p className="font-semibold text-foreground">Applicable Examination &amp; Immutability Rules</p>
                <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                  <li>
                    Your previous submission, saved answers, receipt, and integrity logs remain{" "}
                    <strong className="text-foreground">permanently immutable</strong> and will not be overwritten.
                  </li>
                  <li>
                    Proceeding will initiate{" "}
                    <strong className="text-foreground">
                      Attempt #{selectedRetakeExam.attemptsUsed + 1}
                    </strong>{" "}
                    ({selectedRetakeExam.durationMinutes} min,{" "}
                    {selectedRetakeExam.requiresPreflight
                      ? `mandatory camera/screen/fullscreen preflight & ${selectedRetakeExam.preflight.requirements.violationThreshold}-strike monitoring required`
                      : "server-timed delivery"}
                    ).
                  </li>
                </ul>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setSelectedRetakeExam(null)}>
                  Cancel
                </Button>
                {selectedRetakeExam.latestSubmission && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const target = selectedRetakeExam.latestSubmission!;
                      const exId = selectedRetakeExam.id;
                      setSelectedRetakeExam(null);
                      navigate(`/student/exams/${exId}/attempt/${target.attemptId}`);
                    }}
                  >
                    <Receipt className="h-4 w-4" />
                    View Previous Submission
                  </Button>
                )}
                <Button
                  disabled={startingExamId === selectedRetakeExam.id}
                  onClick={() => void handleContinueAuthorizedRetake(selectedRetakeExam)}
                >
                  {startingExamId === selectedRetakeExam.id
                    ? "Starting..."
                    : "Continue to Authorized Retake"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
