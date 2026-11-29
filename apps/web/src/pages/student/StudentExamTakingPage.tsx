import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { io } from "socket.io-client";
import {
  AlertTriangle,
  Bookmark,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Maximize2,
  Monitor,
  PauseCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  IntegrityEventConfidence,
  IntegrityEventType,
  QuestionType,
  isSubjectiveQuestionType,
  type ExamHeartbeatResultDto,
  type ExamSubmissionReceiptDto,
  type RecordIntegrityEventResultDto,
  type ResumeAttemptResultDto,
  type SaveExamAnswerResultDto,
  type StudentExamAnswerDto,
  type StudentExamAttemptDto,
} from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import {
  clearPendingProctoringStreams,
  consumePendingProctoringStreams,
} from "@/lib/activeProctoringStreams";
import { isDomFullscreenActive } from "@/lib/fullscreen";
import {
  createClientEventId,
  useExamLockdown,
  type LockdownViolationPayload,
} from "@/hooks/useExamLockdown";
import { useProctoringMedia } from "@/hooks/useProctoringMedia";
import { useToast } from "@/context/toast-context";
import {
  formatCountdown,
  formatDateTimeShort,
  formatQuestionTypeLabel,
  getAttemptStatusBadgeVariant,
} from "@/lib/examUi";
import { ParikshaLogo } from "@/components/ParikshaLogo";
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
import { Skeleton } from "@/components/ui/skeleton";

interface LocalAnswerState {
  selectedOptionIds: string[];
  textAnswer: string;
  markedForReview: boolean;
  revision: number;
  lastClientSequence: number;
  lastSavedAt: string | null;
}

type AutosaveStatus = "idle" | "saving" | "saved" | "error";

function isQuestionAnswered(ans?: LocalAnswerState): boolean {
  if (!ans) return false;
  return ans.selectedOptionIds.length > 0 || ans.textAnswer.trim().length > 0;
}

function formatObservedEventLabel(eventType?: string | null): string {
  switch (eventType) {
    case IntegrityEventType.FULLSCREEN_EXIT:
      return "Fullscreen mode exited.";
    case IntegrityEventType.TAB_SWITCH:
      return "Browser tab switched or hidden.";
    case IntegrityEventType.WINDOW_BLUR:
      return "Examination window lost focus.";
    case IntegrityEventType.CAMERA_INTERRUPTED:
      return "Camera video stream interrupted.";
    case IntegrityEventType.SCREEN_SHARE_INTERRUPTED:
      return "Screen sharing stopped.";
    case IntegrityEventType.COPY_ATTEMPT:
      return "Restricted copy action attempted.";
    case IntegrityEventType.PASTE_ATTEMPT:
      return "Restricted paste action attempted.";
    case IntegrityEventType.CUT_ATTEMPT:
      return "Restricted cut action attempted.";
    case IntegrityEventType.SELECT_ALL_ATTEMPT:
      return "Restricted select-all shortcut attempted.";
    case IntegrityEventType.RIGHT_CLICK_ATTEMPT:
      return "Restricted context-menu (right-click) attempted.";
    case IntegrityEventType.CLIPBOARD_EVENT:
      return "Restricted clipboard interaction detected.";
    case IntegrityEventType.EXTENSION_HEURISTIC:
      return "Browser extension heuristic signal observed.";
    case IntegrityEventType.HEARTBEAT_MISSED:
      return "Monitoring connection heartbeat missed.";
    case IntegrityEventType.PERMISSION_DENIED:
      return "Required media permission denied or revoked.";
    default:
      return "Proctoring policy condition interrupted.";
  }
}

function formatFinalizationReasonSummary(reason: string, threshold: number): string {
  switch (reason) {
    case "VIOLATION_THRESHOLD":
      return `Automatically submitted by the server after reaching the configured integrity threshold (${threshold} of ${threshold} strikes).`;
    case "TIMER_EXPIRED":
      return "Automatically submitted when the server examination timer expired.";
    case "ADMIN_FORCE":
      return "Terminated and locked by an institutional administrator.";
    case "EXAM_CANCELLED":
      return "Locked when the examination was cancelled by an administrator.";
    default:
      return "Submitted manually by candidate and locked immutably.";
  }
}

