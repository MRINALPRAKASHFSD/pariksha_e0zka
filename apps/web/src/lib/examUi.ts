import type {
  AttemptStatus,
  ExamStatus,
  QuestionType,
  StudentExamEligibilityStatus,
  SubmissionReason,
} from "@pariksha/shared";

export type UiBadgeVariant = "default" | "success" | "warning" | "destructive" | "outline";

export function formatAttemptStatusLabel(status?: AttemptStatus | null): string {
  switch (status) {
    case "IN_PROGRESS":
      return "In Progress";
    case "PAUSED":
      return "Paused";
    case "SUBMITTED":
      return "Submitted";
    case "AUTO_SUBMITTED":
      return "Automatically Submitted";
    case "EXPIRED":
      return "Expired";
    case "TERMINATED":
      return "Terminated";
    default:
      return "Not Attempted";
  }
}

export function formatSubmissionReasonLabel(reason?: SubmissionReason | null): string {
  switch (reason) {
    case "MANUAL":
      return "Manual Submission";
    case "TIMER_EXPIRED":
      return "Time Limit Expired";
    case "VIOLATION_THRESHOLD":
      return "Violation Threshold Exceeded";
    case "ADMIN_FORCE":
      return "Administrative Termination";
    case "EXAM_CANCELLED":
      return "Examination Cancelled";
    default:
      return "—";
  }
}

export function formatEligibilityStatusLabel(
  status: StudentExamEligibilityStatus,
  canResume = false,
): string {
  switch (status) {
    case "NOT_ATTEMPTED":
      return "Not Attempted";
    case "AVAILABLE":
      return "Available";
    case "PREFLIGHT_REQUIRED":
      return "Preflight Required";
    case "IN_PROGRESS":
      return "In Progress";
    case "PAUSED":
      return canResume ? "Paused — Recovery Required" : "Paused by Administrator";
    case "ALREADY_SUBMITTED":
      return "Already Submitted";
    case "AUTO_SUBMITTED":
      return "Automatically Submitted";
    case "RETAKE_AVAILABLE":
      return "Previously Attempted";
    case "RETAKE_RESTRICTED":
      return "Retake Restricted";
    case "RETAKE_AUTHORIZED":
      return "Retake Authorized";
    case "ATTEMPTS_EXHAUSTED":
      return "Attempts Exhausted";
    case "EXPIRED":
    case "WINDOW_CLOSED":
      return "Window Closed";
    case "PROCTORING_UNAVAILABLE":
      return "Proctoring Unavailable";
    case "DISABLED":
      return "Disabled";
    case "CANCELLED":
      return "Cancelled";
    case "COMPLETED":
    default:
      return "Completed";
  }
}

export function getEligibilityBadgeVariant(status: StudentExamEligibilityStatus): UiBadgeVariant {
  switch (status) {
    case "AVAILABLE":
    case "IN_PROGRESS":
    case "RETAKE_AUTHORIZED":
      return "success";
    case "PREFLIGHT_REQUIRED":
    case "ALREADY_SUBMITTED":
    case "COMPLETED":
      return "default";
    case "RETAKE_AVAILABLE":
    case "PAUSED":
    case "PROCTORING_UNAVAILABLE":
    case "EXPIRED":
    case "WINDOW_CLOSED":
      return "warning";
    case "AUTO_SUBMITTED":
    case "RETAKE_RESTRICTED":
    case "ATTEMPTS_EXHAUSTED":
    case "CANCELLED":
      return "destructive";
    case "DISABLED":
    case "UPCOMING":
    case "NOT_ATTEMPTED":
    default:
      return "outline";
  }
}

export function formatQuestionTypeLabel(type: QuestionType): string {
  switch (type) {
    case "MULTIPLE_CHOICE":
      return "Multiple Choice";
    case "MULTIPLE_SELECT":
      return "Multiple Select";
    case "TRUE_FALSE":
      return "True / False";
    case "SUBJECTIVE_SHORT":
      return "Short Subjective";
    case "SUBJECTIVE_LONG":
      return "Long Subjective";
    case "SUBJECTIVE":
      return "Subjective";
    default:
      return type;
  }
}

export function getExamStatusBadgeVariant(status: ExamStatus): UiBadgeVariant {
  switch (status) {
    case "ACTIVE":
      return "success";
    case "APPROVED":
      return "default";
    case "PENDING_APPROVAL":
    case "PAUSED":
      return "warning";
    case "REJECTED":
    case "CANCELLED":
      return "destructive";
    case "DRAFT":
    case "COMPLETED":
    case "ARCHIVED":
    default:
      return "outline";
  }
}

