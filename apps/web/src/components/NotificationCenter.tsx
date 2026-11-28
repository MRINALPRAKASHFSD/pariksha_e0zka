import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  CheckCheck,
  ClipboardCheck,
  FileText,
  GraduationCap,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import type {
  ExamSummaryDto,
  IntegrityEventDto,
  PaginatedResult,
  StudentDashboardStatsDto,
  StudentExamListItemDto,
  StudentResultsDashboardDto,
  TeacherCourseAnalyticsDto,
  TeacherDashboardStatsDto,
} from "@pariksha/shared";
import { useAuth } from "@/context/auth-context";
import { apiRequest } from "@/lib/api";
import { formatDateTimeShort } from "@/lib/examUi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface AcademicNotificationItem {
  id: string;
  category:
    | "Exam Approval"
    | "Exam Availability"
    | "Retake Authorized"
    | "Assignment Deadline"
    | "Published Result"
    | "Evaluation Task"
    | "Integrity Alert";
  title: string;
  detail: string;
  timestamp: string | null;
  href: string;
  tone: "primary" | "success" | "warning" | "destructive";
}

export function NotificationCenter({ disabled = false }: { disabled?: boolean }) {
  const { status, user } = useAuth();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [items, setItems] = useState<AcademicNotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Reset session-scoped read state whenever authenticated identity changes
  useEffect(() => {
    setReadIds(new Set());
    setItems([]);
  }, [user?.id]);

  const loadNotifications = useCallback(async () => {
    if (disabled || status !== "authenticated" || !user || user.mustChangePassword) {
      setItems([]);
      return;
    }

    setLoading(true);
    try {
      const derived: AcademicNotificationItem[] = [];

      if (user.role === "ADMIN") {
        const [pendingExams, strikeEvents] = await Promise.all([
          apiRequest<PaginatedResult<ExamSummaryDto>>(
            "/admin/exams?page=1&pageSize=8&status=PENDING_APPROVAL",
            { skipAuthRedirect: true },
          ).catch(() => null),
          apiRequest<PaginatedResult<IntegrityEventDto>>(
            "/admin/proctoring/events?page=1&pageSize=6&severity=CRITICAL",
            { skipAuthRedirect: true },
          ).catch(() => null),
        ]);

        for (const ex of pendingExams?.items ?? []) {
          derived.push({
            id: `adm-pending-${ex.id}-v${ex.version}`,
            category: "Exam Approval",
            title: `${ex.courseCode}: ${ex.title}`,
            detail: `Submitted by ${ex.teacherName} for schedule & proctoring approval (${ex.questionCount} questions).`,
            timestamp: ex.windowStart,
            href: `/admin/exams/${ex.id}`,
            tone: "warning",
          });
        }

        for (const ev of strikeEvents?.items ?? []) {
          derived.push({
            id: `adm-strike-${ev.id}`,
            category: "Integrity Alert",
            title: `${ev.eventType} (${ev.studentName ?? "Candidate"})`,
            detail: ev.description,
            timestamp: ev.occurredAt,
            href: "/admin/proctoring?tab=events",
            tone: "destructive",
          });
        }
      } else if (user.role === "TEACHER") {
        const [dash, examAnalytics, exams] = await Promise.all([
          apiRequest<TeacherDashboardStatsDto>("/teacher/dashboard", {
            skipAuthRedirect: true,
          }).catch(() => null),
          apiRequest<TeacherCourseAnalyticsDto>("/teacher/exams/analytics", {
            skipAuthRedirect: true,
          }).catch(() => null),
          apiRequest<PaginatedResult<ExamSummaryDto>>("/teacher/exams?page=1&pageSize=12", {
            skipAuthRedirect: true,
          }).catch(() => null),
        ]);

        for (const ex of examAnalytics?.exams ?? []) {
          if (ex.pendingSubjectiveCount > 0) {
            derived.push({
              id: `tch-subj-${ex.examId}-${ex.pendingSubjectiveCount}`,
              category: "Evaluation Task",
              title: `${ex.courseCode}: ${ex.pendingSubjectiveCount} subjective response(s) awaiting grading`,
              detail: `${ex.title} · ${ex.finalizedAttemptsCount} finalized attempt(s).`,
              timestamp: null,
              href: `/teacher/exams/${ex.examId}`,
              tone: "warning",
            });
          }
        }

        if (dash && dash.counts.awaitingGrading > 0) {
          derived.push({
            id: `tch-asn-grading-${dash.counts.awaitingGrading}`,
            category: "Evaluation Task",
            title: `${dash.counts.awaitingGrading} assignment submission(s) awaiting review`,
            detail: "Review uploaded coursework and release written feedback.",
            timestamp: dash.recentSubmissions[0]?.submittedAt ?? null,
            href: "/teacher/assignments",
            tone: "primary",
          });
        }

        for (const ex of exams?.items ?? []) {
          if (ex.status === "APPROVED" || ex.status === "ACTIVE") {
            derived.push({
              id: `tch-approved-${ex.id}-${ex.status}`,
              category: "Exam Approval",
              title: `${ex.title} is ${ex.status}`,
              detail: `${ex.courseCode} · Window ${formatDateTimeShort(ex.windowStart)}.`,
              timestamp: ex.windowStart,
              href: `/teacher/exams/${ex.id}`,
              tone: "success",
            });
          } else if (ex.status === "REJECTED") {
            derived.push({
              id: `tch-rejected-${ex.id}-v${ex.version}`,
              category: "Exam Approval",
              title: `${ex.title} returned for revision`,
              detail: ex.rejectionReason ?? "Review administrator remarks and resubmit.",
              timestamp: ex.windowStart,
              href: `/teacher/exams/${ex.id}`,
              tone: "destructive",
            });
          }
        }
      } else {
        const [exams, dash, results] = await Promise.all([
          apiRequest<PaginatedResult<StudentExamListItemDto>>(
            "/student/exams?page=1&pageSize=15&filter=all",
            { skipAuthRedirect: true },
          ).catch(() => null),
          apiRequest<StudentDashboardStatsDto>("/student/dashboard", {
            skipAuthRedirect: true,
          }).catch(() => null),
          apiRequest<StudentResultsDashboardDto>("/student/results", {
            skipAuthRedirect: true,
          }).catch(() => null),
        ]);

        for (const ex of exams?.items ?? []) {
          if (ex.eligibilityStatus === "RETAKE_AUTHORIZED") {
            derived.push({
              id: `stu-retake-${ex.id}-${ex.attemptsUsed}`,
              category: "Retake Authorized",
              title: `Retake authorized: ${ex.title}`,
              detail: `${ex.courseCode} · Administrator granted ${ex.attemptsRemaining} additional attempt(s).`,
              timestamp: ex.windowEnd,
              href: "/student/exams",
              tone: "success",
            });
          } else if (ex.canResume || ex.canStart) {
            derived.push({
              id: `stu-avail-${ex.id}-${ex.eligibilityStatus}`,
              category: "Exam Availability",
              title: `${ex.canResume ? "Resume active attempt" : "Examination open"}: ${ex.title}`,
              detail: `${ex.courseCode} · Closes ${formatDateTimeShort(ex.windowEnd)}.`,
              timestamp: ex.windowStart,
              href: "/student/exams",
              tone: "primary",
            });
          }
        }

        for (const dl of dash?.upcomingDeadlines ?? []) {
          if (!dl.submitted) {
            derived.push({
              id: `stu-dl-${dl.id}`,
              category: "Assignment Deadline",
              title: `Upcoming due date: ${dl.title}`,
              detail: `${dl.courseCode} · Due ${formatDateTimeShort(dl.dueAt)}.`,
              timestamp: dl.dueAt,
              href: `/student/assignments/${dl.id}`,
              tone: "warning",
            });
          }
        }

        for (const res of results?.results.slice(0, 4) ?? []) {
          derived.push({
            id: `stu-res-${res.resultId}`,
            category: "Published Result",
            title: `Result published: ${res.examTitle}`,
            detail: `${res.courseCode} · Official score ${res.obtainedMarks}/${res.totalMarks} (${res.percentage}%).`,
            timestamp: res.publishedAt,
            href: `/student/results/${res.examId}`,
            tone: "success",
          });
        }
      }

      setItems(derived);
    } finally {
      setLoading(false);
    }
  }, [disabled, status, user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  const unreadCount = useMemo(
    () => items.filter((item) => !readIds.has(item.id)).length,
    [items, readIds],
  );

  const visibleItems = useMemo(
    () => (filter === "unread" ? items.filter((item) => !readIds.has(item.id)) : items),
    [filter, items, readIds],
  );

  if (disabled || status !== "authenticated" || !user || user.mustChangePassword) {
    return null;
  }

  const getCategoryIcon = (category: AcademicNotificationItem["category"]) => {
    switch (category) {
      case "Published Result":
        return GraduationCap;
      case "Retake Authorized":
        return RotateCcw;
      case "Assignment Deadline":
        return FileText;
      case "Integrity Alert":
        return ShieldAlert;
      default:
        return ClipboardCheck;
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={
          unreadCount > 0
            ? `Academic notifications — ${unreadCount} unread`
            : "Academic notifications"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        className="relative px-2.5"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-[10px] font-semibold text-primary-foreground">
            {unreadCount}
          </span>
        )}
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Academic Notification Center"
          className="absolute right-0 z-40 mt-2 w-80 sm:w-96 rounded-lg border border-border bg-popover text-popover-foreground shadow-overlay"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <p className="font-display text-sm font-semibold">Academic Notifications</p>
              <p className="text-[11px] text-muted-foreground">
                Live role-authorized activity ({unreadCount} unread)
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label="Refresh notifications"
                onClick={() => void loadNotifications()}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              </Button>
              {unreadCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setReadIds(new Set(items.map((item) => item.id)))}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark read
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 border-b border-border bg-muted/30 px-4 py-2">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={cn(
                "cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors",
                filter === "all"
                  ? "bg-card text-foreground shadow-card"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={cn(
                "cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors",
                filter === "unread"
                  ? "bg-card text-foreground shadow-card"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Unread ({unreadCount})
            </button>
          </div>

          <div className="max-h-80 divide-y divide-border overflow-y-auto">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                <Bell className="mx-auto mb-2 h-6 w-6 opacity-45" aria-hidden="true" />
                <p className="font-medium text-foreground">
                  {filter === "unread"
                    ? "All academic notifications read"
                    : "No active academic notifications"}
                </p>
                <p className="mt-0.5">
                  Verified approvals, deadlines, retakes, and released results appear here automatically.
                </p>
              </div>
            ) : (
              visibleItems.map((item) => {
                const Icon = getCategoryIcon(item.category);
                const isUnread = !readIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setReadIds((prev) => new Set(prev).add(item.id));
                      setOpen(false);
                      navigate(item.href);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/45",
                      isUnread && "bg-primary/5",
                    )}
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-primary">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex items-center justify-between gap-2">
                        <Badge
                          variant={
                            item.tone === "success"
                              ? "success"
                              : item.tone === "warning"
                                ? "champagne"
                                : item.tone === "destructive"
                                  ? "destructive"
                                  : "default"
                          }
                          className="text-[10px]"
                        >
                          {item.category}
                        </Badge>
                        {isUnread && (
                          <span
                            aria-label="Unread"
                            className="h-2 w-2 shrink-0 rounded-full bg-primary"
                          />
                        )}
                      </span>
                      <span className="block text-xs font-semibold text-foreground">
                        {item.title}
                      </span>
                      <span className="block text-xs text-muted-foreground leading-relaxed">
                        {item.detail}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
