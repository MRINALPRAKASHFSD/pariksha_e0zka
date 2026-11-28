import type {
  AssignmentStatus,
  AssignmentSubmissionStatus,
  AttemptStatus,
  EnrollmentStatus,
  ExamStatus,
  IntegrityEventConfidence,
  IntegrityEventSource,
  IntegrityEventType,
  IntegritySeverity,
  OfficialResultPolicy,
  QuestionType,
  RetakeRestrictionCode,
  SubmissionReason,
  UserRole,
  UserStatus,
} from "./enums.js";
import type { ProctoringPolicyConfig, ProctoringPreflightStatus } from "./proctoring.js";

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  requestId?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface HealthCheckStatus {
  status: "ok" | "degraded";
  service: "pariksha-api";
  timestamp: string;
  uptimeSeconds: number;
  database: {
    connected: boolean;
    latencyMs: number | null;
  };
}

export interface AuthenticatedUserDto {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthSessionPayload {
  user: AuthenticatedUserDto;
  csrfToken: string;
}

export interface AdminUserListItemDto extends AuthenticatedUserDto {
  updatedAt: string;
  activeSessionCount: number;
}

export interface AdminUserSummaryCounts {
  total: number;
  active: number;
  inactive: number;
  suspended: number;
  byRole: {
    ADMIN: number;
    TEACHER: number;
    STUDENT: number;
  };
}

export interface AdminUsersListResponse extends PaginatedResult<AdminUserListItemDto> {
  summary: AdminUserSummaryCounts;
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  metadata: unknown;
  createdAt: string;
}

export interface AttachmentDto {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  downloadUrl: string;
}

export interface CourseTeacherSummaryDto {
  id: string;
  fullName: string;
  email: string;
  status: UserStatus;
}

export interface CourseSummaryDto {
  id: string;
  code: string;
  title: string;
  description: string | null;
  department: string | null;
  semester: string | null;
  capacity: number | null;
  isActive: boolean;
  archivedAt: string | null;
  teacher: CourseTeacherSummaryDto;
  activeEnrollmentCount: number;
  assignmentCount: number;
  examCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface EnrollmentItemDto {
  id: string;
  courseId: string;
  studentId: string;
  status: EnrollmentStatus;
  enrolledAt: string;
  updatedAt: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    status: UserStatus;
  };
  submissionCount?: number;
}

export interface CourseExamPreviewDto {
  id: string;
  title: string;
  status: ExamStatus;
  durationMinutes: number;
  totalMarks: number;
  windowStart: string;
  windowEnd: string;
}

export interface CourseDetailDto extends CourseSummaryDto {
  enrollments: EnrollmentItemDto[];
  assignments: AssignmentSummaryDto[];
  exams: CourseExamPreviewDto[];
}

export interface BulkEnrollmentImportResultDto {
  enrolledCount: number;
  reactivatedCount: number;
  skippedCount: number;
  errors: Array<{
    row: number;
    email: string;
    reason: string;
  }>;
}

export interface AssignmentSummaryDto {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  description: string | null;
  instructions: string | null;
  maxMarks: number;
  dueAt: string;
  allowLateSubmissions: boolean;
  lateDueAt: string | null;
  allowResubmission: boolean;
  status: AssignmentStatus;
  isPublished: boolean;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  attachments: AttachmentDto[];
  submissionStats?: {
    totalSubmissions: number;
    gradedSubmissions: number;
    publishedGrades: number;
    pendingGrading: number;
  };
  mySubmission?: StudentSubmissionSummaryDto | null;
}

export interface StudentSubmissionSummaryDto {
  id: string;
  assignmentId: string;
  status: AssignmentSubmissionStatus;
  notes: string | null;
  submissionCount: number;
  submittedAt: string;
  updatedAt: string;
  attachments: AttachmentDto[];
  isGradePublished: boolean;
  gradePublishedAt: string | null;
  score: number | null;
  feedback: string | null;
  gradedAt: string | null;
}

export interface TeacherSubmissionItemDto {
  id: string;
  assignmentId: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    status: UserStatus;
  };
  status: AssignmentSubmissionStatus;
  notes: string | null;
  submissionCount: number;
  submittedAt: string;
  updatedAt: string;
  attachments: AttachmentDto[];
  score: number | null;
  feedback: string | null;
  gradedAt: string | null;
  isGradePublished: boolean;
  gradePublishedAt: string | null;
}

