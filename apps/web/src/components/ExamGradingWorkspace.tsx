import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  RefreshCw,
  Send,
  SlidersHorizontal,
} from "lucide-react";
import {
  OfficialResultPolicy,
  type ExamGradingOverviewDto,
  type TeacherAttemptGradingDetailDto,
} from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { formatDateTimeShort, formatQuestionTypeLabel, formatSubmissionReasonLabel } from "@/lib/examUi";
import { useToast } from "@/context/toast-context";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ContextualOnboarding } from "@/components/ContextualOnboarding";

interface ExamGradingWorkspaceProps {
  examId: string;
  rolePrefix: "teacher" | "admin";
  onExamMutated?: () => Promise<void> | void;
}

const POLICY_LABELS: Record<OfficialResultPolicy, string> = {
  [OfficialResultPolicy.HIGHEST_SCORE]: "Highest Score Attempt",
  [OfficialResultPolicy.LATEST_ATTEMPT]: "Latest Finalized Attempt",
  [OfficialResultPolicy.FIRST_ATTEMPT]: "First Finalized Attempt",
  [OfficialResultPolicy.AVERAGE_SCORE]: "Average Across Attempts",
};

interface QuestionDraft {
  awardedMarks: string;
  feedback: string;
  reason: string;
}

export function ExamGradingWorkspace({
  examId,
  rolePrefix,
  onExamMutated,
}: ExamGradingWorkspaceProps) {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<ExamGradingOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);

  const [policySelection, setPolicySelection] = useState<OfficialResultPolicy>(
    OfficialResultPolicy.HIGHEST_SCORE,
  );
  const [partialCreditEnabled, setPartialCreditEnabled] = useState(true);
  const [negativeMarkingEnabled, setNegativeMarkingEnabled] = useState(true);
  const [publishRemarks, setPublishRemarks] = useState("");
  const [allowIncompletePublish, setAllowIncompletePublish] = useState(false);
  const [provisionalReason, setProvisionalReason] = useState("");

  const [selectedAttemptDetail, setSelectedAttemptDetail] =
    useState<TeacherAttemptGradingDetailDto | null>(null);
  const [loadingAttempt, setLoadingAttempt] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, QuestionDraft>>({});
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ExamGradingOverviewDto>(`/${rolePrefix}/exams/${examId}/grading`);
      setOverview(data);
      setPolicySelection(data.gradingPolicy.resultSelectionPolicy);
      setPartialCreditEnabled(data.gradingPolicy.partialCreditEnabled);
      setNegativeMarkingEnabled(data.gradingPolicy.negativeMarkingEnabled);
    } catch (error) {
      pushToast({
        title: "Failed to load grading overview",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setLoading(false);
    }
  }, [examId, pushToast, rolePrefix]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const openAttemptGrading = async (attemptId: string) => {
    setLoadingAttempt(true);
    try {
      const detail = await apiRequest<TeacherAttemptGradingDetailDto>(
        `/${rolePrefix}/exams/${examId}/attempts/${attemptId}/grading`,
      );
      setSelectedAttemptDetail(detail);
      const nextDrafts: Record<string, QuestionDraft> = {};
      for (const q of detail.questions) {
        nextDrafts[q.questionId] = {
          awardedMarks: q.awardedMarks !== null ? String(q.awardedMarks) : "0",
          feedback: q.feedback ?? "",
          reason: "",
        };
      }
      setDrafts(nextDrafts);
    } catch (error) {
      pushToast({
        title: "Failed to load attempt grading details",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setLoadingAttempt(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      await apiRequest(`/${rolePrefix}/exams/${examId}/grading-policy`, {
        method: "PATCH",
        body: JSON.stringify({
          resultSelectionPolicy: policySelection,
          partialCreditEnabled,
          negativeMarkingEnabled,
        }),
      });
      pushToast({ title: "Grading policy updated and official results recalculated" });
      await loadOverview();
      await onExamMutated?.();
    } catch (error) {
      pushToast({
        title: "Failed to update grading policy",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRecalculate = async () => {
    setBusyAction(true);
    try {
      await apiRequest(`/${rolePrefix}/exams/${examId}/results/recalculate`, {
        method: "POST",
      });
      pushToast({ title: "All finalized attempts re-evaluated and official results updated" });
      await loadOverview();
      await onExamMutated?.();
    } catch (error) {
      pushToast({
        title: "Failed to recalculate results",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handlePublish = async () => {
    if (allowIncompletePublish && provisionalReason.trim().length < 8) {
      pushToast({
        title: "Provisional release reason required",
        description: "Provide at least 8 characters documenting why incomplete results are being released.",
      });
      return;
    }
    setBusyAction(true);
    try {
      await apiRequest(`/${rolePrefix}/exams/${examId}/results/publish`, {
        method: "POST",
        body: JSON.stringify({
          remarks: publishRemarks.trim() || undefined,
          allowIncomplete: rolePrefix === "admin" ? allowIncompletePublish : false,
          provisionalReason:
            rolePrefix === "admin" && allowIncompletePublish ? provisionalReason.trim() : undefined,
        }),
      });
      pushToast({
        title:
          rolePrefix === "admin" && allowIncompletePublish
            ? "Provisional examination results published and audited"
            : "Examination results published to students",
      });
      setPublishRemarks("");
      setAllowIncompletePublish(false);
      setProvisionalReason("");
      await loadOverview();
      await onExamMutated?.();
    } catch (error) {
      pushToast({
        title: "Failed to publish results",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleUnpublish = async () => {
    setBusyAction(true);
    try {
      await apiRequest(`/${rolePrefix}/exams/${examId}/results/unpublish`, {
        method: "POST",
      });
      pushToast({ title: "Examination results unpublished" });
      await loadOverview();
      await onExamMutated?.();
    } catch (error) {
      pushToast({
        title: "Failed to unpublish results",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveQuestionGrade = async (questionId: string) => {
    if (!selectedAttemptDetail) return;
    const draft = drafts[questionId];
    if (!draft) return;

    const marks = Number(draft.awardedMarks);
    if (!Number.isFinite(marks)) {
      pushToast({ title: "Enter a valid numeric mark value" });
      return;
    }

    setSavingQuestionId(questionId);
    try {
      const updated = await apiRequest<TeacherAttemptGradingDetailDto>(
        `/${rolePrefix}/exams/${examId}/attempts/${selectedAttemptDetail.attemptId}/grades/${questionId}`,
        {
          method: "PUT",
          body: JSON.stringify({
            awardedMarks: marks,
            feedback: draft.feedback.trim() || null,
            reason: draft.reason.trim() || "Instructor evaluation update",
          }),
        },
      );
      setSelectedAttemptDetail(updated);
      const nextDrafts: Record<string, QuestionDraft> = {};
      for (const q of updated.questions) {
        nextDrafts[q.questionId] = {
          awardedMarks: q.awardedMarks !== null ? String(q.awardedMarks) : "0",
          feedback: q.feedback ?? "",
          reason: "",
        };
      }
      setDrafts(nextDrafts);
      pushToast({ title: "Question grade saved with revision history" });
      await loadOverview();
    } catch (error) {
      pushToast({
        title: "Failed to save question grade",
        description: error instanceof ApiClientError ? error.message : "Unexpected error.",
      });
    } finally {
      setSavingQuestionId(null);
    }
  };

  const triggerExport = (format: "csv" | "pdf") => {
    window.open(`/api/v1/${rolePrefix}/exams/${examId}/results/export?format=${format}`, "_blank");
  };

  if (loading && !overview) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!overview) {
    return null;
  }

  return (
    <div className="space-y-6">
      <ContextualOnboarding
        guideId="teacher-grading"
        badgeLabel="Evaluation & Release"
        title="Subjective Evaluation &amp; Official Result Publication"
        description="Objective items score automatically from frozen snapshots; subjective answers require manual marks before student release."
        steps={[
          {
            title: "Review Attempt Responses",
            detail: "Click any attempt chip below to inspect student answers, allocate marks, and leave rubric feedback.",
          },
          {
            title: "Audit Grade Revisions",
            detail: "Every mark adjustment appends an immutable entry to the grading revision history.",
          },
          {
            title: "Publish Official Scorecards",
            detail: "Once pending subjective items reach zero, publish results to unlock student scorecards and PDFs.",
          },
        ]}
      />
      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Students Evaluated</CardDescription>
            <CardTitle className="text-2xl">{overview.summary.totalStudentsWithAttempts}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {overview.summary.finalizedAttemptsCount} finalized attempt(s)
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Subjective Review</CardDescription>
            <CardTitle className="text-2xl">
              {overview.summary.pendingSubjectiveGradingCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {overview.summary.pendingSubjectiveGradingCount > 0
              ? "Complete subjective grading before publishing"
              : "All subjective answers evaluated"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Mean Official Score</CardDescription>
            <CardTitle className="text-2xl">
              {overview.summary.averagePercentage.toFixed(1)}%
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Pass rate: {overview.summary.passRate.toFixed(1)}% (Pass: {overview.passingMarks}/
            {overview.totalMarks})
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Publication Status</CardDescription>
            <CardTitle className="text-lg">
              {overview.resultsPublishedAt ? (
                <Badge variant="success">Published</Badge>
              ) : (
                <Badge variant="outline">Draft / Unpublished</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {overview.resultsPublishedAt
              ? `Published ${formatDateTimeShort(overview.resultsPublishedAt)}`
              : `${overview.summary.publishedResultsCount} published student result(s)`}
          </CardContent>
        </Card>
      </div>

      {/* Policy & Publication Controls */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Grading &amp; Official Result Policy
            </CardTitle>
            <CardDescription>
              Configure multiple-attempt result selection, partial credit for multiple-select items, and negative marking. Historical submissions are never overwritten.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSavePolicy(e)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="grading-policy-select">Official Result Selection Policy</Label>
                <select
                  id="grading-policy-select"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={policySelection}
                  onChange={(e) => setPolicySelection(e.target.value as OfficialResultPolicy)}
                >
                  {Object.entries(POLICY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={partialCreditEnabled}
                    onChange={(e) => setPartialCreditEnabled(e.target.checked)}
                  />
                  Enable proportional partial credit on multiple-select questions
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={negativeMarkingEnabled}
                    onChange={(e) => setNegativeMarkingEnabled(e.target.checked)}
                  />
                  Apply question negative marking for incorrect objective responses
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={busyAction}>
                  Save Grading Policy
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyAction}
                  onClick={() => void handleRecalculate()}
                >
                  <RefreshCw className="h-4 w-4" />
                  Recalculate All Results
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Send className="h-4 w-4 text-primary" />
              Result Publication &amp; Official Exports
            </CardTitle>
            <CardDescription>
              Authorized publication reveals official scores and scorecards to students. Export institutional marksheets as sanitized CSV or PDF.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="publish-remarks">Optional Publication Remarks</Label>
              <Input
                id="publish-remarks"
                placeholder="e.g. Final moderated grades released for CS405"
                value={publishRemarks}
                onChange={(e) => setPublishRemarks(e.target.value)}
              />
            </div>

            {overview.summary.pendingSubjectiveGradingCount > 0 && rolePrefix === "teacher" && (
              <div className="rounded-md border border-warning-border bg-warning-subtle p-2.5 text-xs text-warning-foreground">
                Complete the remaining {overview.summary.pendingSubjectiveGradingCount} subjective
                response(s) before publishing official results. Exceptional provisional release with
                ungraded subjective items requires administrator authorization.
              </div>
            )}

            {overview.summary.pendingSubjectiveGradingCount > 0 && rolePrefix === "admin" && (
              <div className="space-y-2 rounded-md border border-warning-border bg-warning-subtle p-3 text-xs text-warning-foreground">
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={allowIncompletePublish}
                    onChange={(e) => setAllowIncompletePublish(e.target.checked)}
                  />
                  <span>
                    Admin Provisional Release: authorize publishing despite{" "}
                    {overview.summary.pendingSubjectiveGradingCount} pending subjective answer(s).
                  </span>
                </label>
                {allowIncompletePublish && (
                  <div className="space-y-1">
                    <Label htmlFor="provisional-reason" className="text-xs">
                      Mandatory Provisional Authorization Reason
                    </Label>
                    <Input
                      id="provisional-reason"
                      placeholder="e.g. Senate-approved interim objective score release pending external review"
                      value={provisionalReason}
                      onChange={(e) => setProvisionalReason(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={busyAction || overview.summary.finalizedAttemptsCount === 0}
                onClick={() => void handlePublish()}
              >
                <CheckCircle2 className="h-4 w-4" />
                {overview.resultsPublishedAt ? "Re-publish Results" : "Publish Results"}
              </Button>
              {overview.resultsPublishedAt && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyAction}
                  onClick={() => void handleUnpublish()}
                >
                  <Lock className="h-4 w-4" />
                  Unpublish
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => triggerExport("csv")}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Export CSV
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => triggerExport("pdf")}
              >
                <FileText className="h-4 w-4" />
                Export PDF
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              Academic grading is strictly separated from proctoring observations. Integrity strike counts are shown for context and never automatically zero academic scores.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Student Grading Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Candidate Grades &amp; Attempt Evaluations</CardTitle>
          <CardDescription>
            Review auto-graded objective scores, evaluate subjective answers, and inspect grading revision history per attempt.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {overview.students.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No student attempts recorded for this examination yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Candidate</th>
                    <th className="py-2 pr-3">Official Attempt</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Pending Subjective</th>
                    <th className="py-2 pr-3">Integrity</th>
                    <th className="py-2">Evaluate Attempts</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.students.map((row) => (
                    <tr key={row.studentId} className="border-b last:border-0 align-top">
                      <td className="py-3 pr-3">
                        <div className="font-medium">{row.studentName}</div>
                        <div className="text-xs text-muted-foreground">{row.studentEmail}</div>
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {row.officialAttemptNumber ? (
                          <div>
                            <span className="font-medium">Attempt #{row.officialAttemptNumber}</span>
                            {row.officialReceiptCode && (
                              <div className="font-mono text-muted-foreground">
                                {row.officialReceiptCode}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">No finalized attempt</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 font-medium">
                        {row.obtainedMarks.toFixed(2)} / {row.totalMarks}
                        <div className="text-xs text-muted-foreground">
                          {row.percentage.toFixed(1)}%
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-col gap-1">
                          <Badge variant={row.passed ? "success" : "destructive"}>
                            {row.passed ? "PASS" : "FAIL"}
                          </Badge>
                          <Badge variant={row.isPublished ? "default" : "outline"}>
                            {row.isPublished ? "Published" : "Unpublished"}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        {row.pendingSubjectiveCount > 0 ? (
                          <Badge variant="warning">{row.pendingSubjectiveCount} pending</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">Complete</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs text-muted-foreground">
                        {row.violationCount} strike(s)
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {row.attempts.map((att) => (
                            <Button
                              key={att.attemptId}
                              size="sm"
                              variant={
                                att.attemptId === row.officialAttemptId ? "default" : "outline"
                              }
                              onClick={() => void openAttemptGrading(att.attemptId)}
                            >
                              #{att.attemptNumber} ({att.obtainedMarks.toFixed(1)})
                              {att.pendingSubjectiveCount > 0 ? " *" : ""}
                            </Button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Attempt Grading & Revision History Dialog */}
      <Dialog
        open={Boolean(selectedAttemptDetail) || loadingAttempt}
        onOpenChange={(open) => {
          if (!open) setSelectedAttemptDetail(null);
        }}
      >
        <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedAttemptDetail
                ? `Grading Attempt #${selectedAttemptDetail.attemptNumber} — ${selectedAttemptDetail.student.fullName}`
                : "Loading Attempt Grading..."}
            </DialogTitle>
            <DialogDescription>
              {selectedAttemptDetail
                ? `${selectedAttemptDetail.courseCode} • ${selectedAttemptDetail.examTitle} • Receipt: ${selectedAttemptDetail.receiptCode ?? "Pending"} • Reason: ${formatSubmissionReasonLabel(selectedAttemptDetail.finalizationReason)}`
                : "Fetching submitted answers and grading revisions."}
            </DialogDescription>
          </DialogHeader>

          {loadingAttempt && !selectedAttemptDetail ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            selectedAttemptDetail && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-4 py-3 text-sm">
                  <div>
                    Total Score:{" "}
                    <strong>
                      {selectedAttemptDetail.obtainedMarks.toFixed(2)} /{" "}
                      {selectedAttemptDetail.totalMarks}
                    </strong>{" "}
                    ({selectedAttemptDetail.percentage.toFixed(1)}%)
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={selectedAttemptDetail.passed ? "success" : "destructive"}>
                      {selectedAttemptDetail.passed ? "PASS" : "FAIL"}
                    </Badge>
                    <Badge variant="outline">
                      Integrity Strikes: {selectedAttemptDetail.violationCount}/
                      {selectedAttemptDetail.strikeThreshold}
                    </Badge>
                  </div>
                </div>

                {selectedAttemptDetail.questions.map((q) => {
                  const draft = drafts[q.questionId] ?? {
                    awardedMarks: String(q.awardedMarks ?? 0),
                    feedback: q.feedback ?? "",
                    reason: "",
                  };
                  return (
                    <Card key={q.questionId}>
                      <CardHeader className="pb-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <CardTitle className="text-sm">
                            Q{q.orderIndex}. {q.prompt}
                          </CardTitle>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline">{formatQuestionTypeLabel(q.type)}</Badge>
                            <Badge variant="outline">Max {q.maxMarks} marks</Badge>
                            {q.isAutoGraded && <Badge variant="outline">Auto-graded</Badge>}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3 text-sm">
                        {q.options.length > 0 ? (
                          <div className="grid gap-1.5">
                            {q.options.map((opt) => {
                              const selected = q.selectedOptionIds.includes(opt.id);
                              return (
                                <div
                                  key={opt.id}
                                  className={`flex items-center justify-between rounded border px-3 py-1.5 text-xs ${
                                    selected
                                      ? opt.isCorrect
                                        ? "border-success-border bg-success-subtle text-success-foreground"
                                        : "border-destructive-border bg-destructive-subtle text-destructive-subtle-foreground"
                                      : opt.isCorrect
                                        ? "border-success-border/70 bg-success-subtle/60 text-success-foreground"
                                        : ""
                                  }`}
                                >
                                  <span>
                                    <strong>{opt.label}.</strong> {opt.text}
                                  </span>
                                  <span className="font-medium">
                                    {selected ? "Selected" : ""}
                                    {selected && opt.isCorrect ? " (Correct)" : ""}
                                    {!selected && opt.isCorrect ? "Correct Answer" : ""}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="rounded-md border bg-muted/30 p-3 text-xs whitespace-pre-wrap">
                            <div className="mb-1 font-semibold text-muted-foreground">
                              Candidate Written Response:
                            </div>
                            {q.textAnswer && q.textAnswer.trim().length > 0 ? (
                              q.textAnswer
                            ) : (
                              <span className="italic text-muted-foreground">
                                No response submitted.
                              </span>
                            )}
                          </div>
                        )}

                        <div className="grid gap-3 border-t pt-3 sm:grid-cols-12">
                          <div className="space-y-1 sm:col-span-3">
                            <Label htmlFor={`marks-${q.questionId}`}>Awarded Marks</Label>
                            <Input
                              id={`marks-${q.questionId}`}
                              type="number"
                              step="0.25"
                              min={-q.negativeMarks}
                              max={q.maxMarks}
                              value={draft.awardedMarks}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [q.questionId]: { ...draft, awardedMarks: e.target.value },
                                }))
                              }
                            />
                          </div>
                          <div className="space-y-1 sm:col-span-5">
                            <Label htmlFor={`feedback-${q.questionId}`}>Instructor Feedback</Label>
                            <Input
                              id={`feedback-${q.questionId}`}
                              placeholder="Optional feedback for candidate scorecard"
                              value={draft.feedback}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [q.questionId]: { ...draft, feedback: e.target.value },
                                }))
                              }
                            />
                          </div>
                          <div className="space-y-1 sm:col-span-4">
                            <Label htmlFor={`reason-${q.questionId}`}>Revision Reason</Label>
                            <div className="flex gap-2">
                              <Input
                                id={`reason-${q.questionId}`}
                                placeholder="e.g. Rubric evaluation"
                                value={draft.reason}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [q.questionId]: { ...draft, reason: e.target.value },
                                  }))
                                }
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={savingQuestionId === q.questionId}
                                onClick={() => void handleSaveQuestionGrade(q.questionId)}
                              >
                                {savingQuestionId === q.questionId ? "Saving..." : "Save"}
                              </Button>
                            </div>
                          </div>
                        </div>

                        {q.revisions.length > 0 && (
                          <div className="rounded-md border bg-muted/20 p-2.5 text-xs">
                            <div className="mb-1 flex items-center gap-1.5 font-medium text-muted-foreground">
                              <History className="h-3.5 w-3.5" />
                              Grading Revision History ({q.revisions.length})
                            </div>
                            <ul className="space-y-1">
                              {q.revisions.map((rev) => (
                                <li key={rev.id} className="flex flex-wrap justify-between gap-2">
                                  <span>
                                    <strong>{rev.editorName ?? "Auto-Grader"}</strong>:{" "}
                                    {rev.previousMarks !== null
                                      ? `${rev.previousMarks} → ${rev.newMarks}`
                                      : `${rev.newMarks} marks`}{" "}
                                    ({rev.reason})
                                  </span>
                                  <span className="text-muted-foreground">
                                    {formatDateTimeShort(rev.createdAt)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )
          )}
        </DialogContent>
      </Dialog>

      <div className="flex justify-end">
        <Button type="button" size="sm" variant="ghost" onClick={() => triggerExport("csv")}>
          <Download className="h-4 w-4" />
          Download Gradebook CSV
        </Button>
      </div>
    </div>
  );
}
