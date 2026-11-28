import type {
  Exam,
  ExamAttempt,
  ExamRetakeAuthorization,
  ExamSubmission,
  Prisma,
} from "@prisma/client";
import {
  AttemptStatus,
  AuditAction,
  ExamStatus,
  RetakeRestrictionCode,
  SubmissionReason,
  type ExamRetakePolicyDto,
  type ProctoringPreflightStatus,
  type StudentAttemptLifecycleState,
  type StudentExamEligibilityDto,
  type StudentExamEligibilityStatus,
} from "@pariksha/shared";
import { writeAuditLog } from "../lib/audit.js";
import { conflict, forbidden } from "../lib/errors.js";

export type ExamRetakePolicyFields = Pick<
  Exam,
  | "maxAttempts"
  | "isPracticeExam"
  | "allowRetakeAfterManualSubmit"
  | "allowRetakeAfterExpiration"
  | "allowRetakeAfterViolation"
  | "allowRetakeAfterTermination"
  | "requireAdminRetakeAuthorization"
  | "retakeCooldownMinutes"
>;

export type AttemptForEligibility = Pick<
  ExamAttempt,
  | "id"
  | "attemptNumber"
  | "status"
  | "finalizationReason"
  | "startedAt"
  | "expiresAt"
  | "submittedAt"
  | "violationCount"
  | "retakeAuthorizationId"
> & {
  submission: Pick<ExamSubmission, "id" | "receiptCode" | "reason" | "submittedAt" | "finalViolationCount"> | null;
};

export type RetakeAuthorizationForEligibility = Pick<
  ExamRetakeAuthorization,
  | "id"
  | "permittedAttempts"
  | "consumedAttempts"
  | "bypassCooldown"
  | "expiresAt"
  | "revokedAt"
  | "createdAt"
  | "lastConsumedAt"
>;

export function toExamRetakePolicyDto(exam: ExamRetakePolicyFields): ExamRetakePolicyDto {
  return {
    maxAttempts: exam.maxAttempts,
    isPracticeExam: exam.isPracticeExam,
    allowRetakeAfterManualSubmit: exam.allowRetakeAfterManualSubmit,
    allowRetakeAfterExpiration: exam.allowRetakeAfterExpiration,
    allowRetakeAfterViolation: exam.allowRetakeAfterViolation,
    allowRetakeAfterTermination: exam.allowRetakeAfterTermination,
    requireAdminRetakeAuthorization: exam.requireAdminRetakeAuthorization,
    retakeCooldownMinutes: exam.retakeCooldownMinutes,
  };
}

export function deriveDefaultRetakePolicyForExam(params: {
  maxAttempts: number;
  isPracticeExam?: boolean;
  allowRetakeAfterManualSubmit?: boolean;
  allowRetakeAfterExpiration?: boolean;
  allowRetakeAfterViolation?: boolean;
  allowRetakeAfterTermination?: boolean;
  requireAdminRetakeAuthorization?: boolean;
  retakeCooldownMinutes?: number;
}): Omit<ExamRetakePolicyDto, "maxAttempts"> {
  const isPracticeExam = Boolean(params.isPracticeExam);
  const multiAttemptDefault = isPracticeExam || params.maxAttempts > 1;
  return {
    isPracticeExam,
    allowRetakeAfterManualSubmit: params.allowRetakeAfterManualSubmit ?? multiAttemptDefault,
    allowRetakeAfterExpiration: params.allowRetakeAfterExpiration ?? multiAttemptDefault,
    allowRetakeAfterViolation: params.allowRetakeAfterViolation ?? false,
    allowRetakeAfterTermination: params.allowRetakeAfterTermination ?? false,
    requireAdminRetakeAuthorization: params.requireAdminRetakeAuthorization ?? false,
    retakeCooldownMinutes: params.retakeCooldownMinutes ?? 0,
  };
}

export function getRetakeAuthorizationStatus(
  auth: Pick<
    ExamRetakeAuthorization,
    "permittedAttempts" | "consumedAttempts" | "expiresAt" | "revokedAt"
  >,
  now: Date,
): "ACTIVE" | "CONSUMED" | "EXPIRED" | "REVOKED" {
  if (auth.revokedAt !== null) return "REVOKED";
  if (auth.consumedAttempts >= auth.permittedAttempts) return "CONSUMED";
  if (auth.expiresAt !== null && auth.expiresAt <= now) return "EXPIRED";
  return "ACTIVE";
}

interface BaseRetakeCheckResult {
  allowed: boolean;
  restrictionCode: RetakeRestrictionCode | null;
  restrictionReason: string | null;
  cooldownAvailableAt: Date | null;
  errorCode: string | null;
}

