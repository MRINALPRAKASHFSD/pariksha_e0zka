import { useCallback, useEffect, useState } from "react";
import { Activity, Database, Lock, RefreshCw, ShieldAlert, ShieldCheck, Sliders } from "lucide-react";
import type { AdminSystemHealthDto } from "@pariksha/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { useToast } from "@/context/toast-context";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricCard } from "@/components/ui/metric-card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export function AdminSystemHealthPage() {
  const { pushToast } = useToast();
  const [health, setHealth] = useState<AdminSystemHealthDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<AdminSystemHealthDto>("/admin/analytics/system-health");
      setHealth(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load system health diagnostics.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="System Health &amp; Security Diagnostics"
        description="Live backend service health, PostgreSQL probe telemetry, active session capacity, and security posture controls restricted to institutional administrators."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void loadHealth();
              pushToast({ title: "Refreshing system diagnostics" });
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh Probe
          </Button>
        }
      />

      {error && <Alert variant="destructive">{error}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="API Service"
          icon={Activity}
          loading={loading}
          value={
            health ? (
              <Badge variant={health.status === "ok" ? "success" : "warning"}>
                {health.status === "ok" ? "Operational" : "Degraded"}
              </Badge>
            ) : (
              "—"
            )
          }
          detail={
            health
              ? `Uptime: ${health.uptimeSeconds}s · Env: ${health.nodeEnv}`
              : "Checking service probe"
          }
        />
        <MetricCard
          label="PostgreSQL"
          icon={Database}
          loading={loading}
          value={
            health ? (
              <Badge variant={health.database.connected ? "success" : "destructive"}>
                {health.database.connected ? "Connected" : "Disconnected"}
              </Badge>
            ) : (
              "—"
            )
          }
          detail={
            health?.database.latencyMs !== null && health?.database.latencyMs !== undefined
              ? `SELECT 1 latency: ${health.database.latencyMs} ms`
              : "Probe latency unavailable"
          }
        />
        <MetricCard
          label="Active Sessions"
          icon={Lock}
          loading={loading}
          value={health?.activeSessionsCount ?? 0}
          detail="Non-revoked, unexpired HttpOnly sessions"
        />
        <MetricCard
          label="Live Exam Attempts"
          icon={ShieldCheck}
          loading={loading}
          value={health?.activeExamAttemptsCount ?? 0}
          detail="Attempts currently IN_PROGRESS or PAUSED"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sliders className="h-4 w-4 text-primary" />
              Institutional Default Proctoring Policy
            </CardTitle>
            <CardDescription>
              Authoritative baseline applied when an examination does not define a per-exam override.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading || !health ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Strike Threshold</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {health.defaultPolicy.violationThreshold} Strikes
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Dedup Window</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {health.defaultPolicy.dedupWindowSeconds} seconds
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Mandatory Streams</dt>
                  <dd className="mt-1 font-semibold">
                    {health.defaultPolicy.requireWebcam && health.defaultPolicy.requireScreenShare
                      ? "Webcam + Screen Share"
                      : "Configurable"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Fullscreen Mode</dt>
                  <dd className="mt-1 font-semibold">
                    {health.defaultPolicy.requireFullscreen ? "Enforced" : "Optional"}
                  </dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-primary" />
              Security Posture &amp; File Screening
            </CardTitle>
            <CardDescription>
              Runtime storage, transport cookie posture, and external malware scanner configuration.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {loading || !health ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <span>Session Cookie Secure Flag</span>
                  <Badge variant={health.cookieSecure ? "success" : "warning"}>
                    {health.cookieSecure ? "Secure (HTTPS)" : "HTTP Dev Mode"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <span>Upload Malware Scanner Hook</span>
                  <Badge variant={health.malwareScannerConfigured ? "success" : "outline"}>
                    {health.malwareScannerConfigured
                      ? "Configured"
                      : health.malwareScannerRequired
                        ? "Required (Missing)"
                        : "Not Configured (Dev)"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <span>Browser Assessment Storage</span>
                  <Badge variant="default">In-Memory + HttpOnly Cookies</Badge>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