export function getAttemptStatusBadgeVariant(status: AttemptStatus): UiBadgeVariant {
  switch (status) {
    case "SUBMITTED":
      return "success";
    case "IN_PROGRESS":
      return "default";
    case "PAUSED":
    case "AUTO_SUBMITTED":
    case "EXPIRED":
      return "warning";
    case "TERMINATED":
      return "destructive";
    default:
      return "outline";
  }
}

export function toDateTimeLocalValue(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeLocalValue(localValue: string): string {
  const date = new Date(localValue);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date/time input");
  }
  return date.toISOString();
}

export function formatDateTimeShort(iso?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  AUTH_LOGIN_SUCCESS: "Signed in successfully",
  AUTH_LOGIN_FAILED: "Failed sign-in attempt",
  AUTH_LOGOUT: "Signed out (session revoked)",
  AUTH_PASSWORD_CHANGED: "Changed account password",
  USER_CREATED: "Created user account",
  USER_UPDATED: "Updated user profile",
  USER_STATUS_CHANGED: "Updated user account status",
  USER_SESSIONS_REVOKED: "Revoked active user sessions",
  USER_PASSWORD_RESET: "Reset user password (temporary password)",
  COURSE_CREATED: "Created course",
  COURSE_UPDATED: "Updated course",
  COURSE_ENROLLMENT_ADDED: "Enrolled student in course",
  COURSE_ENROLLMENT_UPDATED: "Updated course enrollment",
  COURSE_ENROLLMENT_BULK_IMPORTED: "Bulk imported course enrollments",
  ASSIGNMENT_CREATED: "Created assignment",
  ASSIGNMENT_PUBLISHED: "Published assignment",
  ASSIGNMENT_ARCHIVED: "Archived assignment",
  ASSIGNMENT_SUBMITTED: "Submitted coursework",
  ASSIGNMENT_GRADED: "Graded assignment submission",
  EXAM_CREATED: "Created examination draft",
  EXAM_APPROVED: "Approved examination",
  EXAM_REJECTED: "Returned examination for revision",
  EXAM_ACTIVATED: "Activated examination window",
  EXAM_PAUSED: "Paused examination",
  EXAM_CANCELLED: "Cancelled examination",
  EXAM_VERSION_CREATED: "Created new examination version",
  EXAM_ATTEMPT_STARTED: "Started examination attempt",
  EXAM_ATTEMPT_SUBMITTED: "Submitted examination manually",
  EXAM_ATTEMPT_AUTO_SUBMITTED: "Auto-submitted on violation threshold",
  EXAM_ATTEMPT_EXPIRED: "Finalized on deadline expiration",
  EXAM_ATTEMPT_TERMINATED: "Force-terminated attempt by admin",
  INTEGRITY_WARNING_ISSUED: "Issued integrity warning (Strike)",
  INTEGRITY_EVENT_RECORDED: "Recorded browser integrity telemetry",
  EXAM_RETAKE_POLICY_UPDATED: "Updated examination retake policy",
  EXAM_RETAKE_AUTHORIZED: "Authorized candidate retake",
  EXAM_RETAKE_AUTHORIZATION_REVOKED: "Revoked candidate retake authorization",
  EXAM_AUTO_GRADED: "Auto-graded objective responses",
  EXAM_QUESTION_GRADED: "Evaluated / updated question grade",
  EXAM_RESULTS_RECALCULATED: "Recalculated official exam results",
  EXAM_GRADING_POLICY_UPDATED: "Updated grading & result policy",
  RESULTS_PUBLISHED: "Published official examination results",
  RESULTS_PROVISIONALLY_PUBLISHED: "Provisionally published examination results",
  RESULTS_UNPUBLISHED: "Unpublished examination results",
  RESULTS_EXPORTED: "Exported examination results",
  HISTORICAL_GRADING_BACKFILL_RUN: "Executed historical grading backfill",
};

export function formatAuditActionLabel(action: string): string {
  if (AUDIT_ACTION_LABELS[action]) {
    return AUDIT_ACTION_LABELS[action];
  }
  return action
    .toLowerCase()
    .split("_")
    .map((part) => (part ? `${part[0]!.toUpperCase()}${part.slice(1)}` : ""))
    .join(" ");
}

const SELECTION_POLICY_LABELS: Record<string, string> = {
  LATEST_ATTEMPT: "Latest Attempt Policy",
  HIGHEST_SCORE: "Highest Score Policy",
  AVERAGE_SCORE: "Average Score Policy",
  FIRST_ATTEMPT: "First Attempt Policy",
};

export function formatSelectionPolicyLabel(policy?: string | null): string {
  if (!policy) return "Official Policy";
  if (SELECTION_POLICY_LABELS[policy]) {
    return SELECTION_POLICY_LABELS[policy];
  }
  return policy
    .toLowerCase()
    .split("_")
    .map((part) => (part ? `${part[0]!.toUpperCase()}${part.slice(1)}` : ""))
    .join(" ");
}