function evaluateBaseRetakeAllowance(params: {
  exam: ExamRetakePolicyFields;
  terminalAttempts: AttemptForEligibility[];
  authorizations: RetakeAuthorizationForEligibility[];
  now: Date;
}): BaseRetakeCheckResult {
  const { exam, terminalAttempts, authorizations, now } = params;
  const attemptsUsed = terminalAttempts.length;
  const sortedDesc = [...terminalAttempts].sort((a, b) => b.attemptNumber - a.attemptNumber);
  const latest = sortedDesc[0] ?? null;

  if (!latest) {
    return {
      allowed: true,
      restrictionCode: null,
      restrictionReason: null,
      cooldownAvailableAt: null,
      errorCode: null,
    };
  }

  // Determine the latest attemptNumber that was explicitly authorized by an administrator
  // so violations prior to an already-consumed admin retake do not re-block later permitted attempts,
  // while any unexcused violation attempt strictly blocks retakes even when normal attempts remain.
  const latestAuthorizedAttemptNumber = terminalAttempts.reduce((maxNum, att) => {
    if (att.retakeAuthorizationId && att.attemptNumber > maxNum) {
      return att.attemptNumber;
    }
    return maxNum;
  }, 0);

  const unexcusedViolationAttempt = terminalAttempts.find((att) => {
    const reason = (att.submission?.reason ?? att.finalizationReason) as SubmissionReason | null;
    return (
      att.attemptNumber > latestAuthorizedAttemptNumber &&
      (reason === SubmissionReason.VIOLATION_THRESHOLD || att.status === AttemptStatus.AUTO_SUBMITTED)
    );
  });

  if (unexcusedViolationAttempt && !exam.allowRetakeAfterViolation) {
    return {
      allowed: false,
      restrictionCode: RetakeRestrictionCode.RETAKE_RESTRICTED_VIOLATION,
      restrictionReason:
        "Further attempts are restricted because a previous attempt was automatically submitted for exceeding the proctoring violation threshold. Only an institutional administrator can authorize a retake.",
      cooldownAvailableAt: null,
      errorCode: "RETAKE_RESTRICTED_VIOLATION",
    };
  }

  const latestReason = (latest.submission?.reason ??
    latest.finalizationReason) as SubmissionReason | null;

  if (
    (latestReason === SubmissionReason.ADMIN_FORCE || latest.status === AttemptStatus.TERMINATED) &&
    !exam.allowRetakeAfterTermination
  ) {
    return {
      allowed: false,
      restrictionCode: RetakeRestrictionCode.RETAKE_RESTRICTED_TERMINATION,
      restrictionReason:
        "Further attempts are restricted because your previous attempt was administratively terminated. Administrator authorization is required to retake this examination.",
      cooldownAvailableAt: null,
      errorCode: "RETAKE_RESTRICTED_TERMINATION",
    };
  }

  if (exam.requireAdminRetakeAuthorization) {
    const hadExpiredAuth = authorizations.some(
      (a) => a.revokedAt === null && a.consumedAttempts < a.permittedAttempts && a.expiresAt !== null && a.expiresAt <= now,
    );
    const hadRevokedAuth = authorizations.some((a) => a.revokedAt !== null);
    const suffix = hadRevokedAuth
      ? " A previous retake authorization was revoked by an administrator."
      : hadExpiredAuth
        ? " A previous retake authorization has expired."
        : "";
    return {
      allowed: false,
      restrictionCode: RetakeRestrictionCode.ADMIN_AUTHORIZATION_REQUIRED,
      restrictionReason: `This examination requires explicit administrator authorization before starting any repeat attempt.${suffix}`,
      cooldownAvailableAt: null,
      errorCode: "ADMIN_AUTHORIZATION_REQUIRED",
    };
  }

  if (attemptsUsed >= exam.maxAttempts) {
    const hadExpiredAuth = authorizations.some(
      (a) => a.revokedAt === null && a.consumedAttempts < a.permittedAttempts && a.expiresAt !== null && a.expiresAt <= now,
    );
    const hadRevokedAuth = authorizations.some((a) => a.revokedAt !== null);
    const note = hadRevokedAuth
      ? " Your previous retake authorization was revoked."
      : hadExpiredAuth
        ? " Your previous retake authorization has expired."
        : "";
    return {
      allowed: false,
      restrictionCode: RetakeRestrictionCode.ATTEMPTS_EXHAUSTED,
      restrictionReason: `You have used all ${exam.maxAttempts} permitted attempt(s) for this examination.${note}`,
      cooldownAvailableAt: null,
      errorCode: "ATTEMPT_LIMIT_REACHED",
    };
  }

  if (
    (latestReason === SubmissionReason.MANUAL || latest.status === AttemptStatus.SUBMITTED) &&
    !exam.allowRetakeAfterManualSubmit
  ) {
    return {
      allowed: false,
      restrictionCode: RetakeRestrictionCode.RETAKE_DISABLED_BY_POLICY,
      restrictionReason:
        "Retakes after manual submission are disabled for this examination unless authorized by an administrator.",
      cooldownAvailableAt: null,
      errorCode: "RETAKE_DISABLED_BY_POLICY",
    };
  }

  if (
    (latestReason === SubmissionReason.TIMER_EXPIRED || latest.status === AttemptStatus.EXPIRED) &&
    !exam.allowRetakeAfterExpiration
  ) {
    return {
      allowed: false,
      restrictionCode: RetakeRestrictionCode.RETAKE_RESTRICTED_EXPIRATION,
      restrictionReason:
        "Retakes after time expiration are disabled for this examination unless authorized by an administrator.",
      cooldownAvailableAt: null,
      errorCode: "RETAKE_RESTRICTED_EXPIRATION",
    };
  }

  if (exam.retakeCooldownMinutes > 0) {
    const completedAt = latest.submission?.submittedAt ?? latest.submittedAt ?? latest.expiresAt;
    const cooldownAvailableAt = new Date(
      completedAt.getTime() + exam.retakeCooldownMinutes * 60_000,
    );
    if (now < cooldownAvailableAt) {
      return {
        allowed: false,
        restrictionCode: RetakeRestrictionCode.RETAKE_COOLDOWN_ACTIVE,
        restrictionReason: `A ${exam.retakeCooldownMinutes}-minute retake cooldown is active until ${cooldownAvailableAt.toISOString()}.`,
        cooldownAvailableAt,
        errorCode: "RETAKE_COOLDOWN_ACTIVE",
      };
    }
  }

  return {
    allowed: true,
    restrictionCode: null,
    restrictionReason: null,
    cooldownAvailableAt: null,
    errorCode: null,
  };
}

