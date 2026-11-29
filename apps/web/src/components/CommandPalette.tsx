import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Command,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Moon,
  Rows3,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
} from "lucide-react";
import type {
  AdminUsersListResponse,
  AssignmentSummaryDto,
  AuditLogDto,
  CourseSummaryDto,
  ExamSummaryDto,
  PaginatedResult,
  StudentExamListItemDto,
  StudentResultsDashboardDto,
} from "@pariksha/shared";
import { useAuth } from "@/context/auth-context";
import { useTheme } from "@/context/theme-context";
import { apiRequest } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface CommandEntry {
  id: string;
  group: "Pages" | "Quick Actions" | "Courses" | "Examinations" | "Academic Records";
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
}

export function CommandPalette({ open, onOpenChange, disabled = false }: CommandPaletteProps) {
  const { status, user } = useAuth();
  const { theme, toggleTheme, density, setDensity } = useTheme();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteItems, setRemoteItems] = useState<CommandEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const closeAndRun = useCallback(
    (fn: () => void) => {
      onOpenChange(false);
      setQuery("");
      fn();
    },
    [onOpenChange],
  );

  const staticEntries: CommandEntry[] = useMemo(() => {
    if (disabled) return [];

    if (status !== "authenticated" || !user) {
      return [
        {
          id: "pub-overview",
          group: "Pages",
          title: "Platform Overview",
          subtitle: "Institutional architecture and security model",
          icon: LayoutDashboard,
          onSelect: () => closeAndRun(() => navigate("/")),
        },
        {
          id: "pub-login",
          group: "Pages",
          title: "Institutional Sign In",
          subtitle: "Authenticate into Admin, Faculty, or Candidate portal",
          icon: KeyRound,
          onSelect: () => closeAndRun(() => navigate("/login")),
        },
        {
          id: "pub-security",
          group: "Pages",
          title: "Proctoring & Browser Limits",
          subtitle: "Privacy commitments and browser sandbox documentation",
          icon: ShieldCheck,
          onSelect: () => closeAndRun(() => navigate("/security")),
        },
        {
          id: "act-theme",
          group: "Quick Actions",
          title: `Switch to ${theme === "light" ? "Dark" : "Light"} Theme`,
          subtitle: "Toggle Warm Ivory or Obsidian Graphite surface mode",
          icon: theme === "light" ? Moon : Sun,
          onSelect: () => closeAndRun(() => toggleTheme()),
        },
      ];
    }

    const commonActions: CommandEntry[] = [
      {
        id: "act-theme",
        group: "Quick Actions",
        title: `Switch to ${theme === "light" ? "Dark" : "Light"} Theme`,
        subtitle: "Toggle Warm Ivory or Obsidian Graphite theme",
        icon: theme === "light" ? Moon : Sun,
        onSelect: () => closeAndRun(() => toggleTheme()),
      },
      {
        id: "act-density",
        group: "Quick Actions",
        title: `Use ${density === "compact" ? "Comfortable" : "Compact"} Workspace Density`,
        subtitle: "Adjust table row spacing across management views",
        icon: Rows3,
        onSelect: () =>
          closeAndRun(() => setDensity(density === "compact" ? "comfortable" : "compact")),
      },
    ];

    if (user.role === "ADMIN") {
      return [
        {
          id: "adm-home",
          group: "Pages",
          title: "Admin Overview",
          subtitle: "Institutional command center and approval queue",
          icon: LayoutDashboard,
          onSelect: () => closeAndRun(() => navigate("/admin")),
        },
        {
          id: "adm-courses",
          group: "Pages",
          title: "Courses & Enrollments",
          subtitle: "Manage academic courses, faculty assignments, and rosters",
          icon: BookOpen,
          onSelect: () => closeAndRun(() => navigate("/admin/courses")),
        },
        {
          id: "adm-exams",
          group: "Pages",
          title: "Examination Control Center",
          subtitle: "Approve drafts, schedule windows, and manage retake policies",
          icon: ClipboardCheck,
          onSelect: () => closeAndRun(() => navigate("/admin/exams")),
        },
        {
          id: "adm-calendar",
          group: "Pages",
          title: "Academic Calendar",
          subtitle: "Consolidated institutional examination schedule",
          icon: CalendarDays,
          onSelect: () => closeAndRun(() => navigate("/admin/calendar")),
        },
        {
          id: "adm-proctoring",
          group: "Pages",
          title: "Proctoring Control",
          subtitle: "Live attempt monitor, strike policies, and integrity events",
          icon: ShieldAlert,
          onSelect: () => closeAndRun(() => navigate("/admin/proctoring")),
        },
        {
          id: "adm-analytics",
          group: "Pages",
          title: "Institutional Analytics",
          subtitle: "Published score distributions and pass rates",
          icon: BarChart3,
          onSelect: () => closeAndRun(() => navigate("/admin/analytics")),
        },
        {
          id: "adm-users",
          group: "Pages",
          title: "User Management",
          subtitle: "Provision accounts, reset passwords, and revoke sessions",
          icon: Users,
          onSelect: () => closeAndRun(() => navigate("/admin/users")),
        },
        {
          id: "adm-audit",
          group: "Pages",
          title: "Audit Logs",
          subtitle: "Immutable security, grading, and governance trail",
          icon: ScrollText,
          onSelect: () => closeAndRun(() => navigate("/admin/audit-logs")),
        },
        {
          id: "adm-health",
          group: "Pages",
          title: "System Health",
          subtitle: "PostgreSQL latency, active sessions, and security posture",
          icon: Activity,
          onSelect: () => closeAndRun(() => navigate("/admin/system-health")),
        },
        {
          id: "adm-sec",
          group: "Pages",
          title: "Account & Password",
          subtitle: "Credentials and workspace appearance settings",
          icon: KeyRound,
          onSelect: () => closeAndRun(() => navigate("/settings/security")),
        },
        {
          id: "act-live-monitor",
          group: "Quick Actions",
          title: "Monitor Live Examination Attempts",
          subtitle: "Jump directly to active & paused candidate sessions",
          icon: ShieldCheck,
          onSelect: () => closeAndRun(() => navigate("/admin/proctoring?tab=attempts")),
        },
        ...commonActions,
      ];
    }

    if (user.role === "TEACHER") {
      return [
        {
          id: "tch-home",
          group: "Pages",
          title: "Teacher Dashboard",
          subtitle: "Evaluation queue, grading progress, and teaching tasks",
          icon: LayoutDashboard,
          onSelect: () => closeAndRun(() => navigate("/teacher")),
        },
        {
          id: "tch-courses",
          group: "Pages",
          title: "My Courses",
          subtitle: "Assigned courses and enrolled student rosters",
          icon: BookOpen,
          onSelect: () => closeAndRun(() => navigate("/teacher/courses")),
        },
        {
          id: "tch-assignments",
          group: "Pages",
          title: "Assignments",
          subtitle: "Coursework authoring, file handouts, and grading",
          icon: FileText,
          onSelect: () => closeAndRun(() => navigate("/teacher/assignments")),
        },
        {
          id: "tch-exams",
          group: "Pages",
          title: "Examinations & Authoring Studio",
          subtitle: "Build question banks, preview exams, and publish grades",
          icon: ClipboardCheck,
          onSelect: () => closeAndRun(() => navigate("/teacher/exams")),
        },
        {
          id: "tch-calendar",
          group: "Pages",
          title: "Academic Calendar",
          subtitle: "Course examination windows and assignment due dates",
          icon: CalendarDays,
          onSelect: () => closeAndRun(() => navigate("/teacher/calendar")),
        },
        {
          id: "tch-sec",
          group: "Pages",
          title: "Account & Password",
          subtitle: "Credentials and workspace appearance settings",
          icon: KeyRound,
          onSelect: () => closeAndRun(() => navigate("/settings/security")),
        },
        ...commonActions,
      ];
    }

    return [
      {
        id: "stu-home",
        group: "Pages",
        title: "Student Dashboard",
        subtitle: "Next examination, assignment deadlines, and recent grades",
        icon: LayoutDashboard,
        onSelect: () => closeAndRun(() => navigate("/student")),
      },
      {
        id: "stu-exams",
        group: "Pages",
        title: "Examinations",
        subtitle: "Preflight verification, active windows, and submission receipts",
        icon: ClipboardCheck,
        onSelect: () => closeAndRun(() => navigate("/student/exams")),
      },
      {
        id: "stu-results",
        group: "Pages",
        title: "Exam Results & Scorecards",
        subtitle: "Published scores, rubric feedback, and PDF marksheets",
        icon: GraduationCap,
        onSelect: () => closeAndRun(() => navigate("/student/results")),
      },
      {
        id: "stu-assignments",
        group: "Pages",
        title: "Assignments",
        subtitle: "Coursework deadlines, PDF uploads, and released marks",
        icon: FileText,
        onSelect: () => closeAndRun(() => navigate("/student/assignments")),
      },
      {
        id: "stu-courses",
        group: "Pages",
        title: "My Courses",
        subtitle: "Enrolled academic courses and syllabi",
        icon: BookOpen,
        onSelect: () => closeAndRun(() => navigate("/student/courses")),
      },
      {
        id: "stu-calendar",
        group: "Pages",
        title: "Academic Calendar",
        subtitle: "Monthly and weekly schedule of exams and assignments",
        icon: CalendarDays,
        onSelect: () => closeAndRun(() => navigate("/student/calendar")),
      },
      {
        id: "stu-sec",
        group: "Pages",
        title: "Account & Password",
        subtitle: "Credentials and workspace appearance settings",
        icon: KeyRound,
        onSelect: () => closeAndRun(() => navigate("/settings/security")),
      },
      ...commonActions,
    ];
  }, [disabled, status, user, theme, density, closeAndRun, navigate, toggleTheme, setDensity]);

  const fetchAuthorizedRecords = useCallback(
    async (searchTerm: string, signal: AbortSignal) => {
      if (disabled || status !== "authenticated" || !user || user.mustChangePassword) {
        setRemoteItems([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setSearchError(null);
      const q = searchTerm.trim();
      const encoded = encodeURIComponent(q);

      try {
        const nextItems: CommandEntry[] = [];

        if (user.role === "ADMIN") {
          const [courses, exams, users, logs] = await Promise.all([
            apiRequest<PaginatedResult<CourseSummaryDto>>(
              `/admin/courses?page=1&pageSize=5${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
            apiRequest<PaginatedResult<ExamSummaryDto>>(
              `/admin/exams?page=1&pageSize=5${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
            q.length >= 2
              ? apiRequest<AdminUsersListResponse>(
                  `/admin/users?page=1&pageSize=4&search=${encoded}`,
                  { signal, skipAuthRedirect: true },
                )
              : Promise.resolve(null),
            q.length >= 2
              ? apiRequest<PaginatedResult<AuditLogDto>>(
                  `/admin/audit-logs?page=1&pageSize=3&search=${encoded}`,
                  { signal, skipAuthRedirect: true },
                )
              : Promise.resolve(null),
          ]);

          for (const c of courses.items) {
            nextItems.push({
              id: `course-${c.id}`,
              group: "Courses",
              title: `${c.code} — ${c.title}`,
              subtitle: `Instructor: ${c.teacher.fullName} · ${c.activeEnrollmentCount} enrolled`,
              badge: c.isActive ? "ACTIVE" : "ARCHIVED",
              icon: BookOpen,
              onSelect: () => closeAndRun(() => navigate(`/admin/courses/${c.id}`)),
            });
          }
          for (const ex of exams.items) {
            nextItems.push({
              id: `exam-${ex.id}`,
              group: "Examinations",
              title: ex.title,
              subtitle: `${ex.courseCode} · ${ex.questionCount} questions · ${ex.totalMarks} marks`,
              badge: ex.status,
              icon: ClipboardCheck,
              onSelect: () => closeAndRun(() => navigate(`/admin/exams/${ex.id}`)),
            });
          }
          if (users) {
            for (const u of users.items) {
              nextItems.push({
                id: `user-${u.id}`,
                group: "Academic Records",
                title: u.fullName,
                subtitle: `${u.email} · ${u.status}`,
                badge: u.role,
                icon: Users,
                onSelect: () => closeAndRun(() => navigate("/admin/users")),
              });
            }
          }
          if (logs) {
            for (const log of logs.items) {
              nextItems.push({
                id: `audit-${log.id}`,
                group: "Academic Records",
                title: log.action,
                subtitle: `${log.entityType} · ${new Date(log.createdAt).toLocaleString()}`,
                badge: log.actorRole ?? "SYSTEM",
                icon: ScrollText,
                onSelect: () => closeAndRun(() => navigate("/admin/audit-logs")),
              });
            }
          }
        } else if (user.role === "TEACHER") {
          const [courses, exams, assignments] = await Promise.all([
            apiRequest<PaginatedResult<CourseSummaryDto>>(
              `/teacher/courses?page=1&pageSize=5${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
            apiRequest<PaginatedResult<ExamSummaryDto>>(
              `/teacher/exams?page=1&pageSize=5${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
            apiRequest<PaginatedResult<AssignmentSummaryDto>>(
              `/teacher/assignments?page=1&pageSize=5${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
          ]);

          for (const c of courses.items) {
            nextItems.push({
              id: `course-${c.id}`,
              group: "Courses",
              title: `${c.code} — ${c.title}`,
              subtitle: `${c.semester ?? "Current Term"} · ${c.activeEnrollmentCount} enrolled`,
              badge: c.isActive ? "ACTIVE" : "ARCHIVED",
              icon: BookOpen,
              onSelect: () => closeAndRun(() => navigate(`/teacher/courses/${c.id}`)),
            });
          }
          for (const ex of exams.items) {
            nextItems.push({
              id: `exam-${ex.id}`,
              group: "Examinations",
              title: ex.title,
              subtitle: `${ex.courseCode} · v${ex.version} · ${ex.totalMarks} marks`,
              badge: ex.status,
              icon: ClipboardCheck,
              onSelect: () => closeAndRun(() => navigate(`/teacher/exams/${ex.id}`)),
            });
          }
          for (const asn of assignments.items) {
            nextItems.push({
              id: `asn-${asn.id}`,
              group: "Academic Records",
              title: asn.title,
              subtitle: `${asn.courseCode} · Due ${new Date(asn.dueAt).toLocaleDateString()}`,
              badge: asn.status,
              icon: FileText,
              onSelect: () => closeAndRun(() => navigate(`/teacher/assignments/${asn.id}`)),
            });
          }
        } else {
          const [courses, exams, assignments, results] = await Promise.all([
            apiRequest<PaginatedResult<CourseSummaryDto>>(
              `/student/courses?page=1&pageSize=5${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
            apiRequest<PaginatedResult<StudentExamListItemDto>>(
              `/student/exams?page=1&pageSize=5&filter=all${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
            apiRequest<PaginatedResult<AssignmentSummaryDto>>(
              `/student/assignments?page=1&pageSize=5&filter=all${q ? `&search=${encoded}` : ""}`,
              { signal, skipAuthRedirect: true },
            ),
            q.length >= 2
              ? apiRequest<StudentResultsDashboardDto>("/student/results", {
                  signal,
                  skipAuthRedirect: true,
                })
              : Promise.resolve(null),
          ]);

          for (const c of courses.items) {
            nextItems.push({
              id: `course-${c.id}`,
              group: "Courses",
              title: `${c.code} — ${c.title}`,
              subtitle: `Instructor: ${c.teacher.fullName}`,
              icon: BookOpen,
              onSelect: () => closeAndRun(() => navigate(`/student/courses/${c.id}`)),
            });
          }
          for (const ex of exams.items) {
            nextItems.push({
              id: `exam-${ex.id}`,
              group: "Examinations",
              title: ex.title,
              subtitle: `${ex.courseCode} · ${ex.durationMinutes} min · ${ex.totalMarks} marks`,
              badge: ex.eligibilityStatus,
              icon: ClipboardCheck,
              onSelect: () => closeAndRun(() => navigate("/student/exams")),
            });
          }
          for (const asn of assignments.items) {
            nextItems.push({
              id: `asn-${asn.id}`,
              group: "Academic Records",
              title: asn.title,
              subtitle: `${asn.courseCode} · Due ${new Date(asn.dueAt).toLocaleDateString()}`,
              badge: asn.mySubmission ? "SUBMITTED" : "OPEN",
              icon: FileText,
              onSelect: () => closeAndRun(() => navigate(`/student/assignments/${asn.id}`)),
            });
          }
          if (results) {
            const lower = q.toLowerCase();
            for (const r of results.results.filter(
              (item) =>
                item.examTitle.toLowerCase().includes(lower) ||
                item.courseCode.toLowerCase().includes(lower),
            )) {
              nextItems.push({
                id: `res-${r.resultId}`,
                group: "Academic Records",
                title: `${r.examTitle} Scorecard`,
                subtitle: `${r.courseCode} · ${r.obtainedMarks}/${r.totalMarks} (${r.percentage}%)`,
                badge: r.passed ? "PASSED" : "RELEASED",
                icon: GraduationCap,
                onSelect: () => closeAndRun(() => navigate(`/student/results/${r.examId}`)),
              });
            }
          }
        }

        if (!signal.aborted) {
          setRemoteItems(nextItems);
        }
      } catch (err) {
        if (!signal.aborted) {
          setSearchError(
            err instanceof Error ? err.message : "Unable to search authorized records.",
          );
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [disabled, status, user, closeAndRun, navigate],
  );

  useEffect(() => {
    if (!open || disabled) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchAuthorizedRecords(query, controller.signal);
    }, 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, disabled, fetchAuthorizedRecords]);

  useEffect(() => {
    if (open && !disabled) {
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open, disabled]);

  const filteredStatic = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return staticEntries;
    return staticEntries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(trimmed) ||
        (entry.subtitle?.toLowerCase().includes(trimmed) ?? false) ||
        entry.group.toLowerCase().includes(trimmed),
    );
  }, [query, staticEntries]);

  const combinedItems = useMemo(
    () => [...filteredStatic, ...remoteItems],
    [filteredStatic, remoteItems],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, remoteItems.length]);

  const groupedEntries = useMemo(() => {
    const order: CommandEntry["group"][] = [
      "Quick Actions",
      "Pages",
      "Courses",
      "Examinations",
      "Academic Records",
    ];
    const map = new Map<CommandEntry["group"], Array<{ entry: CommandEntry; flatIndex: number }>>();
    combinedItems.forEach((entry, flatIndex) => {
      const list = map.get(entry.group) ?? [];
      list.push({ entry, flatIndex });
      map.set(entry.group, list);
    });
    return order
      .filter((groupName) => map.has(groupName))
      .map((groupName) => ({ groupName, items: map.get(groupName)! }));
  }, [combinedItems]);

  if (disabled) return null;

  const activeEntry = combinedItems[activeIndex];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (combinedItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % combinedItems.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (combinedItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + combinedItems.length) % combinedItems.length);
      }
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      if (combinedItems.length > 0) {
        setActiveIndex(combinedItems.length - 1);
      }
    } else if (event.key === "Enter" && activeEntry) {
      event.preventDefault();
      activeEntry.onSelect();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Global Command Palette</DialogTitle>
          <DialogDescription>
            Navigate across authorized pages, courses, examinations, academic records, and quick actions.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3 pr-11 focus-within:bg-muted/25">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="pariksha-command-listbox"
            aria-activedescendant={activeEntry ? `cmd-opt-${activeEntry.id}` : undefined}
            aria-label="Search pages, courses, examinations, and actions"
            placeholder="Jump to page, search authorized courses or exams..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none md:text-sm"
          />
          {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
        </div>

        <div
          id="pariksha-command-listbox"
          role="listbox"
          aria-label="Command results"
          className="max-h-80 overflow-y-auto p-2"
        >
          {searchError && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between gap-2 rounded-md border border-destructive-border bg-destructive-subtle px-3 py-2 text-xs text-destructive-subtle-foreground"
            >
              <span>{searchError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  const controller = new AbortController();
                  void fetchAuthorizedRecords(query, controller.signal);
                }}
              >
                Retry
              </Button>
            </div>
          )}

          {groupedEntries.length === 0 && !loading ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              <Command className="mx-auto mb-2 h-6 w-6 opacity-50" aria-hidden="true" />
              <p className="font-medium text-foreground">No authorized matches for &ldquo;{query}&rdquo;</p>
              <p className="mt-0.5">
                Results strictly reflect pages and academic records permitted for your role.
              </p>
            </div>
          ) : (
            groupedEntries.map(({ groupName, items }) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {groupName}
                </p>
                <div className="space-y-0.5">
                  {items.map(({ entry, flatIndex }) => {
                    const Icon = entry.icon;
                    const isSelected = flatIndex === activeIndex;
                    return (
                      <button
                        key={entry.id}
                        id={`cmd-opt-${entry.id}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onClick={entry.onSelect}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                          isSelected
                            ? "bg-primary/12 text-foreground"
                            : "text-foreground hover:bg-muted/60",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0",
                              isSelected ? "text-primary" : "text-muted-foreground",
                            )}
                          />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{entry.title}</span>
                            {entry.subtitle && (
                              <span className="block truncate text-xs text-muted-foreground">
                                {entry.subtitle}
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {entry.badge && (
                            <Badge variant="outline" className="text-[10px]">
                              {entry.badge}
                            </Badge>
                          )}
                          <ArrowRight
                            className={cn(
                              "h-3.5 w-3.5",
                              isSelected ? "text-primary" : "text-muted-foreground/40",
                            )}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-muted/35 px-4 py-2 text-[11px] text-muted-foreground">
          <span>
            <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">
              ↑↓
            </kbd>{" "}
            Navigate ·{" "}
            <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">
              ↵
            </kbd>{" "}
            Open ·{" "}
            <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">
              Esc
            </kbd>{" "}
            Close
          </span>
          <span>RBAC Scoped</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
