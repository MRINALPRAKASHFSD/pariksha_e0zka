import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, Search } from "lucide-react";
import type { AssignmentSummaryDto, PaginatedResult } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type AssignmentBucket = "all" | "overdue" | "upcoming" | "submitted" | "graded";

export function StudentAssignmentsPage() {
  const [data, setData] = useState<PaginatedResult<AssignmentSummaryDto> | null>(null);
  const [search, setSearch] = useState("");
  const [bucket, setBucket] = useState<AssignmentBucket>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: "1", pageSize: "50", filter: "all" });
      if (search.trim()) params.set("search", search.trim());
      const res = await apiRequest<PaginatedResult<AssignmentSummaryDto>>(
        `/student/assignments?${params.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load assignments.");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const classified = useMemo(() => {
    const now = Date.now();
    const items = data?.items ?? [];
    return items.map((a) => {
      const sub = a.mySubmission;
      const isOverdue = !sub && new Date(a.dueAt).getTime() < now;
      const category: Exclude<AssignmentBucket, "all"> = sub?.isGradePublished
        ? "graded"
        : sub
          ? "submitted"
          : isOverdue
            ? "overdue"
            : "upcoming";
      return { item: a, category };
    });
  }, [data?.items]);

  const counts = useMemo(() => {
    const c = { all: classified.length, overdue: 0, upcoming: 0, submitted: 0, graded: 0 };
    for (const entry of classified) {
      c[entry.category] += 1;
    }
    return c;
  }, [classified]);

  const filteredItems = useMemo(
    () =>
      bucket === "all"
        ? classified
        : classified.filter((entry) => entry.category === bucket),
    [bucket, classified],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="My Assignments"
        description="Track overdue deadlines, upcoming coursework, pending submissions, and published assignment grades."
      />

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", `All (${counts.all})`],
            ["overdue", `Overdue (${counts.overdue})`],
            ["upcoming", `Upcoming (${counts.upcoming})`],
            ["submitted", `Submitted (${counts.submitted})`],
            ["graded", `Graded (${counts.graded})`],
          ] as Array<[AssignmentBucket, string]>
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={bucket === key ? "default" : "outline"}
            onClick={() => setBucket(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filter Coursework</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search assignments"
              placeholder="Search title..."
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            aria-label="Filter assignment status"
            value={bucket}
            onChange={(e) => setBucket(e.target.value as AssignmentBucket)}
          >
            <option value="all">All Published Assignments</option>
            <option value="overdue">Overdue (Not Submitted)</option>
            <option value="upcoming">Upcoming Deadlines</option>
            <option value="submitted">Submitted (Awaiting Grade)</option>
            <option value="graded">Graded &amp; Released</option>
          </Select>
        </CardContent>
      </Card>

      {error && <Alert variant="destructive">{error}</Alert>}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 3 }).map((_, idx) => (
                <Skeleton key={idx} className="h-9 w-full" />
              ))}
            </div>
          ) : filteredItems.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Assignment</TableHead>
                  <TableHead>Deadline</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Marks</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map(({ item: a, category }) => {
                  const sub = a.mySubmission;
                  return (
                    <TableRow key={a.id}>
                      <TableCell>
                        <Link
                          to={`/student/assignments/${a.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {a.title}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {a.courseCode} — {a.courseTitle}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        {new Date(a.dueAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        {category === "graded" ? (
                          <Badge variant="success">Graded</Badge>
                        ) : category === "submitted" ? (
                          <Badge variant="info">Submitted</Badge>
                        ) : category === "overdue" ? (
                          <Badge variant="destructive">Overdue</Badge>
                        ) : (
                          <Badge variant="warning">Upcoming</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {sub?.isGradePublished && sub.score !== null
                          ? `${sub.score} / ${a.maxMarks}`
                          : `— / ${a.maxMarks}`}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild variant="outline" size="sm">
                          <Link to={`/student/assignments/${a.id}`}>
                            {sub ? "View Submission" : "Submit Work"}
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <div className="p-6">
              <EmptyState
                icon={FileText}
                title="No assignments match your filter"
                description="Switch categories above or clear your search query to see other coursework."
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
