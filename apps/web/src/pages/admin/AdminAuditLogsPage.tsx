import { useEffect, useMemo, useState } from "react";
import { ScrollText, Search } from "lucide-react";
import type { AuditLogDto, PaginatedResult } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { formatAuditActionLabel } from "@/lib/examUi";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationBar } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<PaginatedResult<AuditLogDto> | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [showActorCol, setShowActorCol] = useState(true);
  const [showEntityCol, setShowEntityCol] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "15" });
        if (search.trim()) params.set("search", search.trim());
        const res = await apiRequest<PaginatedResult<AuditLogDto>>(
          `/admin/audit-logs?${params.toString()}`,
        );
        if (active) setLogs(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : "Failed to load audit logs.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [page, search]);

  const sortedItems = useMemo(() => {
    const items = logs?.items ?? [];
    if (sortDir === "desc") return items;
    return [...items].reverse();
  }, [logs?.items, sortDir]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Security &amp; Audit Logs"
        description="Immutable log of authentication events, grading revisions, retake authorizations, and privileged administrative actions."
      />

      {error && <Alert variant="destructive">{error}</Alert>}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Recorded Audit Trail</CardTitle>
            <CardDescription>
              {logs ? `${logs.total} recorded event(s)` : "Loading audit history..."}
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search audit logs"
              placeholder="Filter by action or entity..."
              className="pl-8"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </CardHeader>

        <DataTableToolbar
          summary={logs ? `Page ${logs.page} of ${Math.max(1, logs.totalPages)}` : undefined}
          filterChips={
            search.trim()
              ? [
                  {
                    key: "search",
                    label: `Filter: ${search.trim()}`,
                    onRemove: () => {
                      setSearch("");
                      setPage(1);
                    },
                  },
                ]
              : []
          }
          columns={[
            {
              id: "actor",
              label: "Initiating Actor",
              visible: showActorCol,
              onToggle: () => setShowActorCol((p) => !p),
            },
            {
              id: "entity",
              label: "Target Entity",
              visible: showEntityCol,
              onToggle: () => setShowEntityCol((p) => !p),
            },
          ]}
        />

        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : sortedItems.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    label="Timestamp"
                    active
                    direction={sortDir}
                    onSort={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
                  />
                  <TableHead>Event</TableHead>
                  {showActorCol && <TableHead>Initiating Actor</TableHead>}
                  {showEntityCol && <TableHead>Target Entity</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedItems.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <p className="font-medium text-foreground">
                        {formatAuditActionLabel(log.action)}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">{log.action}</p>
                    </TableCell>
                    {showActorCol && (
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline">{log.actorRole ?? "SYSTEM"}</Badge>
                          {log.actorId && (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {log.actorId.slice(0, 8)}
                            </span>
                          )}
                        </div>
                      </TableCell>
                    )}
                    {showEntityCol && (
                      <TableCell className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{log.entityType}</span>
                        {log.entityId ? (
                          <span className="ml-1 font-mono text-[11px]">
                            ({log.entityId.slice(0, 8)}...)
                          </span>
                        ) : null}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-6">
              <EmptyState
                icon={ScrollText}
                title="No audit events found"
                description="Try clearing your search filter or check back once platform events occur."
              />
            </div>
          )}

          {logs && (
            <PaginationBar
              page={logs.page}
              totalPages={logs.totalPages}
              totalItems={logs.total}
              onPageChange={setPage}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
