import { BROWSER_SECURITY_LIMITATIONS } from "@pariksha/shared";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function SecurityLimitationsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 py-4">
      <div className="border-b border-border pb-5">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          Proctoring &amp; Browser Security
        </h1>
        <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
          Privacy commitments, database custody guarantees, and documented technical limits of
          browser-based examination monitoring.
        </p>
      </div>

      <Card>
        <CardHeader className="border-b border-border pb-4">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Privacy by Default
          </CardTitle>
          <CardDescription>
            No raw webcam video or screen-share recordings are persisted or transmitted by default.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-4 text-sm leading-relaxed text-muted-foreground">
          <p>
            Camera and screen-sharing streams remain local to the candidate&apos;s browser memory for
            readiness verification and MediaStreamTrack continuity checks.
          </p>
          <Badge variant="outline">Client telemetry only — no video storage</Badge>
        </CardContent>
      </Card>

      <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Technical Limitations of Browser Enforcement
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Standard web applications operate inside an operating-system browser sandbox with clear
          boundaries.
        </p>
        <ol className="mt-6 grid gap-x-8 gap-y-4 md:grid-cols-2">
          {BROWSER_SECURITY_LIMITATIONS.map((item, idx) => (
            <li
              key={item}
              className="flex items-start gap-3 border-b border-border/60 pb-3.5 text-sm leading-relaxed text-muted-foreground"
            >
              <span className="font-mono text-xs font-semibold text-primary">
                {String(idx + 1).padStart(2, "0")}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
