import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileText,
  Globe,
} from "lucide-react";
import type {
  AssignmentSummaryDto,
  ExamSummaryDto,
  PaginatedResult,
  StudentExamListItemDto,
} from "@pariksha/shared";
import { useAuth } from "@/context/auth-context";
import { ApiClientError, apiRequest } from "@/lib/api";
import { formatDateTimeShort } from "@/lib/examUi";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type CalendarViewMode = "month" | "week" | "agenda";
type EventTypeFilter = "all" | "examination" | "assignment";

interface AcademicCalendarEvent {
  id: string;
  kind: "examination" | "assignment";
  title: string;
  courseCode: string;
  courseTitle: string;
  startsAtIso: string;
  endsAtIso: string | null;
  statusLabel: string;
  href: string;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function startOfWeekSunday(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function AcademicCalendarPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<AcademicCalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [typeFilter, setTypeFilter] = useState<EventTypeFilter>("all");
  const [courseFilter, setCourseFilter] = useState<string>("ALL");
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());

  const localTimeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local Time";
    } catch {
      return "Local Time";
    }
  }, []);

  const loadSchedule = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const collected: AcademicCalendarEvent[] = [];

      if (user.role === "ADMIN") {
        const examsRes = await apiRequest<PaginatedResult<ExamSummaryDto>>(
          "/admin/exams?page=1&pageSize=100",
        );
        for (const ex of examsRes.items) {
          collected.push({
            id: `exam-${ex.id}`,
            kind: "examination",
            title: ex.title,
            courseCode: ex.courseCode,
            courseTitle: ex.courseTitle,
            startsAtIso: ex.windowStart,
            endsAtIso: ex.windowEnd,
            statusLabel: ex.status,
            href: `/admin/exams/${ex.id}`,
          });
        }
      } else if (user.role === "TEACHER") {
        const [examsRes, assignRes] = await Promise.all([
          apiRequest<PaginatedResult<ExamSummaryDto>>("/teacher/exams?page=1&pageSize=100"),
          apiRequest<PaginatedResult<AssignmentSummaryDto>>(
            "/teacher/assignments?page=1&pageSize=100",
          ),
        ]);
        for (const ex of examsRes.items) {
          collected.push({
            id: `exam-${ex.id}`,
            kind: "examination",
            title: ex.title,
            courseCode: ex.courseCode,
            courseTitle: ex.courseTitle,
            startsAtIso: ex.windowStart,
            endsAtIso: ex.windowEnd,
            statusLabel: ex.status,
            href: `/teacher/exams/${ex.id}`,
          });
        }
        for (const asn of assignRes.items) {
          collected.push({
            id: `asn-${asn.id}`,
            kind: "assignment",
            title: asn.title,
            courseCode: asn.courseCode,
            courseTitle: asn.courseTitle,
            startsAtIso: asn.dueAt,
            endsAtIso: null,
            statusLabel: asn.status,
            href: `/teacher/assignments/${asn.id}`,
          });
        }
      } else {
        const [examsRes, assignRes] = await Promise.all([
          apiRequest<PaginatedResult<StudentExamListItemDto>>(
            "/student/exams?page=1&pageSize=100&filter=all",
          ),
          apiRequest<PaginatedResult<AssignmentSummaryDto>>(
            "/student/assignments?page=1&pageSize=100&filter=all",
          ),
        ]);
        for (const ex of examsRes.items) {
          collected.push({
            id: `exam-${ex.id}`,
            kind: "examination",
            title: ex.title,
            courseCode: ex.courseCode,
            courseTitle: ex.courseTitle,
            startsAtIso: ex.windowStart,
            endsAtIso: ex.windowEnd,
            statusLabel: ex.eligibilityStatus,
            href: "/student/exams",
          });
        }
        for (const asn of assignRes.items) {
          collected.push({
            id: `asn-${asn.id}`,
            kind: "assignment",
            title: asn.title,
            courseCode: asn.courseCode,
            courseTitle: asn.courseTitle,
            startsAtIso: asn.dueAt,
            endsAtIso: null,
            statusLabel: asn.mySubmission
              ? asn.mySubmission.isGradePublished
                ? "GRADED"
                : "SUBMITTED"
              : "DUE",
            href: `/student/assignments/${asn.id}`,
          });
        }
      }

      collected.sort(
        (a, b) => new Date(a.startsAtIso).getTime() - new Date(b.startsAtIso).getTime(),
      );
      setEvents(collected);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load academic schedule.",
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const ev of events) {
      map.set(ev.courseCode, `${ev.courseCode} — ${ev.courseTitle}`);
    }
    return Array.from(map.entries());
  }, [events]);

  const filteredEvents = useMemo(
    () =>
      events.filter((ev) => {
        if (typeFilter !== "all" && ev.kind !== typeFilter) return false;
        if (courseFilter !== "ALL" && ev.courseCode !== courseFilter) return false;
        return true;
      }),
    [events, typeFilter, courseFilter],
  );

  const eventsByDayKey = useMemo(() => {
    const map = new Map<string, AcademicCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const dt = new Date(ev.startsAtIso);
      if (Number.isNaN(dt.getTime())) continue;
      const key = toLocalDateKey(dt);
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [filteredEvents]);

  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const startGrid = startOfWeekSunday(firstOfMonth);
    return Array.from({ length: 42 }).map((_, idx) => {
      const cellDate = new Date(startGrid);
      cellDate.setDate(startGrid.getDate() + idx);
      return {
        date: cellDate,
        key: toLocalDateKey(cellDate),
        inMonth: cellDate.getMonth() === anchorDate.getMonth(),
      };
    });
  }, [anchorDate]);

  const weekCells = useMemo(() => {
    const start = startOfWeekSunday(anchorDate);
    return Array.from({ length: 7 }).map((_, idx) => {
      const cellDate = new Date(start);
      cellDate.setDate(start.getDate() + idx);
      return {
        date: cellDate,
        key: toLocalDateKey(cellDate),
      };
    });
  }, [anchorDate]);

  const upcomingAgenda = useMemo(() => {
    const nowMs = Date.now() - 24 * 60 * 60 * 1000;
    const future = filteredEvents.filter(
      (ev) => new Date(ev.endsAtIso ?? ev.startsAtIso).getTime() >= nowMs,
    );
    return future.length > 0 ? future.slice(0, 12) : filteredEvents.slice(0, 12);
  }, [filteredEvents]);

  const shiftPeriod = (delta: -1 | 1) => {
    setAnchorDate((prev) => {
      const copy = new Date(prev);
      if (viewMode === "week") {
        copy.setDate(copy.getDate() + delta * 7);
      } else {
        copy.setMonth(copy.getMonth() + delta);
      }
      return copy;
    });
  };

  const todayKey = toLocalDateKey(new Date());
  const periodHeading =
    viewMode === "week"
      ? `${weekCells[0]!.date.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${weekCells[6]!.date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`
      : anchorDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Academic Calendar"
        description={
          user?.role === "ADMIN"
            ? "Consolidated institutional schedule of examination windows computed from authoritative server timestamps."
            : "Consolidated schedule of authorized examination windows and coursework deadlines."
        }
        badges={
          <Badge variant="outline" className="gap-1 font-mono">
            <Globe className="h-3 w-3" aria-hidden="true" />
            {localTimeZone}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["month", "Monthly"],
                ["week", "Weekly"],
                ["agenda", "Upcoming List"],
              ] as Array<[CalendarViewMode, string]>
            ).map(([mode, label]) => (
              <Button
                key={mode}
                type="button"
                size="sm"
                variant={viewMode === mode ? "default" : "outline"}
                onClick={() => setViewMode(mode)}
              >
                {label}
              </Button>
            ))}
          </div>
        }
      />

      {error && <Alert variant="destructive">{error}</Alert>}

      {/* Controls & Filters */}
      <Card>
        <CardContent className="flex flex-col justify-between gap-3 pt-5 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Previous calendar period"
              onClick={() => shiftPeriod(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAnchorDate(new Date())}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Next calendar period"
              onClick={() => shiftPeriod(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <h2 className="ml-1 font-display text-lg font-semibold tracking-tight">
              {periodHeading}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", `All (${events.length})`],
                [
                  "examination",
                  `Examinations (${events.filter((e) => e.kind === "examination").length})`,
                ],
                ...(user?.role !== "ADMIN"
                  ? ([
                      [
                        "assignment",
                        `Assignments (${events.filter((e) => e.kind === "assignment").length})`,
                      ],
                    ] as Array<[EventTypeFilter, string]>)
                  : []),
              ] as Array<[EventTypeFilter, string]>
            ).map(([val, label]) => (
              <Button
                key={val}
                type="button"
                size="sm"
                variant={typeFilter === val ? "secondary" : "ghost"}
                onClick={() => setTypeFilter(val)}
              >
                {label}
              </Button>
            ))}

            <Select
              aria-label="Filter calendar by course"
              className="w-48"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
            >
              <option value="ALL">All Authorized Courses</option>
              {courseOptions.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <Skeleton className="h-96 w-full" />
      ) : filteredEvents.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No scheduled academic events"
          description="Scheduled examination windows and published coursework deadlines appear here automatically from the server."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {viewMode !== "agenda" && (
            <Card className="lg:col-span-8">
              <CardContent className="p-0">
                <div className="grid grid-cols-7 border-b border-border bg-muted/45 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {WEEKDAY_LABELS.map((day) => (
                    <div key={day} className="py-2.5">
                      {day}
                    </div>
                  ))}
                </div>

                {viewMode === "month" ? (
                  <div className="grid grid-cols-7 divide-x divide-y divide-border">
                    {monthCells.map((cell) => {
                      const dayEvents = eventsByDayKey.get(cell.key) ?? [];
                      const isToday = cell.key === todayKey;
                      return (
                        <div
                          key={cell.key}
                          className={cn(
                            "min-h-24 p-1.5 text-xs transition-colors",
                            !cell.inMonth && "bg-muted/25 text-muted-foreground/60",
                            isToday && "bg-primary/5",
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={cn(
                                "inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs tabular-nums",
                                isToday
                                  ? "bg-primary font-semibold text-primary-foreground"
                                  : "text-foreground",
                              )}
                            >
                              {cell.date.getDate()}
                            </span>
                            {dayEvents.length > 0 && (
                              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                {dayEvents.length}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 space-y-1">
                            {dayEvents.slice(0, 3).map((ev) => (
                              <Link
                                key={ev.id}
                                to={ev.href}
                                title={`${ev.courseCode}: ${ev.title} (${formatDateTimeShort(ev.startsAtIso)})`}
                                className={cn(
                                  "block truncate rounded border px-1.5 py-0.5 text-xs font-medium transition-opacity hover:opacity-85",
                                  ev.kind === "examination"
                                    ? "border-primary/30 bg-primary/10 text-primary"
                                    : "border-champagne-border bg-champagne text-champagne-foreground",
                                )}
                              >
                                {ev.courseCode} · {ev.title}
                              </Link>
                            ))}
                            {dayEvents.length > 3 && (
                              <span className="block px-1 text-xs text-muted-foreground">
                                +{dayEvents.length - 3} more
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-7 sm:divide-x sm:divide-y-0">
                    {weekCells.map((cell) => {
                      const dayEvents = eventsByDayKey.get(cell.key) ?? [];
                      const isToday = cell.key === todayKey;
                      return (
                        <div
                          key={cell.key}
                          className={cn("min-h-56 p-2.5 text-xs", isToday && "bg-primary/5")}
                        >
                          <p className="font-mono text-xs font-semibold text-foreground">
                            {cell.date.toLocaleDateString(undefined, {
                              weekday: "short",
                              day: "numeric",
                            })}
                          </p>
                          <div className="mt-2 space-y-2">
                            {dayEvents.length === 0 ? (
                              <p className="text-xs text-muted-foreground/75">No items</p>
                            ) : (
                              dayEvents.map((ev) => (
                                <Link
                                  key={ev.id}
                                  to={ev.href}
                                  className={cn(
                                    "block rounded-md border p-2 transition-colors hover:opacity-90",
                                    ev.kind === "examination"
                                      ? "border-primary/30 bg-primary/10 text-foreground"
                                      : "border-champagne-border bg-champagne text-champagne-foreground",
                                  )}
                                >
                                  <span className="font-mono text-xs font-semibold">
                                    {ev.courseCode}
                                  </span>
                                  <span className="mt-0.5 block font-medium leading-snug">
                                    {ev.title}
                                  </span>
                                  <span className="mt-1 block font-mono text-xs opacity-80 tabular-nums">
                                    {new Date(ev.startsAtIso).toLocaleTimeString(undefined, {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                </Link>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Upcoming Activity Agenda */}
          <Card className={viewMode === "agenda" ? "lg:col-span-12" : "lg:col-span-4"}>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Upcoming &amp; Scheduled Activity</CardTitle>
              <CardDescription>
                Authoritative server schedule presented in {localTimeZone}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border">
                {upcomingAgenda.map((ev) => (
                  <li key={ev.id} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      to={ev.href}
                      className="group block space-y-1 text-xs transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={ev.kind === "examination" ? "default" : "champagne"}
                          className="gap-1"
                        >
                          {ev.kind === "examination" ? (
                            <ClipboardCheck className="h-3 w-3" />
                          ) : (
                            <FileText className="h-3 w-3" />
                          )}
                          {ev.kind === "examination" ? "Exam" : "Assignment"}
                        </Badge>
                        <span className="font-mono font-semibold text-primary">
                          {ev.courseCode}
                        </span>
                        <span className="text-muted-foreground">· {ev.statusLabel}</span>
                      </div>
                      <p className="font-medium text-foreground group-hover:text-primary group-hover:underline">
                        {ev.title}
                      </p>
                      <p className="flex items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums">
                        <Clock className="h-3 w-3 shrink-0" />
                        {ev.endsAtIso
                          ? `${formatDateTimeShort(ev.startsAtIso)} → ${formatDateTimeShort(ev.endsAtIso)}`
                          : `Due ${formatDateTimeShort(ev.startsAtIso)}`}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