export interface AdminDashboardStatsDto {
  courses: {
    total: number;
    active: number;
    archived: number;
  };
  users: AdminUserSummaryCounts;
  enrollments: {
    active: number;
    dropped: number;
    completed: number;
  };
  assignments: {
    total: number;
    published: number;
    draft: number;
    submissions: number;
  };
  recentActivity: AuditLogDto[];
}

export interface TeacherDashboardStatsDto {
  profile: AuthenticatedUserDto;
  counts: {
    assignedCourses: number;
    totalEnrolledStudents: number;
    publishedAssignments: number;
    pendingSubmissions: number;
    awaitingGrading: number;
    exams: number;
  };
  upcomingDeadlines: Array<{
    id: string;
    title: string;
    courseCode: string;
    dueAt: string;
    submissionCount: number;
  }>;
  recentSubmissions: Array<{
    id: string;
    assignmentId: string;
    assignmentTitle: string;
    courseCode: string;
    studentName: string;
    status: AssignmentSubmissionStatus;
    submittedAt: string;
  }>;
}

export interface StudentDashboardStatsDto {
  profile: AuthenticatedUserDto;
  counts: {
    activeEnrollments: number;
    pendingAssignments: number;
    submittedAssignments: number;
    publishedGrades: number;
    completedAttempts: number;
    publishedExamResults: number;
  };
  upcomingDeadlines: Array<{
    id: string;
    title: string;
    courseId: string;
    courseCode: string;
    dueAt: string;
    allowLateSubmissions: boolean;
    submitted: boolean;
  }>;
  recentActivity: Array<{
    id: string;
    assignmentId: string;
    assignmentTitle: string;
    courseCode: string;
    status: AssignmentSubmissionStatus;
    submittedAt: string;
    isGradePublished: boolean;
    score: number | null;
    maxMarks: number;
  }>;
}

// Phase 4 — Examination Engine DTOs
export interface QuestionOptionDto {
  id: string;
  label: string;
  text: string;
  isCorrect: boolean;
  orderIndex: number;
}

export interface QuestionDto {
  id: string;
  examId: string;
  type: QuestionType;
  prompt: string;
  explanation: string | null;
  marks: number;
  negativeMarks: number;
  orderIndex: number;
  isRequired: boolean;
  options: QuestionOptionDto[];
}

export interface ExamRetakePolicyDto {
  maxAttempts: number;
  isPracticeExam: boolean;
  allowRetakeAfterManualSubmit: boolean;
  allowRetakeAfterExpiration: boolean;
  allowRetakeAfterViolation: boolean;
  allowRetakeAfterTermination: boolean;
  requireAdminRetakeAuthorization: boolean;
  retakeCooldownMinutes: number;
}

export interface ExamGradingPolicyDto {
  resultSelectionPolicy: OfficialResultPolicy;
  partialCreditEnabled: boolean;
  negativeMarkingEnabled: boolean;
  allowReview: boolean;
}