/**
 * Centralized server-authoritative examination eligibility & retake state machine.
 * Reused across listing, detail, attempt history, preflight, start, and resume flows.
 */
export function evaluateStudentExamEligibility(params: {
  exam: Pick<
    Exam,
    | "id"
    | "status"
    | "isEnabled"
    | "windowStart"
    | "windowEnd"
    | "cancellationReason"
    | "maxAttempts"
    | "isPracticeExam"
    | "allowRetakeAfterManualSubmit"
    | "allowRetakeAfterExpiration"
    | "allowRetakeAfterViolation"
    | "allowRetakeAfterTermination"
    | "requireAdminRetakeAuthorization"
    | "retakeCooldownMinutes"
  >;
  attempts: AttemptForEligibility[];
  retakeAuthorizations?: RetakeAuthorizationForEligibility[];
  preflight: ProctoringPreflightStatus;
  now: Date;
}): StudentExamEligibilityDto {
  const { exam, attempts, preflight, now } = params;
  const authorizations = params.retakeAuthorizations ?? [];

  const sortedAttempts = [...attempts].sort((a, b) => a.attemptNumber - b.attemptNumber);
  const activeAttempt =
    sortedAttempts.find((a) => a.status === "IN_PROGRESS" || a.status === "PAUSED") ?? null;
  const terminalAttempts = sortedAttempts.filter(
    (a) => a.status !== "IN_PROGRESS" && a.status !== "PAUSED",
  );
  const latestTerminal =
    terminalAttempts.length > 0 ? terminalAttempts[terminalAttempts.length - 1]! : null;
  const latestAny =
    sortedAttempts.length > 0 ? sortedAttempts[sortedAttempts.length - 1]! : null;

  const attemptsUsed = sortedAttempts.length;
  const hasPreviousAttempts = attemptsUsed > 0;

  const activeAuthorizations = authorizations
    .filter((a) => getRetakeAuthorizationStatus(a, now) === "ACTIVE")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const authorizedBonusAttempts = activeAuthorizations.reduce(
    (sum, a) => sum + Math.max(0, a.permittedAttempts - a.consumedAttempts),
    0,
  );
  const firstActiveAuth = activeAuthorizations[0] ?? null;

  const latestSubmittedAttempt = [...terminalAttempts]
    .reverse()
    .find((a) => a.submission !== null) ?? latestTerminal;

  const latestAttemptStatus = (latestAny?.status as AttemptStatus | undefined) ?? null;
  const latestSubmissionReason =
    ((latestSubmittedAttempt?.submission?.reason ??
      latestSubmittedAttempt?.finalizationReason) as SubmissionReason | undefined) ?? null;
  const latestReceiptCode = latestSubmittedAttempt?.submission?.receiptCode ?? null;
  const latestSubmittedAt = latestSubmittedAttempt?.submission?.submittedAt
    ? latestSubmittedAttempt.submission.submittedAt.toISOString()
    : latestSubmittedAttempt?.submittedAt
      ? latestSubmittedAttempt.submittedAt.toISOString()
      : null;
  const latestViolationCount =
    latestSubmittedAttempt?.submission?.finalViolationCount ??
    latestSubmittedAttempt?.violationCount ??
    null;

  const baseCheck = evaluateBaseRetakeAllowance({
    exam,
    terminalAttempts,
    authorizations,
    now,
  });

  const baseRemaining = Math.max(0, exam.maxAttempts - attemptsUsed);
  const usableAttemptsRemaining = activeAttempt
    ? (baseCheck.allowed ? baseRemaining : 0) + authorizedBonusAttempts
    : hasPreviousAttempts
      ? (baseCheck.allowed ? baseRemaining : 0) + authorizedBonusAttempts
      : exam.maxAttempts + authorizedBonusAttempts;

  // 1. Cancelled examination always supersedes active/retake states
  if (exam.status === ExamStatus.CANCELLED) {
    const msg = exam.cancellationReason ?? "Examination was cancelled by an administrator.";
    return {
      status: "CANCELLED",
      attemptState: hasPreviousAttempts ? "RETAKE_RESTRICTED" : "NOT_ATTEMPTED",
      hasPreviousAttempts,
      attemptsUsed,
      maxAttempts: exam.maxAttempts,
      attemptsRemaining: 0,
      authorizedBonusAttempts,
      canStart: false,
      canResume: false,
      canRetake: false,
      requiresPreflight: preflight.requiresPreflightHandshake,
      requiresRetakeConfirmation: false,
      activeAttemptId: null,
      activeAttemptStatus: null,
      activeAttemptExpiresAt: null,
      latestAttemptId: latestAny?.id ?? null,
      latestAttemptNumber: latestAny?.attemptNumber ?? null,
      latestAttemptStatus,
      latestSubmissionReason,
      latestSubmittedAt,
      latestViolationCount,
      latestReceiptCode,
      retakeRestrictionCode: RetakeRestrictionCode.EXAM_CANCELLED,
      retakeRestrictionReason: msg,
      cooldownAvailableAt: null,
      activeAuthorizationId: null,
      activeAuthorizationExpiresAt: null,
      eligibilityMessage: msg,
    };
  }

  // 2. Active or Paused student attempt MUST be resumed (never start a duplicate)
  if (activeAttempt) {
    const isAttemptPaused = activeAttempt.status === "PAUSED";
    const status: StudentExamEligibilityStatus = isAttemptPaused ? "PAUSED" : "IN_PROGRESS";
    const msg = isAttemptPaused
      ? "Your active attempt is paused for proctoring recovery. Restore required camera, screen sharing, and fullscreen to resume."
      : `Attempt #${activeAttempt.attemptNumber} is currently in progress. Resume your active session.`;
    return {
      status,
      attemptState: isAttemptPaused ? "PAUSED" : "IN_PROGRESS",
      hasPreviousAttempts: true,
      attemptsUsed,
      maxAttempts: exam.maxAttempts,
      attemptsRemaining: usableAttemptsRemaining,
      authorizedBonusAttempts,
      canStart: false,
      canResume: true,
      canRetake: false,
      requiresPreflight: preflight.requiresPreflightHandshake,
      requiresRetakeConfirmation: false,
      activeAttemptId: activeAttempt.id,
      activeAttemptStatus: activeAttempt.status as AttemptStatus,
      activeAttemptExpiresAt: activeAttempt.expiresAt.toISOString(),
      latestAttemptId: activeAttempt.id,
      latestAttemptNumber: activeAttempt.attemptNumber,
      latestAttemptStatus: activeAttempt.status as AttemptStatus,
      latestSubmissionReason,
      latestSubmittedAt,
      latestViolationCount,
      latestReceiptCode,
      retakeRestrictionCode: null,
      retakeRestrictionReason: null,
      cooldownAvailableAt: null,
      activeAuthorizationId: firstActiveAuth?.id ?? null,
      activeAuthorizationExpiresAt: firstActiveAuth?.expiresAt
        ? firstActiveAuth.expiresAt.toISOString()
        : null,
      eligibilityMessage: msg,
    };
  }

  // 3. Disabled examination
  if (!exam.isEnabled) {
    const msg = "Examination has been disabled by an administrator.";
    return {
      status: "DISABLED",
      attemptState: hasPreviousAttempts ? "RETAKE_RESTRICTED" : "NOT_ATTEMPTED",
      hasPreviousAttempts,
      attemptsUsed,
      maxAttempts: exam.maxAttempts,
      attemptsRemaining: 0,
      authorizedBonusAttempts,
      canStart: false,
      canResume: false,
      canRetake: false,
      requiresPreflight: preflight.requiresPreflightHandshake,
      requiresRetakeConfirmation: false,
      activeAttemptId: null,
      activeAttemptStatus: null,
      activeAttemptExpiresAt: null,
      latestAttemptId: latestAny?.id ?? null,
      latestAttemptNumber: latestAny?.attemptNumber ?? null,
      latestAttemptStatus,
      latestSubmissionReason,
      latestSubmittedAt,
      latestViolationCount,
      latestReceiptCode,
      retakeRestrictionCode: RetakeRestrictionCode.EXAM_DISABLED,
      retakeRestrictionReason: msg,
      cooldownAvailableAt: null,
      activeAuthorizationId: null,
      activeAuthorizationExpiresAt: null,
      eligibilityMessage: msg,
    };
  }

  // 4. Fresh never-attempted examination (`hasPreviousAttempts === false`)
  if (!hasPreviousAttempts) {
    if (exam.status === ExamStatus.COMPLETED) {
      return {
        status: "EXPIRED",
        attemptState: "NOT_ATTEMPTED",
        hasPreviousAttempts: false,
        attemptsUsed: 0,
        maxAttempts: exam.maxAttempts,
        attemptsRemaining: 0,
        authorizedBonusAttempts,
        canStart: false,
        canResume: false,
        canRetake: false,
        requiresPreflight: preflight.requiresPreflightHandshake,
        requiresRetakeConfirmation: false,
        activeAttemptId: null,
        activeAttemptStatus: null,
        activeAttemptExpiresAt: null,
        latestAttemptId: null,
        latestAttemptNumber: null,
        latestAttemptStatus: null,
        latestSubmissionReason: null,
        latestSubmittedAt: null,
        latestViolationCount: null,
        latestReceiptCode: null,
        retakeRestrictionCode: RetakeRestrictionCode.EXAM_WINDOW_CLOSED,
        retakeRestrictionReason: "Examination window has concluded.",
        cooldownAvailableAt: null,
        activeAuthorizationId: null,
        activeAuthorizationExpiresAt: null,
        eligibilityMessage: "Examination window has concluded.",
      };
    }

    if (exam.status === ExamStatus.PAUSED) {
      const msg = "New examination starts are temporarily paused by an administrator.";
      return {
        status: "PAUSED",
        attemptState: "NOT_ATTEMPTED",
        hasPreviousAttempts: false,
        attemptsUsed: 0,
        maxAttempts: exam.maxAttempts,
        attemptsRemaining: exam.maxAttempts,
        authorizedBonusAttempts,
        canStart: false,
        canResume: false,
        canRetake: false,
        requiresPreflight: preflight.requiresPreflightHandshake,
        requiresRetakeConfirmation: false,
        activeAttemptId: null,
        activeAttemptStatus: null,
        activeAttemptExpiresAt: null,
        latestAttemptId: null,
        latestAttemptNumber: null,
        latestAttemptStatus: null,
        latestSubmissionReason: null,
        latestSubmittedAt: null,
        latestViolationCount: null,
        latestReceiptCode: null,
        retakeRestrictionCode: RetakeRestrictionCode.EXAM_NOT_ACTIVE,
        retakeRestrictionReason: msg,
        cooldownAvailableAt: null,
        activeAuthorizationId: null,
        activeAuthorizationExpiresAt: null,
        eligibilityMessage: msg,
      };
    }

    if (now < exam.windowStart || exam.status === ExamStatus.APPROVED) {
      const msg =
        exam.status === ExamStatus.APPROVED
          ? "Examination is approved and awaiting activation."
          : `Opens at ${exam.windowStart.toISOString()}`;
      return {
        status: "UPCOMING",
        attemptState: "NOT_ATTEMPTED",
        hasPreviousAttempts: false,
        attemptsUsed: 0,
        maxAttempts: exam.maxAttempts,
        attemptsRemaining: exam.maxAttempts,
        authorizedBonusAttempts,
        canStart: false,
        canResume: false,
        canRetake: false,
        requiresPreflight: preflight.requiresPreflightHandshake,
        requiresRetakeConfirmation: false,
        activeAttemptId: null,
        activeAttemptStatus: null,
        activeAttemptExpiresAt: null,
        latestAttemptId: null,
        latestAttemptNumber: null,
        latestAttemptStatus: null,
        latestSubmissionReason: null,
        latestSubmittedAt: null,
        latestViolationCount: null,
        latestReceiptCode: null,
        retakeRestrictionCode: RetakeRestrictionCode.EXAM_NOT_ACTIVE,
        retakeRestrictionReason: msg,
        cooldownAvailableAt: null,
        activeAuthorizationId: null,
        activeAuthorizationExpiresAt: null,
        eligibilityMessage: msg,
      };
    }

    if (now > exam.windowEnd) {
      const msg = "Examination availability window has closed.";
      return {
        status: "WINDOW_CLOSED",
        attemptState: "EXPIRED",
        hasPreviousAttempts: false,
        attemptsUsed: 0,
        maxAttempts: exam.maxAttempts,
        attemptsRemaining: 0,
        authorizedBonusAttempts,
        canStart: false,
        canResume: false,
        canRetake: false,
        requiresPreflight: preflight.requiresPreflightHandshake,
        requiresRetakeConfirmation: false,
        activeAttemptId: null,
        activeAttemptStatus: null,
        activeAttemptExpiresAt: null,
        latestAttemptId: null,
        latestAttemptNumber: null,
        latestAttemptStatus: null,
        latestSubmissionReason: null,
        latestSubmittedAt: null,
        latestViolationCount: null,
        latestReceiptCode: null,
        retakeRestrictionCode: RetakeRestrictionCode.EXAM_WINDOW_CLOSED,
        retakeRestrictionReason: msg,
        cooldownAvailableAt: null,
        activeAuthorizationId: null,
        activeAuthorizationExpiresAt: null,
        eligibilityMessage: msg,
      };
    }

    if (!preflight.canStartAttempt) {
      const msg = preflight.blockingMessage ?? "Proctoring requirements cannot be satisfied.";
      return {
        status: "PROCTORING_UNAVAILABLE",
        attemptState: "NOT_ATTEMPTED",
        hasPreviousAttempts: false,
        attemptsUsed: 0,
        maxAttempts: exam.maxAttempts,
        attemptsRemaining: exam.maxAttempts,
        authorizedBonusAttempts,
        canStart: false,
        canResume: false,
        canRetake: false,
        requiresPreflight: preflight.requiresPreflightHandshake,
        requiresRetakeConfirmation: false,
        activeAttemptId: null,
        activeAttemptStatus: null,
        activeAttemptExpiresAt: null,
        latestAttemptId: null,
        latestAttemptNumber: null,
        latestAttemptStatus: null,
        latestSubmissionReason: null,
        latestSubmittedAt: null,
        latestViolationCount: null,
        latestReceiptCode: null,
        retakeRestrictionCode: null,
        retakeRestrictionReason: msg,
        cooldownAvailableAt: null,
        activeAuthorizationId: null,
        activeAuthorizationExpiresAt: null,
        eligibilityMessage: msg,
      };
    }

    const freshStatus: StudentExamEligibilityStatus = preflight.requiresPreflightHandshake
      ? "PREFLIGHT_REQUIRED"
      : "AVAILABLE";
    const freshMsg = preflight.requiresPreflightHandshake
      ? preflight.bannerLabel
      : "Ready to start your examination attempt.";
    return {
      status: freshStatus,
      attemptState: "NOT_ATTEMPTED",
      hasPreviousAttempts: false,
      attemptsUsed: 0,
      maxAttempts: exam.maxAttempts,
      attemptsRemaining: exam.maxAttempts,
      authorizedBonusAttempts,
      canStart: exam.status === ExamStatus.ACTIVE,
      canResume: false,
      canRetake: false,
      requiresPreflight: preflight.requiresPreflightHandshake,
      requiresRetakeConfirmation: false,
      activeAttemptId: null,
      activeAttemptStatus: null,
      activeAttemptExpiresAt: null,
      latestAttemptId: null,
      latestAttemptNumber: null,
      latestAttemptStatus: null,
      latestSubmissionReason: null,
      latestSubmittedAt: null,
      latestViolationCount: null,
      latestReceiptCode: null,
      retakeRestrictionCode: null,
      retakeRestrictionReason: null,
      cooldownAvailableAt: null,
      activeAuthorizationId: null,
      activeAuthorizationExpiresAt: null,
      eligibilityMessage: freshMsg,
    };
  }

  // 5. Previously attempted examination (`hasPreviousAttempts === true`, no active attempt)
  const windowOpenForRetake =
    exam.status === ExamStatus.ACTIVE &&
    now >= exam.windowStart &&
    now <= exam.windowEnd &&
    preflight.canStartAttempt;

  // 5a. Active Administrator Retake Authorization (`RETAKE_AUTHORIZED`)
  if (firstActiveAuth && authorizedBonusAttempts > 0 && windowOpenForRetake) {
    // Respect cooldown only if authorization explicitly opted out of bypassing cooldown
    let authCooldownBlockedUntil: Date | null = null;
    if (!firstActiveAuth.bypassCooldown && exam.retakeCooldownMinutes > 0 && latestTerminal) {
      const completedAt =
        latestTerminal.submission?.submittedAt ??
        latestTerminal.submittedAt ??
        latestTerminal.expiresAt;
      const unlockAt = new Date(completedAt.getTime() + exam.retakeCooldownMinutes * 60_000);
      if (now < unlockAt) {
        authCooldownBlockedUntil = unlockAt;
      }
    }

    if (!authCooldownBlockedUntil) {
      const msg = `An administrator has authorized ${authorizedBonusAttempts} additional attempt(s) for you. Starting this retake creates Attempt #${attemptsUsed + 1} while preserving your previous submission(s).`;
      return {
        status: "RETAKE_AUTHORIZED",
        attemptState: "RETAKE_AUTHORIZED",
        hasPreviousAttempts: true,
        attemptsUsed,
        maxAttempts: exam.maxAttempts,
        attemptsRemaining: usableAttemptsRemaining,
        authorizedBonusAttempts,
        canStart: true,
        canResume: false,
        canRetake: true,
        requiresPreflight: preflight.requiresPreflightHandshake,
        requiresRetakeConfirmation: true,
        activeAttemptId: null,
        activeAttemptStatus: null,
        activeAttemptExpiresAt: null,
        latestAttemptId: latestTerminal?.id ?? null,
        latestAttemptNumber: latestTerminal?.attemptNumber ?? null,
        latestAttemptStatus,
        latestSubmissionReason,
        latestSubmittedAt,
        latestViolationCount,
        latestReceiptCode,
        retakeRestrictionCode: null,
        retakeRestrictionReason: null,
        cooldownAvailableAt: null,
        activeAuthorizationId: firstActiveAuth.id,
        activeAuthorizationExpiresAt: firstActiveAuth.expiresAt
          ? firstActiveAuth.expiresAt.toISOString()
          : null,
        eligibilityMessage: msg,
      };
    }
  }

  // 5b. Policy-permitted repeat attempt (`RETAKE_AVAILABLE`)
  if (baseCheck.allowed && windowOpenForRetake) {
    const msg = `You have previously completed Attempt #${latestTerminal?.attemptNumber ?? attemptsUsed}. ${usableAttemptsRemaining} permitted retake attempt(s) remain.`;
    return {
      status: "RETAKE_AVAILABLE",
      attemptState: "RETAKE_AVAILABLE",
      hasPreviousAttempts: true,
      attemptsUsed,
      maxAttempts: exam.maxAttempts,
      attemptsRemaining: usableAttemptsRemaining,
      authorizedBonusAttempts: 0,
      canStart: true,
      canResume: false,
      canRetake: true,
      requiresPreflight: preflight.requiresPreflightHandshake,
      requiresRetakeConfirmation: true,
      activeAttemptId: null,
      activeAttemptStatus: null,
      activeAttemptExpiresAt: null,
      latestAttemptId: latestTerminal?.id ?? null,
      latestAttemptNumber: latestTerminal?.attemptNumber ?? null,
      latestAttemptStatus,
      latestSubmissionReason,
      latestSubmittedAt,
      latestViolationCount,
      latestReceiptCode,
      retakeRestrictionCode: null,
      retakeRestrictionReason: null,
      cooldownAvailableAt: null,
      activeAuthorizationId: null,
      activeAuthorizationExpiresAt: null,
      eligibilityMessage: msg,
    };
  }

  // 5c. Completed / Restricted / Closed after one or more prior attempts
  let restrictionCode = baseCheck.restrictionCode;
  let restrictionReason = baseCheck.restrictionReason;

  if (!restrictionReason) {
    if (exam.status === ExamStatus.PAUSED) {
      restrictionCode = RetakeRestrictionCode.EXAM_NOT_ACTIVE;
      restrictionReason = "New examination starts are temporarily paused by an administrator.";
    } else if (now > exam.windowEnd || exam.status === ExamStatus.COMPLETED) {
      restrictionCode = RetakeRestrictionCode.EXAM_WINDOW_CLOSED;
      restrictionReason = "Examination availability window has concluded; no further attempts can be started.";
    } else if (!preflight.canStartAttempt) {
      restrictionReason = preflight.blockingMessage ?? "Proctoring requirements cannot be satisfied.";
    }
  }

  let status: StudentExamEligibilityStatus;
  let attemptState: StudentAttemptLifecycleState;

  if (
    latestAttemptStatus === AttemptStatus.AUTO_SUBMITTED ||
    latestSubmissionReason === SubmissionReason.VIOLATION_THRESHOLD ||
    restrictionCode === RetakeRestrictionCode.RETAKE_RESTRICTED_VIOLATION
  ) {
    status = "AUTO_SUBMITTED";
    attemptState = "AUTO_SUBMITTED";
  } else if (
    restrictionCode === RetakeRestrictionCode.RETAKE_RESTRICTED_TERMINATION ||
    restrictionCode === RetakeRestrictionCode.ADMIN_AUTHORIZATION_REQUIRED ||
    restrictionCode === RetakeRestrictionCode.RETAKE_COOLDOWN_ACTIVE ||
    restrictionCode === RetakeRestrictionCode.RETAKE_DISABLED_BY_POLICY ||
    restrictionCode === RetakeRestrictionCode.RETAKE_RESTRICTED_EXPIRATION
  ) {
    status =
      latestAttemptStatus === AttemptStatus.SUBMITTED && attemptsUsed >= exam.maxAttempts
        ? "ALREADY_SUBMITTED"
        : "RETAKE_RESTRICTED";
    attemptState = "RETAKE_RESTRICTED";
  } else if (latestAttemptStatus === AttemptStatus.SUBMITTED) {
    status = "ALREADY_SUBMITTED";
    attemptState = "ALREADY_SUBMITTED";
  } else if (latestAttemptStatus === AttemptStatus.EXPIRED) {
    status = "EXPIRED";
    attemptState = "EXPIRED";
  } else {
    status = "ATTEMPTS_EXHAUSTED";
    attemptState = "ATTEMPTS_EXHAUSTED";
  }

  const fallbackMessage =
    status === "ALREADY_SUBMITTED"
      ? "Your examination has already been submitted. Further attempts are not permitted."
      : status === "AUTO_SUBMITTED"
        ? "Your examination was automatically submitted due to proctoring integrity violations. Retakes are restricted."
        : "No further examination attempts are available.";

  return {
    status,
    attemptState,
    hasPreviousAttempts: true,
    attemptsUsed,
    maxAttempts: exam.maxAttempts,
    attemptsRemaining: 0,
    authorizedBonusAttempts: 0,
    canStart: false,
    canResume: false,
    canRetake: false,
    requiresPreflight: preflight.requiresPreflightHandshake,
    requiresRetakeConfirmation: false,
    activeAttemptId: null,
    activeAttemptStatus: null,
    activeAttemptExpiresAt: null,
    latestAttemptId: latestTerminal?.id ?? null,
    latestAttemptNumber: latestTerminal?.attemptNumber ?? null,
    latestAttemptStatus,
    latestSubmissionReason,
    latestSubmittedAt,
    latestViolationCount,
    latestReceiptCode,
    retakeRestrictionCode: restrictionCode,
    retakeRestrictionReason: restrictionReason ?? fallbackMessage,
    cooldownAvailableAt: baseCheck.cooldownAvailableAt
      ? baseCheck.cooldownAvailableAt.toISOString()
      : null,
    activeAuthorizationId: null,
    activeAuthorizationExpiresAt: null,
    eligibilityMessage: restrictionReason ?? fallbackMessage,
  };
}