export function StudentExamTakingPage() {
  const { examId, attemptId } = useParams<{ examId: string; attemptId: string }>();
  const { pushToast } = useToast();

  const [attempt, setAttempt] = useState<StudentExamAttemptDto | null>(null);
  const [answers, setAnswers] = useState<Record<string, LocalAnswerState>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>("idle");
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Authoritative server-backed strike & telemetry state (never incremented optimistically)
  const [violationCount, setViolationCount] = useState(0);
  const [strikeThreshold, setStrikeThreshold] = useState(2);
  const [latestConfirmedEventType, setLatestConfirmedEventType] = useState<string | null>(null);
  const [telemetrySyncing, setTelemetrySyncing] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);

  const [warningModal, setWarningModal] = useState<{
    strike: number;
    threshold: number;
    remaining: number;
    eventType: string;
    message: string;
  } | null>(null);
  const [lockdownNotice, setLockdownNotice] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);

  const serverOffsetMsRef = useRef<number>(0);
  const seqRef = useRef<number>(0);
  const hbSeqRef = useRef<number>(0);
  const answersRef = useRef<Record<string, LocalAnswerState>>({});
  const attemptRef = useRef<StudentExamAttemptDto | null>(null);
  const debounceTimersRef = useRef<Record<string, number>>({});
  const dirtyQuestionIdsRef = useRef<Set<string>>(new Set());
  const expiryPollTriggeredRef = useRef<boolean>(false);
  const adoptedAttemptIdRef = useRef<string | null>(null);
  const webcamThumbRef = useRef<HTMLVideoElement | null>(null);
  const intentionalTeardownRef = useRef<boolean>(false);
  const fullscreenArmedRef = useRef<boolean>(false);
  const activeFullscreenLossIncidentOpenRef = useRef<boolean>(false);
  const pendingViolationsRef = useRef<LockdownViolationPayload[]>([]);
  const flushingViolationsRef = useRef<boolean>(false);

  answersRef.current = answers;
  attemptRef.current = attempt;

  const hydrateFromAttempt = useCallback((dto: StudentExamAttemptDto) => {
    setAttempt(dto);
    setViolationCount(dto.violationCount);
    setStrikeThreshold(dto.strikeThreshold);
    const mostRecentCounted = dto.recentIntegrityEvents?.find((ev) => ev.countedAsStrike);
    if (mostRecentCounted) {
      setLatestConfirmedEventType(mostRecentCounted.eventType);
    } else if (dto.pauseReason) {
      setLatestConfirmedEventType(dto.pauseReason);
    }
    if (dto.status === "IN_PROGRESS" && dto.fullscreenActive && isDomFullscreenActive()) {
      fullscreenArmedRef.current = true;
      activeFullscreenLossIncidentOpenRef.current = false;
    }

    serverOffsetMsRef.current = Date.parse(dto.serverNow) - Date.now();
    const initialRemaining = Math.max(
      0,
      Math.floor((Date.parse(dto.expiresAt) - Date.parse(dto.serverNow)) / 1000),
    );
    setRemainingSeconds(
      dto.status === "IN_PROGRESS" || dto.status === "PAUSED" ? initialRemaining : 0,
    );

    const map: Record<string, LocalAnswerState> = {};
    let maxSeq = 0;
    for (const q of dto.questions) {
      map[q.id] = {
        selectedOptionIds: [],
        textAnswer: "",
        markedForReview: false,
        revision: 0,
        lastClientSequence: 0,
        lastSavedAt: null,
      };
    }
    for (const saved of dto.answers) {
      map[saved.questionId] = {
        selectedOptionIds: saved.selectedOptionIds,
        textAnswer: saved.textAnswer ?? "",
        markedForReview: saved.markedForReview,
        revision: saved.revision,
        lastClientSequence: saved.lastClientSequence,
        lastSavedAt: saved.lastSavedAt,
      };
      if (saved.lastClientSequence > maxSeq) maxSeq = saved.lastClientSequence;
    }
    seqRef.current = Math.max(seqRef.current, maxSeq);
    answersRef.current = map;
    setAnswers(map);
  }, []);

  const loadAttempt = useCallback(async () => {
    if (!examId || !attemptId) return;
    try {
      const dto = await apiRequest<StudentExamAttemptDto>(
        `/student/exams/${examId}/attempts/${attemptId}`,
      );
      hydrateFromAttempt(dto);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load exam attempt.");
    } finally {
      setLoading(false);
    }
  }, [examId, attemptId, hydrateFromAttempt]);

  useEffect(() => {
    setLoading(true);
    void loadAttempt();
  }, [loadAttempt]);

  const sendIntegrityEventPayload = useCallback(
    async (payload: LockdownViolationPayload): Promise<boolean> => {
      if (!examId || !attemptId) return true;
      const cur = attemptRef.current;
      if (!cur || cur.isLocked || cur.allowUnproctoredDev || intentionalTeardownRef.current) {
        return true;
      }

      setTelemetrySyncing(true);
      try {
        const res = await apiRequest<RecordIntegrityEventResultDto>(
          `/student/exams/${examId}/attempts/${attemptId}/integrity-events`,
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        );
        setTelemetryError(null);
        setViolationCount(res.violationCount);
        setStrikeThreshold(res.strikeThreshold);
        if (res.event.countedAsStrike || res.paused) {
          setLatestConfirmedEventType(res.event.eventType);
        }

        // Immediately reflect server attempt status so recovery overlay & strike banner sync atomically
        setAttempt((prev) =>
          prev
            ? {
                ...prev,
                status: res.attemptStatus,
                violationCount: res.violationCount,
                warningCount: res.warningCount,
                strikeThreshold: res.strikeThreshold,
                pauseReason: res.pauseReason,
                isLocked: res.autoSubmitted ? true : prev.isLocked,
                receipt: res.receipt ?? prev.receipt,
              }
            : prev,
        );

        if (res.warningIssued) {
          setWarningModal({
            strike: res.violationCount,
            threshold: res.strikeThreshold,
            remaining: res.remainingStrikes,
            eventType: res.event.eventType,
            message: res.event.description,
          });
        }

        if (res.paused || res.autoSubmitted) {
          await loadAttempt();
        }
        return true;
      } catch (err) {
        if (
          err instanceof ApiClientError &&
          (err.code === "ATTEMPT_LOCKED" || err.code === "ATTEMPT_EXPIRED")
        ) {
          setTelemetryError(null);
          await loadAttempt();
          return true;
        }
        const errMsg =
          err instanceof ApiClientError
            ? `Integrity monitoring sync failed (${err.code}): ${err.message}`
            : "Integrity monitoring connection failed. Retrying server verification...";
        setTelemetryError(errMsg);
        return false;
      } finally {
        setTelemetrySyncing(false);
      }
    },
    [examId, attemptId, loadAttempt],
  );

  const flushQueuedViolations = useCallback(async () => {
    if (flushingViolationsRef.current) return;
    if (pendingViolationsRef.current.length === 0) return;

    flushingViolationsRef.current = true;
    try {
      while (pendingViolationsRef.current.length > 0) {
        const nextItem = pendingViolationsRef.current[0]!;
        const ok = await sendIntegrityEventPayload(nextItem);
        if (!ok) {
          break;
        }
        pendingViolationsRef.current.shift();
      }
    } finally {
      flushingViolationsRef.current = false;
    }
  }, [sendIntegrityEventPayload]);

  const reportIntegrityEvent = useCallback(
    async (payload: LockdownViolationPayload) => {
      if (intentionalTeardownRef.current) return;
      const cur = attemptRef.current;
      if (!cur || cur.isLocked || cur.allowUnproctoredDev) return;

      if (payload.eventType === IntegrityEventType.FULLSCREEN_EXIT) {
        activeFullscreenLossIncidentOpenRef.current = true;
      }

      pendingViolationsRef.current.push(payload);
      await flushQueuedViolations();
    },
    [flushQueuedViolations],
  );

  // Browser online/offline status listener + automatic retry & state reconciliation on reconnect
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void flushQueuedViolations();
      void loadAttempt();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushQueuedViolations, loadAttempt]);

  // Server-synchronized countdown timer
  useEffect(() => {
    if (!attempt) return;
    if (attempt.status !== "IN_PROGRESS" && attempt.status !== "PAUSED") {
      setRemainingSeconds(0);
      return;
    }

    const tick = () => {
      const serverNowApprox = Date.now() + serverOffsetMsRef.current;
      const secs = Math.max(0, Math.floor((Date.parse(attempt.expiresAt) - serverNowApprox) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && !expiryPollTriggeredRef.current) {
        expiryPollTriggeredRef.current = true;
        void loadAttempt();
      }
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [attempt, loadAttempt]);

  const isProctoredActive = Boolean(
    attempt && !attempt.isLocked && !attempt.allowUnproctoredDev,
  );

  const media = useProctoringMedia({
    enabled: isProctoredActive,
    onCameraInterrupted: (reason) => {
      if (intentionalTeardownRef.current) return;
      void reportIntegrityEvent({
        clientEventId: createClientEventId(),
        eventType: IntegrityEventType.CAMERA_INTERRUPTED,
        description: reason,
        confidence: IntegrityEventConfidence.OBSERVED,
      });
    },
    onScreenShareInterrupted: (reason) => {
      if (intentionalTeardownRef.current) return;
      void reportIntegrityEvent({
        clientEventId: createClientEventId(),
        eventType: IntegrityEventType.SCREEN_SHARE_INTERRUPTED,
        description: reason,
        confidence: IntegrityEventConfidence.OBSERVED,
      });
    },
    onPermissionDenied: (kind, reason) => {
      if (intentionalTeardownRef.current) return;
      if (attemptRef.current?.status === "PAUSED") return;
      void reportIntegrityEvent({
        clientEventId: createClientEventId(),
        eventType: IntegrityEventType.PERMISSION_DENIED,
        description: reason,
        confidence: IntegrityEventConfidence.CLIENT_REPORTED,
        metadata: { mediaKind: kind },
      });
    },
    onFullscreenChanged: (active) => {
      if (active) {
        fullscreenArmedRef.current = true;
      }
    },
  });

  const { stopAllMediaTracks, exitFullscreenIfActive, adoptStreams, syncTrackHealth } = media;

  // Adopt MediaStreams handed over from StudentExamPreflightPage on initial launch
  useEffect(() => {
    if (!attempt || attempt.isLocked || attempt.allowUnproctoredDev) return;
    if (adoptedAttemptIdRef.current === attempt.id) return;
    adoptedAttemptIdRef.current = attempt.id;
    const pending = consumePendingProctoringStreams(attempt.id);
    if (pending) {
      adoptStreams(pending);
    }
  }, [attempt, adoptStreams]);

  // Track when fullscreen is active during an IN_PROGRESS attempt and catch silent OS/Safari fullscreen drops
  useEffect(() => {
    if (!attempt || attempt.isLocked || attempt.allowUnproctoredDev || intentionalTeardownRef.current) {
      return;
    }
    if (media.state.fullscreenActive) {
      fullscreenArmedRef.current = true;
      if (attempt.status === "IN_PROGRESS") {
        activeFullscreenLossIncidentOpenRef.current = false;
      }
      return;
    }

    // Fallback: if fullscreen was previously confirmed active for this IN_PROGRESS attempt and
    // dropped without dispatching a DOM event, emit FULLSCREEN_EXIT once for this outage.
    if (
      attempt.status === "IN_PROGRESS" &&
      attempt.policy.detectFullscreenExit &&
      fullscreenArmedRef.current &&
      !activeFullscreenLossIncidentOpenRef.current
    ) {
      activeFullscreenLossIncidentOpenRef.current = true;
      void reportIntegrityEvent({
        clientEventId: createClientEventId(),
        eventType: IntegrityEventType.FULLSCREEN_EXIT,
        description: "Fullscreen mode exited.",
        confidence: IntegrityEventConfidence.OBSERVED,
      });
    }
  }, [attempt, media.state.fullscreenActive, reportIntegrityEvent]);

  // Attach live muted webcam preview locally (zero server video upload)
  useEffect(() => {
    const videoEl = webcamThumbRef.current;
    if (!videoEl) return;
    try {
      if (media.state.cameraStream) {
        videoEl.srcObject = media.state.cameraStream;
        void videoEl.play().catch(() => {
          // Ignore transient autoplay promises
        });
      } else {
        videoEl.srcObject = null;
      }
    } catch {
      videoEl.srcObject = null;
    }
  }, [media.state.cameraStream]);

  // Ensure tracks and fullscreen release immediately when attempt finishes or becomes locked
  useEffect(() => {
    if (attempt?.isLocked) {
      intentionalTeardownRef.current = true;
      stopAllMediaTracks();
      clearPendingProctoringStreams();
      void exitFullscreenIfActive();
    }
  }, [attempt?.isLocked, stopAllMediaTracks, exitFullscreenIfActive]);

  const missingRequiredMedia = Boolean(
    isProctoredActive &&
      attempt &&
      ((attempt.policy.requireWebcam && !media.state.cameraActive) ||
        (attempt.policy.requireScreenShare && !media.state.screenShareActive) ||
        (attempt.policy.requireFullscreen && !media.state.fullscreenActive)),
  );
  const recoveryOverlayOpen = Boolean(
    isProctoredActive && attempt && (attempt.status === "PAUSED" || missingRequiredMedia),
  );

  // IMPORTANT: pass only server-authoritative PAUSED state (never client missingRequiredMedia)
  // so useExamLockdown never detaches or suppresses active violation listeners before reporting!
  useExamLockdown({
    enabled: isProctoredActive,
    paused: Boolean(attempt?.status === "PAUSED"),
    policy: attempt?.policy ?? null,
    onViolation: (payload) => {
      void reportIntegrityEvent(payload);
    },
    onNotice: (msg) => {
      setLockdownNotice(msg);
    },
  });

  // Auto-clear transient restriction toast
  useEffect(() => {
    if (!lockdownNotice) return;
    const timer = window.setTimeout(() => setLockdownNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [lockdownNotice]);

  // Periodic monotonic server heartbeat (reconciles clock, strike count, media telemetry, & retries queued violations)
  useEffect(() => {
    if (!examId || !attempt || attempt.isLocked || attempt.allowUnproctoredDev) return;
    if (attempt.status !== "IN_PROGRESS" && attempt.status !== "PAUSED") return;

    const intervalMs = Math.max(5000, (attempt.policy.heartbeatIntervalSeconds ?? 20) * 1000);
    const sendHeartbeat = async () => {
      await flushQueuedViolations();
      const nextSeq = ++hbSeqRef.current;
      const health = syncTrackHealth();
      try {
        const hb = await apiRequest<ExamHeartbeatResultDto>(
          `/student/exams/${examId}/attempts/${attempt.id}/heartbeat`,
          {
            method: "POST",
            body: JSON.stringify({
              sequence: nextSeq,
              cameraActive: health.cameraActive,
              screenShareActive: health.screenShareActive,
              fullscreenActive: health.fullscreenActive,
              connectionOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
              clientTimestamp: new Date().toISOString(),
            }),
          },
        );
        serverOffsetMsRef.current = Date.parse(hb.serverNow) - Date.now();
        setViolationCount(hb.violationCount);
        setStrikeThreshold(hb.strikeThreshold);
        if (hb.pauseReason) {
          setLatestConfirmedEventType(hb.pauseReason);
        }
        if (hb.status !== attemptRef.current?.status) {
          await loadAttempt();
        }
      } catch (err) {
        if (
          err instanceof ApiClientError &&
          (err.code === "ATTEMPT_LOCKED" || err.code === "ATTEMPT_EXPIRED")
        ) {
          await loadAttempt();
        }
      }
    };

    const timer = window.setInterval(() => void sendHeartbeat(), intervalMs);
    return () => window.clearInterval(timer);
  }, [examId, attempt, syncTrackHealth, loadAttempt, flushQueuedViolations]);

  useEffect(() => {
    if (!attemptId) return;
    const socket = io({
      withCredentials: true,
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => {
      socket.emit("proctoring:join-attempt", { attemptId });
      // Reconcile latest server-confirmed strike & status after any transient socket reconnect
      void loadAttempt();
    });

    socket.emit("proctoring:join-attempt", { attemptId });

    socket.on(
      "proctoring:event",
      (payload: {
        attemptId?: string;
        violationCount?: number;
        strikeThreshold?: number;
        attemptStatus?: StudentExamAttemptDto["status"];
        event?: { eventType?: string; countedAsStrike?: boolean };
      }) => {
        if (payload?.attemptId !== attemptId) return;
        if (typeof payload.violationCount === "number") {
          setViolationCount(payload.violationCount);
        }
        if (typeof payload.strikeThreshold === "number") {
          setStrikeThreshold(payload.strikeThreshold);
        }
        if (payload.event?.countedAsStrike && payload.event.eventType) {
          setLatestConfirmedEventType(payload.event.eventType);
        }
      },
    );

    socket.on(
      "proctoring:warning",
      (payload: {
        attemptId?: string;
        violationCount?: number;
        strikeThreshold?: number;
        remainingStrikes?: number;
        eventType?: string;
        description?: string;
      }) => {
        if (payload?.attemptId !== attemptId) return;
        if (typeof payload.violationCount === "number") setViolationCount(payload.violationCount);
        if (typeof payload.strikeThreshold === "number") setStrikeThreshold(payload.strikeThreshold);
        if (payload.eventType) setLatestConfirmedEventType(payload.eventType);
        setWarningModal({
          strike: payload.violationCount ?? 1,
          threshold: payload.strikeThreshold ?? 2,
          remaining: payload.remainingStrikes ?? 1,
          eventType: payload.eventType ?? "INTEGRITY_WARNING",
          message: payload.description ?? "An integrity policy warning was recorded.",
        });
      },
    );

    socket.on("proctoring:attempt-paused", (payload: { attemptId?: string; pauseReason?: string }) => {
      if (payload?.attemptId === attemptId) {
        if (payload.pauseReason) setLatestConfirmedEventType(payload.pauseReason);
        void loadAttempt();
      }
    });

    socket.on("exam:attempt-finalized", (payload: { attemptId?: string }) => {
      if (payload?.attemptId === attemptId) {
        intentionalTeardownRef.current = true;
        stopAllMediaTracks();
        void loadAttempt();
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [attemptId, loadAttempt, stopAllMediaTracks]);

  // Clean up debounce timers on unmount
  useEffect(() => {
    const timers = debounceTimersRef.current;
    return () => {
      for (const timerId of Object.values(timers)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const persistAnswer = useCallback(
    async (questionId: string, snapshot?: LocalAnswerState) => {
      if (!examId || !attemptId) return;
      const target = snapshot ?? answersRef.current[questionId];
      if (!target) return;

      const clientSequence = ++seqRef.current;
      setAutosaveStatus("saving");
      setAutosaveError(null);

      try {
        const res = await apiRequest<SaveExamAnswerResultDto>(
          `/student/exams/${examId}/attempts/${attemptId}/answers`,
          {
            method: "PUT",
            body: JSON.stringify({
              questionId,
              selectedOptionIds: target.selectedOptionIds,
              textAnswer: target.textAnswer || null,
              markedForReview: target.markedForReview,
              clientSequence,
            }),
          },
        );

        serverOffsetMsRef.current = Date.parse(res.serverNow) - Date.now();
        dirtyQuestionIdsRef.current.delete(questionId);

        if (!res.staleIgnored) {
          const savedAnswer: StudentExamAnswerDto = res.answer;
          setAnswers((prev) => {
            const current = prev[questionId];
            if (current && current.lastClientSequence > savedAnswer.lastClientSequence) {
              return prev;
            }
            return {
              ...prev,
              [questionId]: {
                selectedOptionIds: savedAnswer.selectedOptionIds,
                textAnswer: savedAnswer.textAnswer ?? "",
                markedForReview: savedAnswer.markedForReview,
                revision: savedAnswer.revision,
                lastClientSequence: savedAnswer.lastClientSequence,
                lastSavedAt: savedAnswer.lastSavedAt,
              },
            };
          });
        }

        setAutosaveStatus("saved");
        setLastSavedLabel(
          new Date().toLocaleTimeString(undefined, {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
        );
      } catch (err) {
        if (
          err instanceof ApiClientError &&
          (err.code === "ATTEMPT_EXPIRED" ||
            err.code === "ATTEMPT_LOCKED" ||
            err.code === "ATTEMPT_PAUSED")
        ) {
          await loadAttempt();
          return;
        }
        setAutosaveStatus("error");
        setAutosaveError(
          err instanceof ApiClientError ? err.message : "Autosave failed. Click Retry Save.",
        );
      }
    },
    [examId, attemptId, loadAttempt],
  );

  const scheduleDebouncedSave = useCallback(
    (questionId: string, nextState: LocalAnswerState, delayMs: number) => {
      dirtyQuestionIdsRef.current.add(questionId);
      const existingTimer = debounceTimersRef.current[questionId];
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        delete debounceTimersRef.current[questionId];
      }

      if (delayMs <= 0) {
        void persistAnswer(questionId, nextState);
        return;
      }

      setAutosaveStatus("saving");
      debounceTimersRef.current[questionId] = window.setTimeout(() => {
        delete debounceTimersRef.current[questionId];
        void persistAnswer(questionId);
      }, delayMs);
    },
    [persistAnswer],
  );

  const flushPendingSaves = useCallback(async () => {
    for (const [qId, timerId] of Object.entries(debounceTimersRef.current)) {
      window.clearTimeout(timerId);
      delete debounceTimersRef.current[qId];
      dirtyQuestionIdsRef.current.add(qId);
    }

    const dirtyIds = Array.from(dirtyQuestionIdsRef.current);
    for (const qId of dirtyIds) {
      await persistAnswer(qId);
    }
  }, [persistAnswer]);

  const interactionBlocked = Boolean(recoveryOverlayOpen || attempt?.status === "PAUSED");

  const handleSelectSingleOption = (questionId: string, optionId: string) => {
    if (interactionBlocked) return;
    const current = answers[questionId] ?? {
      selectedOptionIds: [],
      textAnswer: "",
      markedForReview: false,
      revision: 0,
      lastClientSequence: 0,
      lastSavedAt: null,
    };
    const nextState: LocalAnswerState = {
      ...current,
      selectedOptionIds: [optionId],
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    scheduleDebouncedSave(questionId, nextState, 0);
  };

  const handleToggleMultiOption = (questionId: string, optionId: string) => {
    if (interactionBlocked) return;
    const current = answers[questionId] ?? {
      selectedOptionIds: [],
      textAnswer: "",
      markedForReview: false,
      revision: 0,
      lastClientSequence: 0,
      lastSavedAt: null,
    };
    const exists = current.selectedOptionIds.includes(optionId);
    const nextSelected = exists
      ? current.selectedOptionIds.filter((id) => id !== optionId)
      : [...current.selectedOptionIds, optionId];
    const nextState: LocalAnswerState = {
      ...current,
      selectedOptionIds: nextSelected,
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    scheduleDebouncedSave(questionId, nextState, 0);
  };

  const handleTextAnswerChange = (questionId: string, textAnswer: string) => {
    if (interactionBlocked) return;
    const current = answers[questionId] ?? {
      selectedOptionIds: [],
      textAnswer: "",
      markedForReview: false,
      revision: 0,
      lastClientSequence: 0,
      lastSavedAt: null,
    };
    const nextState: LocalAnswerState = {
      ...current,
      textAnswer,
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    scheduleDebouncedSave(questionId, nextState, 400);
  };

  const handleToggleMarkForReview = (questionId: string) => {
    if (interactionBlocked) return;
    const current = answers[questionId] ?? {
      selectedOptionIds: [],
      textAnswer: "",
      markedForReview: false,
      revision: 0,
      lastClientSequence: 0,
      lastSavedAt: null,
    };
    const nextState: LocalAnswerState = {
      ...current,
      markedForReview: !current.markedForReview,
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    scheduleDebouncedSave(questionId, nextState, 0);
  };

  const handleClearResponse = (questionId: string) => {
    if (interactionBlocked) return;
    const current = answers[questionId] ?? {
      selectedOptionIds: [],
      textAnswer: "",
      markedForReview: false,
      revision: 0,
      lastClientSequence: 0,
      lastSavedAt: null,
    };
    const nextState: LocalAnswerState = {
      ...current,
      selectedOptionIds: [],
      textAnswer: "",
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    scheduleDebouncedSave(questionId, nextState, 0);
  };

  const handleOpenSubmitConfirmation = async () => {
    if (interactionBlocked) return;
    await flushPendingSaves();
    setSubmitDialogOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!examId || !attemptId) return;
    setSubmitting(true);
    intentionalTeardownRef.current = true;
    try {
      await flushPendingSaves();
      const res = await apiRequest<{
        receipt: ExamSubmissionReceiptDto;
        alreadyFinalized: boolean;
      }>(`/student/exams/${examId}/attempts/${attemptId}/submit`, {
        method: "POST",
        body: JSON.stringify({ confirmSubmit: true }),
      });
      setSubmitDialogOpen(false);
      media.stopAllMediaTracks();
      clearPendingProctoringStreams();
      void media.exitFullscreenIfActive();
      pushToast({
        title: "Examination submitted",
        description: `Receipt: ${res.receipt.receiptCode}`,
      });
      await loadAttempt();
    } catch (err) {
      intentionalTeardownRef.current = false;
      pushToast({
        title: "Submission failed",
        description: err instanceof ApiClientError ? err.message : "Could not finalize attempt.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResumeProctoredAttempt = async () => {
    if (!examId || !attemptId || !attempt) return;
    setResuming(true);
    try {
      await flushQueuedViolations();
      const health = media.syncTrackHealth();

      // Re-fetch latest server attempt status if pause transition finished asynchronously
      const latestStatus = attemptRef.current?.status ?? attempt.status;
      if (latestStatus === "PAUSED") {
        const res = await apiRequest<ResumeAttemptResultDto>(
          `/student/exams/${examId}/attempts/${attemptId}/resume`,
          {
            method: "POST",
            body: JSON.stringify({
              cameraActive: health.cameraActive,
              screenShareActive: health.screenShareActive,
              fullscreenActive: health.fullscreenActive,
              displaySurface: media.state.displaySurface,
            }),
          },
        );
        activeFullscreenLossIncidentOpenRef.current = false;
        fullscreenArmedRef.current = Boolean(health.fullscreenActive);
        hydrateFromAttempt(res.attempt);
        setWarningModal(null);
        pushToast({ title: "Proctoring resumed", description: "You may continue your examination." });
      } else {
        const nextSeq = ++hbSeqRef.current;
        const hb = await apiRequest<ExamHeartbeatResultDto>(
          `/student/exams/${examId}/attempts/${attemptId}/heartbeat`,
          {
            method: "POST",
            body: JSON.stringify({
              sequence: nextSeq,
              cameraActive: health.cameraActive,
              screenShareActive: health.screenShareActive,
              fullscreenActive: health.fullscreenActive,
              connectionOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
              clientTimestamp: new Date().toISOString(),
            }),
          },
        );
        setViolationCount(hb.violationCount);
        setStrikeThreshold(hb.strikeThreshold);
        activeFullscreenLossIncidentOpenRef.current = false;
        setWarningModal(null);
        await loadAttempt();
        pushToast({ title: "Media streams verified" });
      }
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        (err.code === "ATTEMPT_LOCKED" || err.code === "ATTEMPT_EXPIRED")
      ) {
        await loadAttempt();
        return;
      }
      pushToast({
        title: "Cannot resume examination",
        description:
          err instanceof ApiClientError
            ? err.message
            : "Restore camera, screen share, and fullscreen first.",
      });
    } finally {
      setResuming(false);
    }
  };

  const summary = useMemo(() => {
    if (!attempt) {
      return { total: 0, answered: 0, unanswered: 0, marked: 0, unansweredRequired: 0 };
    }
    let answered = 0;
    let marked = 0;
    let unansweredRequired = 0;
    for (const q of attempt.questions) {
      const state = answers[q.id];
      const hasAnswer = isQuestionAnswered(state);
      if (hasAnswer) answered += 1;
      if (state?.markedForReview) marked += 1;
      if (q.isRequired && !hasAnswer) unansweredRequired += 1;
    }
    return {
      total: attempt.questions.length,
      answered,
      unanswered: attempt.questions.length - answered,
      marked,
      unansweredRequired,
    };
  }, [attempt, answers]);

  if (loading) {
    return (
      <div className="space-y-4 py-8">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (error || !attempt) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-10">
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {error ?? "Exam attempt could not be loaded."}
        </div>
        <Button asChild variant="outline">
          <Link to="/student/exams">Return to Examinations</Link>
        </Button>
      </div>
    );
  }

  // Terminal / Immutable Receipt View
  if (attempt.isLocked || attempt.receipt) {
    const receipt = attempt.receipt;
    const isAutoSubmittedViolation = receipt?.reason === "VIOLATION_THRESHOLD";

    return (
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <Card>
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
              <ParikshaLogo variant="compact" size="sm" />
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Official Examination Receipt
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant="outline">{attempt.courseCode}</Badge>
              <Badge variant={getAttemptStatusBadgeVariant(attempt.status)}>
                {attempt.status}
              </Badge>
              {!attempt.allowUnproctoredDev && (
                <Badge variant={violationCount >= strikeThreshold ? "destructive" : "outline"}>
                  Final Strikes: {violationCount} / {strikeThreshold}
                </Badge>
              )}
              {attempt.allowUnproctoredDev && (
                <Badge variant="warning">Development Unproctored Mode</Badge>
              )}
            </div>
            <CardTitle className="flex items-center gap-2 text-2xl">
              {isAutoSubmittedViolation ? (
                <ShieldAlert className="h-6 w-6 text-destructive" />
              ) : (
                <CheckCircle2 className="h-6 w-6 text-success" />
              )}
              Examination Finalized
            </CardTitle>
            <CardDescription>
              {attempt.examTitle} (Attempt #{attempt.attemptNumber} · v{attempt.examVersion})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {receipt && (
              <div
                className={`rounded-md border p-3 text-sm ${
                  isAutoSubmittedViolation
                    ? "border-destructive-border bg-destructive-subtle text-destructive-subtle-foreground"
                    : "border-success-border bg-success-subtle text-success-foreground"
                }`}
              >
                {formatFinalizationReasonSummary(receipt.reason, strikeThreshold)}
              </div>
            )}

            {receipt ? (
              <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-xs text-muted-foreground">Submission Receipt Code</span>
                  <p className="font-mono text-base font-semibold">{receipt.receiptCode}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Finalization Reason</span>
                  <p className="font-medium">{receipt.reason}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Started At</span>
                  <p>{formatDateTimeShort(receipt.startedAt)}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Submitted / Locked At</span>
                  <p>{formatDateTimeShort(receipt.submittedAt)}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Questions Answered</span>
                  <p>
                    {receipt.answeredCount} / {receipt.totalQuestions}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Maximum Marks</span>
                  <p>{receipt.totalMarks}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                This attempt is locked in {attempt.status} state.
              </p>
            )}

            <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
              Answers and submission snapshots are locked immutably on the server. Detailed scores and answer feedback are held until institutional results publication.
            </div>

            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to="/student/exams">Return to Examinations</Link>
              </Button>
              {examId && (
                <Button asChild variant="outline">
                  <Link to={`/student/exams/${examId}/history`}>View All Attempts &amp; Receipts</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentQuestion = attempt.questions[currentIndex];
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;
  const remainingStrikes = Math.max(0, strikeThreshold - violationCount);
  const recoveryRequirementsList: string[] = [];
  if (attempt.policy.requireWebcam && !media.state.cameraActive) {
    recoveryRequirementsList.push("camera stream");
  }
  if (attempt.policy.requireScreenShare && !media.state.screenShareActive) {
    recoveryRequirementsList.push("screen sharing");
  }
  if (attempt.policy.requireFullscreen && !media.state.fullscreenActive) {
    recoveryRequirementsList.push("fullscreen");
  }
  const recoveryInstructionLabel =
    recoveryRequirementsList.length > 0
      ? `Restore ${recoveryRequirementsList.join(", ")} to continue.`
      : "Click Resume Examination below to continue.";

  const observedRecoveryEvent =
    attempt.pauseReason ?? warningModal?.eventType ?? latestConfirmedEventType;

  return (
    <div className="space-y-4">
      {/* Sticky Top Exam Header */}
      <div className="sticky top-0 z-20 rounded-lg border bg-card p-3 shadow-sm md:p-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <ParikshaLogo variant="monogram" size="sm" decorative className="mt-0.5 hidden sm:inline-flex" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{attempt.courseCode}</Badge>
                <Badge variant="outline">Attempt #{attempt.attemptNumber}</Badge>
                {attempt.status === "PAUSED" && (
                  <Badge variant="warning">PAUSED · RECOVERY REQUIRED</Badge>
                )}
                {attempt.allowUnproctoredDev && (
                  <Badge variant="warning">Development-Only Unproctored Mode</Badge>
                )}
              </div>
              <h1 className="text-lg font-semibold leading-tight">{attempt.examTitle}</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Network & Autosave Indicator */}
            <div className="flex items-center gap-2 rounded-md border border-border bg-background/60 px-2.5 py-1.5 text-xs">
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5 text-success" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-destructive" />
              )}
              <span>
                {!isOnline
                  ? "Offline"
                  : autosaveStatus === "saving"
                    ? "Saving..."
                    : autosaveStatus === "error"
                      ? "Save failed"
                      : autosaveStatus === "saved" && lastSavedLabel
                        ? `Saved ${lastSavedLabel}`
                        : "Server synced"}
              </span>
              {autosaveStatus === "error" && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1.5 text-xs"
                  onClick={() => void flushPendingSaves()}
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry Save
                </Button>
              )}
            </div>

            {/* Authoritative Server Countdown */}
            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-base font-semibold tabular-nums ${
                remainingSeconds <= 60
                  ? "border-destructive-border bg-destructive-subtle text-destructive-subtle-foreground"
                  : remainingSeconds <= 300
                    ? "border-warning-border bg-warning-subtle text-warning-foreground"
                    : "border-border bg-muted/45 text-foreground"
              }`}
              aria-label="Time remaining"
            >
              <Clock className="h-4 w-4" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>

            <Button
              variant="outline"
              size="sm"
              disabled={interactionBlocked}
              onClick={() => void handleOpenSubmitConfirmation()}
            >
              <Send className="h-4 w-4" />
              Submit Exam
            </Button>
          </div>
        </div>

        {/* Proctoring Status & Authoritative Telemetry Bar */}
        {(!attempt.allowUnproctoredDev || violationCount > 0 || telemetryError || autosaveError) && (
          <div
            className={`mt-2.5 flex flex-wrap items-center gap-2 rounded border px-3 py-1.5 text-xs ${
              violationCount > 0 || telemetryError
                ? "border-destructive/40 bg-destructive/5 text-foreground"
                : "bg-muted/40 text-muted-foreground"
            }`}
          >
            <ShieldAlert
              className={`h-3.5 w-3.5 shrink-0 ${
                violationCount > 0 || telemetryError ? "text-destructive" : "text-warning"
              }`}
            />
            <span>{attempt.preflight.bannerLabel}</span>

            {!attempt.allowUnproctoredDev && (
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    telemetryError
                      ? "warning"
                      : violationCount > 0
                        ? "destructive"
                        : "outline"
                  }
                  aria-live="polite"
                >
                  {telemetryError
                    ? `Strikes: ${violationCount} / ${strikeThreshold} (Sync Pending)`
                    : `Strikes: ${violationCount} / ${strikeThreshold}`}
                </Badge>
                {attempt.policy.requireWebcam && (
                  <Badge variant={media.state.cameraActive ? "success" : "destructive"}>
                    <Camera className="mr-1 h-3 w-3" />
                    {media.state.cameraActive ? "Cam Live" : "Cam Off"}
                  </Badge>
                )}
                {attempt.policy.requireScreenShare && (
                  <Badge variant={media.state.screenShareActive ? "success" : "destructive"}>
                    <Monitor className="mr-1 h-3 w-3" />
                    {media.state.screenShareActive ? "Screen Shared" : "Screen Stopped"}
                  </Badge>
                )}
                {attempt.policy.requireFullscreen && (
                  <Badge variant={media.state.fullscreenActive ? "success" : "destructive"}>
                    <Maximize2 className="mr-1 h-3 w-3" />
                    {media.state.fullscreenActive ? "Fullscreen Active" : "Fullscreen Exited"}
                  </Badge>
                )}
              </div>
            )}

            {autosaveError && <span className="text-destructive">{autosaveError}</span>}
          </div>
        )}

        {telemetryError && (
          <div
            role="alert"
            className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            <span>{telemetryError}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={telemetrySyncing}
              onClick={() => void flushQueuedViolations()}
            >
              <RefreshCw className="h-3 w-3" />
              Retry Telemetry Sync
            </Button>
          </div>
        )}

        {lockdownNotice && (
          <div className="mt-2 rounded border border-warning-border bg-warning-subtle px-3 py-1.5 text-xs text-warning-foreground">
            {lockdownNotice}
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Question Navigation Palette + Local Webcam Monitor */}
        <div className="order-2 h-fit space-y-4 lg:order-1 lg:col-span-4 xl:col-span-3">
          {!attempt.allowUnproctoredDev && attempt.policy.requireWebcam && media.state.cameraStream && (
            <div className="overflow-hidden rounded-lg border bg-card">
              <video
                ref={webcamThumbRef}
                autoPlay
                playsInline
                muted
                aria-label="Active webcam proctoring preview"
                className="aspect-video w-full object-cover"
              />
              <div className="border-t px-2.5 py-1.5 text-center text-xs text-muted-foreground">
                Local preview · Not uploaded
              </div>
            </div>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Question Palette</CardTitle>
              <CardDescription className="text-xs tabular-nums">
                {summary.answered} answered · {summary.unanswered} remaining · {summary.marked} marked
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-5 gap-2">
                {attempt.questions.map((q, idx) => {
                  const state = answers[q.id];
                  const answered = isQuestionAnswered(state);
                  const marked = Boolean(state?.markedForReview);
                  const isCurrent = idx === currentIndex;

                  return (
                    <button
                      key={q.id}
                      type="button"
                      disabled={interactionBlocked}
                      aria-label={`Jump to question ${idx + 1}${q.isRequired ? " (Required)" : ""}`}
                      aria-current={isCurrent ? "true" : undefined}
                      onClick={() => setCurrentIndex(idx)}
                      className={`relative flex h-10 cursor-pointer items-center justify-center rounded-md border font-mono text-sm font-medium tabular-nums transition-colors disabled:opacity-50 ${
                        isCurrent
                          ? "border-primary bg-primary text-primary-foreground ring-2 ring-primary/35"
                          : marked
                            ? "border-champagne-border bg-champagne text-champagne-foreground"
                            : answered
                              ? "border-success-border bg-success-subtle text-success-foreground"
                              : "border-border bg-background hover:bg-muted"
                      }`}
                    >
                      {idx + 1}
                      {q.isRequired && (
                        <span aria-hidden="true" className="absolute right-1 top-0.5 text-xs font-bold">
                          *
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded border border-success-border bg-success-subtle" />
                  Answered
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded border border-champagne-border bg-champagne" />
                  Marked for Review
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded border border-border bg-background" />
                  Unanswered
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-3 w-3 items-center justify-center font-mono text-xs font-bold text-foreground">
                    *
                  </span>
                  Required question
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Active Question Canvas */}
        <div className="order-1 lg:order-2 lg:col-span-8 xl:col-span-9">
          {currentQuestion ? (
            <Card>
              <CardHeader className="border-b pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="default">
                      Question {currentIndex + 1} of {attempt.questions.length}
                    </Badge>
                    <Badge variant="outline">
                      {formatQuestionTypeLabel(currentQuestion.type)}
                    </Badge>
                    <Badge variant="outline">+{currentQuestion.marks} marks</Badge>
                    {currentQuestion.negativeMarks > 0 && (
                      <Badge variant="warning">-{currentQuestion.negativeMarks} penalty</Badge>
                    )}
                    {currentQuestion.isRequired && <Badge variant="destructive">Required</Badge>}
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={interactionBlocked}
                    variant={currentAnswer?.markedForReview ? "champagne" : "outline"}
                    onClick={() => handleToggleMarkForReview(currentQuestion.id)}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {currentAnswer?.markedForReview ? "Marked for Review" : "Mark for Review"}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-6 pt-6">
                <div
                  className={`max-w-[72ch] text-[16px] md:text-[17px] font-medium leading-[1.65] whitespace-pre-wrap break-words ${
                    isProctoredActive && attempt.policy.restrictTextSelection ? "select-none" : ""
                  }`}
                >
                  {currentQuestion.prompt}
                </div>

                {!isSubjectiveQuestionType(currentQuestion.type) ? (
                  <div className="space-y-2.5">
                    {currentQuestion.options.map((opt) => {
                      const selected =
                        currentAnswer?.selectedOptionIds.includes(opt.id) ?? false;
                      const isMulti = currentQuestion.type === QuestionType.MULTIPLE_SELECT;

                      return (
                        <label
                          key={opt.id}
                          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 text-sm transition-colors ${
                            selected
                              ? "border-primary bg-primary/5 font-medium"
                              : "border-border hover:bg-muted/40"
                          }`}
                        >
                          <input
                            type={isMulti ? "checkbox" : "radio"}
                            name={`question-${currentQuestion.id}`}
                            className="mt-1"
                            disabled={interactionBlocked}
                            checked={selected}
                            onChange={() =>
                              isMulti
                                ? handleToggleMultiOption(currentQuestion.id, opt.id)
                                : handleSelectSingleOption(currentQuestion.id, opt.id)
                            }
                          />
                          <span className="font-semibold">{opt.label}.</span>
                          <span className="flex-1">{opt.text}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <textarea
                      aria-label={`Answer for question ${currentIndex + 1}`}
                      rows={currentQuestion.type === QuestionType.SUBJECTIVE_LONG ? 10 : 4}
                      disabled={interactionBlocked}
                      className="w-full rounded-md border border-input bg-background px-3 py-2.5 text-base leading-relaxed placeholder:text-muted-foreground disabled:opacity-60 md:text-sm"
                      placeholder="Write your response here. Your answer autosaves directly to the server..."
                      value={currentAnswer?.textAnswer ?? ""}
                      onChange={(e) =>
                        handleTextAnswerChange(currentQuestion.id, e.target.value)
                      }
                    />
                    <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
                      <span>
                        {(currentAnswer?.textAnswer ?? "").trim()
                          ? `${(currentAnswer?.textAnswer ?? "").trim().split(/\s+/).length} words`
                          : "0 words"}
                      </span>
                      <span>{(currentAnswer?.textAnswer ?? "").length} characters</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!isQuestionAnswered(currentAnswer) || interactionBlocked}
                    onClick={() => handleClearResponse(currentQuestion.id)}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Clear Response
                  </Button>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={currentIndex === 0 || interactionBlocked}
                      onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    {currentIndex < attempt.questions.length - 1 ? (
                      <Button
                        type="button"
                        disabled={interactionBlocked}
                        onClick={() =>
                          setCurrentIndex((i) => Math.min(attempt.questions.length - 1, i + 1))
                        }
                      >
                        Next
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        disabled={interactionBlocked}
                        onClick={() => void handleOpenSubmitConfirmation()}
                      >
                        <Send className="h-4 w-4" />
                        Review &amp; Submit
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      {/* Submission Confirmation Dialog */}
      <Dialog open={submitDialogOpen} onOpenChange={setSubmitDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Examination Submission</DialogTitle>
            <DialogDescription>
              Once submitted, your attempt is locked immutably and cannot be modified.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/30 p-3 text-center tabular-nums">
              <div>
                <div className="font-mono text-lg font-semibold text-success">{summary.answered}</div>
                <div className="text-xs text-muted-foreground">Answered</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-warning">{summary.marked}</div>
                <div className="text-xs text-muted-foreground">Marked</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold">{summary.unanswered}</div>
                <div className="text-xs text-muted-foreground">Unanswered</div>
              </div>
            </div>

            {summary.unansweredRequired > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-warning-border bg-warning-subtle p-3 text-xs text-warning-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {summary.unansweredRequired} required question(s) are still unanswered.
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubmitDialogOpen(false)}
              >
                Continue Attempt
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSubmit()}
              >
                {submitting ? "Submitting..." : "Confirm Final Submit"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Non-Pausing Integrity Warning Modal (e.g., right-click, clipboard, or focus loss when fullscreen remained active) */}
      <Dialog
        open={warningModal !== null && !recoveryOverlayOpen}
        onOpenChange={(open) => !open && setWarningModal(null)}
      >
        <DialogContent>
          <DialogHeader>
            <p className="text-xs font-bold uppercase tracking-wider text-destructive">
              INTEGRITY WARNING — STRIKE {warningModal?.strike} OF {warningModal?.threshold}
            </p>
            <DialogTitle className="flex items-center gap-2 text-warning-foreground">
              <AlertTriangle className="h-5 w-5 text-warning" />
              Proctoring Integrity Warning (Strike {warningModal?.strike} of {warningModal?.threshold})
            </DialogTitle>
            <DialogDescription>
              Observed event: {formatObservedEventLabel(warningModal?.eventType)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-xs text-foreground">
              Your examination has recorded{" "}
              {warningModal?.strike === 1
                ? "one integrity violation."
                : `${warningModal?.strike ?? 1} integrity violations.`}
            </p>
            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-xs">
              <span>Remaining examination time</span>
              <strong className="font-mono">{formatCountdown(remainingSeconds)}</strong>
            </div>
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {warningModal?.remaining === 1 ? (
                <span>
                  Another qualifying violation will automatically submit your examination (
                  <strong>1</strong> strike remaining before server-authoritative auto-submission).
                </span>
              ) : (
                <span>
                  Remaining strikes before server-authoritative auto-submission:{" "}
                  <strong>{warningModal?.remaining ?? 0}</strong>.
                </span>
              )}
            </div>
            <div className="flex justify-end">
              <Button type="button" onClick={() => setWarningModal(null)}>
                Acknowledge &amp; Continue Examination
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Non-Bypassable Media / Fullscreen Recovery & Server-Confirmed Strike Warning Overlay */}
      <Dialog open={recoveryOverlayOpen} onOpenChange={() => {}}>
        <DialogContent
          hideCloseButton
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader className="space-y-1.5">
            {violationCount > 0 && (
              <p
                role="status"
                className="text-xs font-bold uppercase tracking-wider text-destructive"
              >
                INTEGRITY WARNING — STRIKE {violationCount} OF {strikeThreshold}
              </p>
            )}
            <DialogTitle className="flex items-center gap-2 text-warning-foreground">
              <PauseCircle className="h-5 w-5 shrink-0 text-warning" />
              {attempt.status === "PAUSED"
                ? observedRecoveryEvent === "FULLSCREEN_EXIT" ||
                  (!media.state.fullscreenActive &&
                    (!attempt.policy.requireWebcam || media.state.cameraActive) &&
                    (!attempt.policy.requireScreenShare || media.state.screenShareActive))
                  ? "Examination Attempt Paused — Fullscreen Recovery Required"
                  : "Examination Attempt Paused — Media Recovery Required"
                : "Re-Verify Required Proctoring Streams"}
            </DialogTitle>
            <DialogDescription>
              Observed event: {formatObservedEventLabel(observedRecoveryEvent)}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            {telemetrySyncing && violationCount === 0 && (
              <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                Confirming integrity telemetry with server...
              </div>
            )}

            {telemetryError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-xs text-destructive"
              >
                {telemetryError}
              </div>
            )}

            {violationCount > 0 && (
              <div
                role="alert"
                className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
              >
                <p className="font-semibold">
                  Your examination has recorded{" "}
                  {violationCount === 1
                    ? "one integrity violation."
                    : `${violationCount} integrity violations.`}
                </p>
                <p>
                  {recoveryInstructionLabel}{" "}
                  {remainingStrikes === 1
                    ? "Another qualifying violation will automatically submit your examination."
                    : `${remainingStrikes} qualifying violation(s) remain before automatic submission.`}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-xs">
              <span>Remaining examination time (server clock continues)</span>
              <strong className="font-mono text-sm">{formatCountdown(remainingSeconds)}</strong>
            </div>

            <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-xs">
              {attempt.policy.requireWebcam && (
                <div className="flex items-center justify-between gap-2">
                  <span>Camera Stream: {media.state.cameraActive ? "Active" : "Missing"}</span>
                  {!media.state.cameraActive && (
                    <Button size="sm" variant="outline" onClick={() => void media.requestCamera()}>
                      Enable Camera
                    </Button>
                  )}
                </div>
              )}
              {attempt.policy.requireScreenShare && (
                <div className="flex items-center justify-between gap-2">
                  <span>Screen Share: {media.state.screenShareActive ? "Active" : "Stopped"}</span>
                  {!media.state.screenShareActive && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void media.requestScreenShare(attempt.policy.allowedScreenSurface)}
                    >
                      Share Screen
                    </Button>
                  )}
                </div>
              )}
              {attempt.policy.requireFullscreen && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span>Fullscreen: {media.state.fullscreenActive ? "Active" : "Exited"}</span>
                    {!media.state.fullscreenActive && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void media.requestFullscreen()}
                      >
                        Enter Fullscreen
                      </Button>
                    )}
                  </div>
                  {media.state.windowMaximizedOnly && !media.state.fullscreenActive && (
                    <p className="text-xs text-warning-foreground">
                      Window fullscreen detected, but document fullscreen is required. Click Enter Fullscreen.
                    </p>
                  )}
                </div>
              )}
            </div>

            {media.state.lastError && (
              <p className="text-xs text-destructive">{media.state.lastError}</p>
            )}

            <div className="flex justify-end gap-2">
              {telemetryError && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={telemetrySyncing}
                  onClick={() => void flushQueuedViolations()}
                >
                  Retry Sync
                </Button>
              )}
              <Button
                type="button"
                disabled={missingRequiredMedia || resuming || telemetrySyncing}
                onClick={() => void handleResumeProctoredAttempt()}
              >
                {resuming ? "Resuming..." : "Resume Examination"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