export interface ExamSummaryDto {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  teacherId: string;
  teacherName: string;
  parentExamId: string | null;
  version: number;
  title: string;
  status: ExamStatus;
  durationMinutes: number;
  totalMarks: number;
  passingMarks: number;
  maxAttempts: number;
  isPracticeExam: boolean;
  retakePolicy: ExamRetakePolicyDto;
  gradingPolicy: ExamGradingPolicyDto;
  isEnabled: boolean;
  allowUnproctoredDev: boolean;
  windowStart: string;
  windowEnd: string;
  questionCount: number;
  attemptCount: number;
  activeAttemptCount: number;
  submissionCount: number;
  rejectionReason: string | null;
  cancellationReason: string | null;
  submittedForApprovalAt: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  activatedAt: string | null;
  pausedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExamDetailDto extends ExamSummaryDto {
  description: string | null;
  instructions: string | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  questions: QuestionDto[];
  proctoringPolicy: ProctoringPolicyConfig;
  preflight: ProctoringPreflightStatus;
}

export interface QuestionImportRowPreviewDto {
  row: number;
  valid: boolean;
  error: string | null;
  question: {
    type: QuestionType;
    prompt: string;
    explanation: string | null;
    marks: number;
    negativeMarks: number;
    isRequired: boolean;
    options: Array<{ label: string; text: string; isCorrect: boolean }>;
  } | null;
}

export interface QuestionImportResultDto {
  mode: "preview" | "import";
  totalRows: number;
  validCount: number;
  invalidCount: number;
  importedCount: number;
  rows: QuestionImportRowPreviewDto[];
  examTotalMarks: number;
}

export interface ExamAttemptSummaryDto {
  id: string;
  examId: string;
  examVersion: number;
  attemptNumber: number;
  status: AttemptStatus;
  finalizationReason: SubmissionReason | null;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  lastHeartbeatAt: string | null;
  violationCount: number;
  answeredCount: number;
  questionCount: number;
  receiptCode: string | null;
  student: {
    id: string;
    fullName: string;
    email: string;
    status: UserStatus;
  };
}

// Student-facing strictly sanitized DTOs (NEVER expose answer keys or explanations)
export interface StudentQuestionOptionDto {
  id: string;
  label: string;
  text: string;
  orderIndex: number;
}

export interface StudentQuestionDto {
  id: string;
  type: QuestionType;
  prompt: string;
  marks: number;
  negativeMarks: number;
  orderIndex: number;
  isRequired: boolean;
  options: StudentQuestionOptionDto[];
}

export type StudentExamEligibilityStatus =
  | "NOT_ATTEMPTED"
  | "AVAILABLE"
  | "PREFLIGHT_REQUIRED"
  | "IN_PROGRESS"
  | "UPCOMING"
  | "PAUSED"
  | "ALREADY_SUBMITTED"
  | "AUTO_SUBMITTED"
  | "RETAKE_AVAILABLE"
  | "RETAKE_RESTRICTED"
  | "RETAKE_AUTHORIZED"
  | "PROCTORING_UNAVAILABLE"
  | "DISABLED"
  | "WINDOW_CLOSED"
  | "EXPIRED"
  | "ATTEMPTS_EXHAUSTED"
  | "COMPLETED"
  | "CANCELLED";

export type StudentAttemptLifecycleState =
  | "NOT_ATTEMPTED"
  | "IN_PROGRESS"
  | "PAUSED"
  | "ALREADY_SUBMITTED"
  | "AUTO_SUBMITTED"
  | "RETAKE_AVAILABLE"
  | "RETAKE_RESTRICTED"
  | "RETAKE_AUTHORIZED"
  | "ATTEMPTS_EXHAUSTED"
  | "EXPIRED";

export interface StudentExamEligibilityDto {
  status: StudentExamEligibilityStatus;
  attemptState: StudentAttemptLifecycleState;
  hasPreviousAttempts: boolean;
  attemptsUsed: number;
  maxAttempts: number;
  attemptsRemaining: number;
  authorizedBonusAttempts: number;
  canStart: boolean;
  canResume: boolean;
  canRetake: boolean;
  requiresPreflight: boolean;
  requiresRetakeConfirmation: boolean;
  activeAttemptId: string | null;
  activeAttemptStatus: AttemptStatus | null;
  activeAttemptExpiresAt: string | null;
  latestAttemptId: string | null;
  latestAttemptNumber: number | null;
  latestAttemptStatus: AttemptStatus | null;
  latestSubmissionReason: SubmissionReason | null;
  latestSubmittedAt: string | null;
  latestViolationCount: number | null;
  latestReceiptCode: string | null;
  retakeRestrictionCode: RetakeRestrictionCode | null;
  retakeRestrictionReason: string | null;
  cooldownAvailableAt: string | null;
  activeAuthorizationId: string | null;
  activeAuthorizationExpiresAt: string | null;
  eligibilityMessage: string;
}

export interface StudentExamListItemDto {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  description: string | null;
  instructions: string | null;
  version: number;
  status: ExamStatus;
  durationMinutes: number;
  totalMarks: number;
  passingMarks: number;
  maxAttempts: number;
  isPracticeExam: boolean;
  retakePolicy: ExamRetakePolicyDto;
  attemptsUsed: number;
  attemptsRemaining: number;
  hasPreviousAttempts: boolean;
  questionCount: number;
  windowStart: string;
  windowEnd: string;
  serverNow: string;
  allowUnproctoredDev: boolean;
  eligibilityStatus: StudentExamEligibilityStatus;
  eligibilityReason: string | null;
  eligibilityMessage: string;
  canStart: boolean;
  canResume: boolean;
  canRetake: boolean;
  requiresPreflight: boolean;
  activeAttemptId: string | null;
  activeAttemptStatus: AttemptStatus | null;
  activeAttemptExpiresAt: string | null;
  latestAttemptStatus: AttemptStatus | null;
  latestSubmissionReason: SubmissionReason | null;
  latestReceiptCode: string | null;
  retakeRestrictionReason: string | null;
  latestSubmission: ExamSubmissionReceiptDto | null;
  eligibility: StudentExamEligibilityDto;
  preflight: ProctoringPreflightStatus;
}

export interface StudentExamAnswerDto {
  questionId: string;
  selectedOptionIds: string[];
  textAnswer: string | null;
  markedForReview: boolean;
  revision: number;
  lastClientSequence: number;
  lastSavedAt: string | null;
  isFinalized: boolean;
}

export interface StudentExamAttemptDto {
  id: string;
  examId: string;
  examTitle: string;
  courseCode: string;
  courseTitle: string;
  examVersion: number;
  instructions: string | null;
  status: AttemptStatus;
  finalizationReason: SubmissionReason | null;
  attemptNumber: number;
  startedAt: string;
  expiresAt: string;
  serverNow: string;
  submittedAt: string | null;
  durationMinutes: number;
  remainingSeconds: number;
  totalMarks: number;
  passingMarks: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  revision: number;
  isLocked: boolean;
  allowUnproctoredDev: boolean;
  policyVersion: number;
  policy: ProctoringPolicyConfig;
  violationCount: number;
  warningCount: number;
  strikeThreshold: number;
  pauseReason: string | null;
  cameraActive: boolean;
  screenShareActive: boolean;
  fullscreenActive: boolean;
  lastHeartbeatAt: string | null;
  recentIntegrityEvents: IntegrityEventDto[];
  preflight: ProctoringPreflightStatus;
  questions: StudentQuestionDto[];
  answers: StudentExamAnswerDto[];
  receipt: ExamSubmissionReceiptDto | null;
}

// Phase 5 — Proctoring, Preflight, Lockout & Two-Strike Engine DTOs
export interface ProctoringPolicyRecordDto extends ProctoringPolicyConfig {
  id: string;
  examId: string | null;
  isInstitutionalDefault: boolean;
  isActive: boolean;
  version: number;
  updatedById: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExamProctoringPolicyStateDto {
  examId: string;
  examTitle: string;
  courseCode: string;
  inheritedFromDefault: boolean;
  defaultPolicy: ProctoringPolicyRecordDto;
  examOverride: ProctoringPolicyRecordDto | null;
  effectivePolicy: ProctoringPolicyConfig;
  effectivePolicyVersion: number;
}

export interface StudentExamPreflightContextDto {
  examId: string;
  examTitle: string;
  courseCode: string;
  courseTitle: string;
  instructions: string | null;
  durationMinutes: number;
  totalMarks: number;
  allowUnproctoredDev: boolean;
  policyVersion: number;
  policy: ProctoringPolicyConfig;
  retakePolicy?: ExamRetakePolicyDto;
  eligibility?: StudentExamEligibilityDto;
  preflight: ProctoringPreflightStatus;
  privacyNotice: string;
  browserLimitations: readonly string[];
}

export interface PreflightHandshakeReceiptDto {
  handshakeId: string;
  preflightToken: string;
  examId: string;
  policyVersion: number;
  expiresAt: string;
  verifiedAt: string;
}

export interface IntegrityEventDto {
  id: string;
  attemptId: string;
  examId: string;
  examTitle?: string;
  courseCode?: string;
  studentId: string;
  studentName?: string;
  studentEmail?: string;
  clientEventId: string;
  eventType: IntegrityEventType;
  severity: IntegritySeverity;
  source: IntegrityEventSource | string;
  confidence: IntegrityEventConfidence | string;
  ruleEnabled: boolean;
  countedAsStrike: boolean;
  violationNumberAfter: number | null;
  dedupGroupKey: string | null;
  incidentKey: string | null;
  deduplicatedIntoId: string | null;
  description: string;
  metadata: unknown;
  occurredAt: string;
  createdAt: string;
}

export interface RecordIntegrityEventResultDto {
  event: IntegrityEventDto;
  duplicate: boolean;
  deduplicated: boolean;
  attemptStatus: AttemptStatus;
  violationCount: number;
  warningCount: number;
  strikeThreshold: number;
  remainingStrikes: number;
  warningIssued: boolean;
  autoSubmitted: boolean;
  paused: boolean;
  pauseReason: string | null;
  receipt: ExamSubmissionReceiptDto | null;
}

export interface ExamHeartbeatResultDto {
  attemptId: string;
  status: AttemptStatus;
  sequence: number;
  serverNow: string;
  expiresAt: string;
  remainingSeconds: number;
  paused: boolean;
  pauseReason: string | null;
  violationCount: number;
  strikeThreshold: number;
  policyVersion: number;
}

export interface ResumeAttemptResultDto {
  attempt: StudentExamAttemptDto;
  serverNow: string;
}

export interface AdminProctoringAttemptItemDto {
  id: string;
  examId: string;
  examTitle: string;
  courseCode: string;
  examVersion: number;
  policyVersion: number;
  attemptNumber: number;
  status: AttemptStatus;
  finalizationReason: SubmissionReason | null;
  pauseReason: string | null;
  violationCount: number;
  warningCount: number;
  strikeThreshold: number;
  cameraActive: boolean;
  screenShareActive: boolean;
  fullscreenActive: boolean;
  allowUnproctoredDev: boolean;
  lastHeartbeatAt: string;
  lastMediaHeartbeatAt: string | null;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  mediaStatusDisclaimer: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    status: UserStatus;
  };
}

export interface SaveExamAnswerResultDto {
  answer: StudentExamAnswerDto;
  serverNow: string;
  expiresAt: string;
  remainingSeconds: number;
  attemptStatus: AttemptStatus;
  staleIgnored: boolean;
}

export interface ExamSubmissionReceiptDto {
  submissionId: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  courseCode: string;
  courseTitle: string;
  examVersion: number;
  attemptNumber: number;
  receiptCode: string;
  status: AttemptStatus;
  reason: SubmissionReason;
  finalViolationCount: number;
  startedAt: string;
  submittedAt: string;
  answeredCount: number;
  totalQuestions: number;
  totalMarks: number;
  allowUnproctoredDev: boolean;
}

export interface StudentAttemptHistoryItemDto {
  attemptId: string;
  examId: string;
  attemptNumber: number;
  examVersion: number;
  status: AttemptStatus;
  submissionReason: SubmissionReason | null;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  answeredCount: number;
  totalQuestions: number;
  finalViolationCount: number;
  strikeThreshold: number;
  receiptCode: string | null;
  submissionId: string | null;
  retakeAuthorized: boolean;
  resultPublished: boolean;
  publishedResult: {
    obtainedMarks: number;
    totalMarks: number;
    percentage: number;
    passed: boolean;
    publishedAt: string | null;
  } | null;
}

export interface StudentExamAttemptHistoryResponseDto {
  examId: string;
  examTitle: string;
  courseCode: string;
  courseTitle: string;
  retakePolicy: ExamRetakePolicyDto;
  eligibility: StudentExamEligibilityDto;
  attempts: StudentAttemptHistoryItemDto[];
}

export interface ExamRetakeAuthorizationDto {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  authorizedById: string;
  authorizedByName: string;
  authorizedByEmail: string;
  reason: string;
  permittedAttempts: number;
  consumedAttempts: number;
  remainingAttempts: number;
  bypassCooldown: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedByName: string | null;
  revokeReason: string | null;
  status: "ACTIVE" | "CONSUMED" | "EXPIRED" | "REVOKED";
  lastConsumedAt: string | null;
  createdAt: string;
}

export interface ExamRetakeReviewRequestDto {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  requestedById: string;
  requestedByName: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "DISMISSED";
  resolutionNote: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface TeacherStudentAttemptOverviewDto {
  student: {
    id: string;
    fullName: string;
    email: string;
    status: UserStatus;
  };
  totalAttempts: number;
  finalizedAttempts: number;
  activeAttempts: number;
  manualSubmissions: number;
  automaticSubmissions: number;
  expiredSubmissions: number;
  terminatedSubmissions: number;
  totalViolations: number;
  latestAttemptNumber: number | null;
  latestStatus: AttemptStatus | null;
  latestReason: SubmissionReason | null;
  latestReceiptCode: string | null;
  hasActiveRetakeAuthorization: boolean;
  activeAuthorizedRemaining: number;
  pendingReviewRequestId: string | null;
  attempts: ExamAttemptSummaryDto[];
}

// Phase 6 — Grading, Results, Scorecards & Analytics DTOs
export interface GradeRevisionDto {
  id: string;
  gradeId: string;
  attemptId: string;
  questionId: string;
  editorId: string | null;
  editorName: string | null;
  previousMarks: number | null;
  newMarks: number;
  previousFeedback: string | null;
  newFeedback: string | null;
  isAutoGraded: boolean;
  reason: string;
  createdAt: string;
}

export interface AttemptQuestionGradeItemDto {
  questionId: string;
  orderIndex: number;
  type: QuestionType;
  prompt: string;
  maxMarks: number;
  negativeMarks: number;
  options: Array<{
    id: string;
    label: string;
    text: string;
    isCorrect: boolean;
  }>;
  selectedOptionIds: string[];
  textAnswer: string | null;
  answered: boolean;
  gradeId: string | null;
  awardedMarks: number | null;
  isAutoGraded: boolean;
  feedback: string | null;
  gradedByName: string | null;
  gradedAt: string | null;
  revisions: GradeRevisionDto[];
}

export interface TeacherAttemptGradingDetailDto {
  attemptId: string;
  examId: string;
  examTitle: string;
  courseCode: string;
  attemptNumber: number;
  status: AttemptStatus;
  finalizationReason: SubmissionReason | null;
  startedAt: string;
  submittedAt: string | null;
  violationCount: number;
  strikeThreshold: number;
  receiptCode: string | null;
  student: {
    id: string;
    fullName: string;
    email: string;
  };
  gradingPolicy: ExamGradingPolicyDto;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  pendingSubjectiveCount: number;
  questions: AttemptQuestionGradeItemDto[];
}

export interface ExamGradingStudentRowDto {
  studentId: string;
  studentName: string;
  studentEmail: string;
  attemptsCount: number;
  officialAttemptId: string | null;
  officialAttemptNumber: number | null;
  officialStatus: AttemptStatus | null;
  officialReceiptCode: string | null;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  pendingSubjectiveCount: number;
  isPublished: boolean;
  publishedAt: string | null;
  violationCount: number;
  attempts: Array<{
    attemptId: string;
    attemptNumber: number;
    status: AttemptStatus;
    finalizationReason: SubmissionReason | null;
    submittedAt: string | null;
    receiptCode: string | null;
    obtainedMarks: number;
    pendingSubjectiveCount: number;
    violationCount: number;
  }>;
}

export interface ExamGradingOverviewDto {
  examId: string;
  examTitle: string;
  courseCode: string;
  courseTitle: string;
  totalMarks: number;
  passingMarks: number;
  resultsPublishedAt: string | null;
  gradingPolicy: ExamGradingPolicyDto;
  summary: {
    totalStudentsWithAttempts: number;
    finalizedAttemptsCount: number;
    pendingSubjectiveGradingCount: number;
    publishedResultsCount: number;
    averagePercentage: number;
    passRate: number;
  };
  students: ExamGradingStudentRowDto[];
}

export interface StudentPublishedResultItemDto {
  resultId: string;
  examId: string;
  attemptId: string;
  attemptNumber: number;
  examTitle: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  passingMarks: number;
  selectionPolicy: OfficialResultPolicy;
  autoGradedMarks: number;
  manualGradedMarks: number;
  publishedAt: string;
  receiptCode: string | null;
  remarks: string | null;
  allowReview: boolean;
}

export interface StudentScorecardQuestionDto {
  questionId: string;
  orderIndex: number;
  type: QuestionType;
  prompt: string;
  maxMarks: number;
  negativeMarks: number;
  awardedMarks: number;
  isAutoGraded: boolean;
  feedback: string | null;
  explanation: string | null;
  selectedOptionIds: string[];
  textAnswer: string | null;
  options: Array<{
    id: string;
    label: string;
    text: string;
    isCorrect?: boolean;
  }>;
}

export interface StudentPublishedResultDetailDto {
  result: StudentPublishedResultItemDto;
  gradingPolicy: ExamGradingPolicyDto;
  attemptHistory: Array<{
    attemptId: string;
    attemptNumber: number;
    status: AttemptStatus;
    submissionReason: SubmissionReason | null;
    submittedAt: string | null;
    receiptCode: string | null;
    obtainedMarks: number;
    percentage: number;
    isOfficialAttempt: boolean;
  }>;
  questions: StudentScorecardQuestionDto[];
}

export interface StudentPerformanceAnalyticsDto {
  publishedExamsCount: number;
  passedCount: number;
  passRate: number;
  averagePercentage: number;
  highestPercentage: number;
  lowestPercentage: number;
  byCourse: Array<{
    courseCode: string;
    courseTitle: string;
    examsCount: number;
    averagePercentage: number;
    passedCount: number;
  }>;
  trend: Array<{
    examTitle: string;
    courseCode: string;
    percentage: number;
    passed: boolean;
    publishedAt: string;
  }>;
}

export interface StudentResultsDashboardDto {
  analytics: StudentPerformanceAnalyticsDto;
  results: StudentPublishedResultItemDto[];
}

export interface ExamAnalyticsDto {
  examId: string;
  examTitle: string;
  courseCode: string;
  totalMarks: number;
  passingMarks: number;
  enrolledStudentsCount: number;
  finalizedAttemptsCount: number;
  officialResultsCount: number;
  publishedResultsCount: number;
  passCount: number;
  failCount: number;
  passRate: number;
  meanPercentage: number;
  medianPercentage: number;
  highestPercentage: number;
  lowestPercentage: number;
  scoreDistribution: Array<{
    bucket: string;
    count: number;
  }>;
  submissionReasons: Array<{
    reason: string;
    count: number;
  }>;
  questionAnalytics: Array<{
    questionId: string;
    orderIndex: number;
    type: QuestionType;
    prompt: string;
    maxMarks: number;
    responsesCount: number;
    averageMarks: number;
    correctRate: number;
  }>;
}

export interface TeacherCourseAnalyticsDto {
  coursesCount: number;
  examsCount: number;
  finalizedAttemptsCount: number;
  gradedAttemptsCount: number;
  pendingSubjectiveCount: number;
  publishedResultsCount: number;
  overallPassRate: number;
  overallMeanPercentage: number;
  exams: Array<{
    examId: string;
    title: string;
    courseCode: string;
    status: ExamStatus;
    finalizedAttemptsCount: number;
    gradedAttemptsCount: number;
    publishedResultsCount: number;
    averagePercentage: number;
    passRate: number;
    pendingSubjectiveCount: number;
  }>;
}

export interface AdminInstitutionalAnalyticsDto {
  overview: {
    totalCourses: number;
    activeCourses: number;
    totalStudents: number;
    totalExams: number;
    activeExams: number;
    totalAttempts: number;
    finalizedAttempts: number;
    gradedAttempts: number;
    publishedResults: number;
    overallPassRate: number;
    overallMeanPercentage: number;
    totalIntegrityEvents: number;
    totalStrikeEvents: number;
  };
  scoreDistribution: Array<{
    bucket: string;
    count: number;
  }>;
  submissionBreakdown: Array<{
    reason: string;
    count: number;
  }>;
  integrityBreakdown: Array<{
    eventType: string;
    totalCount: number;
    strikeCount: number;
  }>;
  examPerformance: Array<{
    examId: string;
    title: string;
    courseCode: string;
    status: ExamStatus;
    attemptsCount: number;
    finalizedCount: number;
    gradedCount: number;
    publishedCount: number;
    meanPercentage: number;
    passRate: number;
  }>;
}

export interface HistoricalGradingBackfillReportDto {
  dryRun: boolean;
  inspectedAttempts: number;
  attemptsBackfilled: number;
  skippedAlreadyIntact: number;
  objectiveGradesCreated: number;
  resultsCreated: number;
  resultsPreservedPublished: number;
  pendingSubjectiveItemsDetected: number;
  flaggedAttempts: Array<{
    attemptId: string;
    examId: string;
    attemptNumber: number;
    reason: string;
  }>;
}

export interface AdminSystemHealthDto {
  status: "ok" | "degraded";
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  nodeEnv: string;
  database: {
    connected: boolean;
    latencyMs: number | null;
  };
  activeSessionsCount: number;
  activeExamAttemptsCount: number;
  malwareScannerConfigured: boolean;
  malwareScannerRequired: boolean;
  cookieSecure: boolean;
  defaultPolicy: ProctoringPolicyConfig;
  browserSecurityLimitations: readonly string[];
}