/**
 * Enforces eligibility and transactionally consumes one slot from an active
 * ExamRetakeAuthorization when the new attempt requires admin retake authorization.
 */
export async function assertEligibleAndConsumeRetakeAuthorizationTx(params: {
  tx: Prisma.TransactionClient;
  exam: Pick<
    Exam,
    | "id"
    | "status"
    | "isEnabled"
    | "windowStart"
    | "windowEnd"
    | "cancellationReason"
    | "maxAttempts"
    | "isPracticeExam"
    | "allowRetakeAfterManualSubmit"
    | "allowRetakeAfterExpiration"
    | "allowRetakeAfterViolation"
    | "allowRetakeAfterTermination"
    | "requireAdminRetakeAuthorization"
    | "retakeCooldownMinutes"
  >;
  studentId: string;
  terminalAttempts: AttemptForEligibility[];
  preflight: ProctoringPreflightStatus;
  now: Date;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{
  consumedAuthorizationId: string | null;
  eligibility: StudentExamEligibilityDto;
}> {
  const { tx, exam, studentId, terminalAttempts, preflight, now } = params;

  // Lock all retake authorization rows for (examId, studentId) FOR UPDATE to prevent race conditions
  const lockedAuthRows = await tx.$queryRaw<
    Array<{
      id: string;
      permittedAttempts: number;
      consumedAttempts: number;
      bypassCooldown: boolean;
      expiresAt: Date | null;
      revokedAt: Date | null;
      createdAt: Date;
      lastConsumedAt: Date | null;
    }>
  >`
    SELECT
      id,
      "permittedAttempts",
      "consumedAttempts",
      "bypassCooldown",
      "expiresAt",
      "revokedAt",
      "createdAt",
      "lastConsumedAt"
    FROM "ExamRetakeAuthorization"
    WHERE "examId" = ${exam.id}::uuid
      AND "studentId" = ${studentId}::uuid
    ORDER BY "createdAt" ASC
    FOR UPDATE
  `;

  const eligibility = evaluateStudentExamEligibility({
    exam,
    attempts: terminalAttempts,
    retakeAuthorizations: lockedAuthRows,
    preflight,
    now,
  });

  if (!eligibility.canStart) {
    if (preflight.blockingCode === "UNPROCTORED_FORBIDDEN_IN_PRODUCTION") {
      throw forbidden(
        preflight.blockingMessage ??
          "Development-only unproctored bypass cannot be used in production.",
        "UNPROCTORED_FORBIDDEN_IN_PRODUCTION",
      );
    }

    const baseCheck = evaluateBaseRetakeAllowance({
      exam,
      terminalAttempts,
      authorizations: lockedAuthRows,
      now,
    });

    const code =
      baseCheck.errorCode ??
      (eligibility.retakeRestrictionCode === RetakeRestrictionCode.RETAKE_RESTRICTED_VIOLATION
        ? "RETAKE_RESTRICTED_VIOLATION"
        : eligibility.retakeRestrictionCode === RetakeRestrictionCode.ATTEMPTS_EXHAUSTED
          ? "ATTEMPT_LIMIT_REACHED"
          : eligibility.retakeRestrictionCode ?? "ATTEMPT_NOT_ELIGIBLE");

    throw conflict(eligibility.eligibilityMessage, code, {
      eligibility,
    });
  }

  // Decide whether this start consumes an admin retake authorization or a normal base attempt:
  // Consume an authorization whenever base policy does NOT permit the attempt on its own
  // (e.g., violation restriction, maxAttempts exhausted, manual retake disabled, or admin auth required).
  const baseCheck = evaluateBaseRetakeAllowance({
    exam,
    terminalAttempts,
    authorizations: lockedAuthRows,
    now,
  });

  if (terminalAttempts.length > 0 && !baseCheck.allowed) {
    const targetAuth = lockedAuthRows.find(
      (a) => getRetakeAuthorizationStatus(a, now) === "ACTIVE",
    );
    if (!targetAuth) {
      throw conflict(
        baseCheck.restrictionReason ?? "No active retake authorization is available.",
        baseCheck.errorCode ?? "RETAKE_AUTHORIZATION_UNAVAILABLE",
        { eligibility },
      );
    }

    const updatedCount = await tx.$executeRaw`
      UPDATE "ExamRetakeAuthorization"
      SET
        "consumedAttempts" = "consumedAttempts" + 1,
        "lastConsumedAt" = ${now},
        "updatedAt" = ${now}
      WHERE id = ${targetAuth.id}::uuid
        AND "revokedAt" IS NULL
        AND ("expiresAt" IS NULL OR "expiresAt" > ${now})
        AND "consumedAttempts" < "permittedAttempts"
    `;

    if (updatedCount !== 1) {
      throw conflict(
        "Retake authorization has already been consumed, expired, or revoked.",
        "RETAKE_AUTHORIZATION_EXHAUSTED",
      );
    }

    await writeAuditLog(
      {
        actorId: studentId,
        actorRole: "STUDENT",
        action: AuditAction.EXAM_RETAKE_AUTHORIZATION_CONSUMED,
        entityType: "ExamRetakeAuthorization",
        entityId: targetAuth.id,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        metadata: {
          examId: exam.id,
          attemptNumber: terminalAttempts.length + 1,
          consumedAttemptsAfter: targetAuth.consumedAttempts + 1,
          permittedAttempts: targetAuth.permittedAttempts,
        },
      },
      tx,
    );

    return {
      consumedAuthorizationId: targetAuth.id,
      eligibility,
    };
  }

  return {
    consumedAuthorizationId: null,
    eligibility,
  };
}
