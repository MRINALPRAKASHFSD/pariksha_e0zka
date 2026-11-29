import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  Lock,
  LogIn,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BROWSER_SECURITY_LIMITATIONS } from "@pariksha/shared";
import { getHomeRouteForRole, useAuth } from "@/context/auth-context";
import { ParikshaLogo } from "@/components/ParikshaLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function LandingOverviewPage() {
  const { status, user } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="space-y-16 pb-12">
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl pt-4 md:pt-8">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 lg:col-span-7">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
              High-integrity online assessments engineered for academic governance.
            </h1>
            <p className="max-w-[58ch] text-base leading-relaxed text-muted-foreground">
              Pariksha by EOZKA unifies structured examination authoring, server-authoritative
              timing, browser integrity monitoring, and transparent grading workflows in a single
              audited platform for universities and institutions.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {status === "authenticated" && user ? (
                <Button size="lg" onClick={() => navigate(getHomeRouteForRole(user.role))}>
                  Open {user.role} Workspace
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button size="lg" onClick={() => navigate("/login")}>
                  <LogIn className="h-4 w-4" />
                  Institutional Sign In
                </Button>
              )}
              <Button variant="outline" size="lg" asChild>
                <Link to="/security">Privacy &amp; Browser Limits</Link>
              </Button>
            </div>
          </div>

          <Card className="lg:col-span-5">
            <CardHeader className="border-b bg-muted/25 pb-4">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>Pariksha by EOZKA</span>
                <span className="font-mono text-primary">Server-Authoritative</span>
              </div>
              <CardTitle className="pt-1 text-base">Core Architectural Commitments</CardTitle>
              <CardDescription>
                Every examination attempt enforces strict database invariants without relying on
                client-side trust.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border pt-2 text-sm">
              {[
                {
                  title: "Zero Sensitive Browser Storage",
                  detail:
                    "Exam questions, answer keys, CSRF secrets, and violation tallies stay out of localStorage and sessionStorage.",
                },
                {
                  title: "Immutable Submission Receipts",
                  detail:
                    "PostgreSQL triggers lock finalized answers and append-only receipts against tampering or post-submit edits.",
                },
                {
                  title: "Local Media Continuity Only",
                  detail:
                    "Camera and screen-share permissions verify stream presence locally without background video recording.",
                },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-2.5 py-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <div>
                    <p className="font-medium text-foreground">{item.title}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">{item.detail}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Capabilities — Swiss Hairline Rule Columns (No Repeated Boxes) */}
      <section id="capabilities" className="mx-auto max-w-6xl space-y-6">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-semibold tracking-tight">
            Built for every stage of the examination lifecycle
          </h2>
          <p className="max-w-[60ch] text-sm text-muted-foreground">
            Clear separation of duties across administrators, faculty authors, and candidates.
          </p>
        </div>

        <div className="grid gap-8 border-t border-border pt-6 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: BookOpenCheck,
              title: "Examination Governance",
              detail:
                "Multi-type question banks, CSV/JSON import, admin approval queues, frozen attempt snapshots, and immutable versioning.",
            },
            {
              icon: ShieldCheck,
              title: "Configurable Proctoring",
              detail:
                "Hardware preflight handshakes, Safari & Chromium fullscreen recovery, monotonic heartbeats, and transactional strike rules.",
            },
            {
              icon: ClipboardCheck,
              title: "Grading & Revisions",
              detail:
                "Automatic MCQ, MSQ partial credit, and true/false scoring alongside subjective rubric grading and revision trails.",
            },
            {
              icon: BarChart3,
              title: "Analytics & Scorecards",
              detail:
                "Controlled result publication, multi-attempt selection rules, PDF marksheets, and formula-safe CSV exports.",
            },
          ].map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="space-y-2">
                <div className="flex items-center gap-2 text-primary">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <h3 className="font-display text-base font-semibold tracking-tight text-foreground">
                    {pillar.title}
                  </h3>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{pillar.detail}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Role Workflows — Structured Institutional Matrix */}
      <section className="mx-auto max-w-6xl space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight">
            Purpose-built workspaces by institutional role
          </h2>
          <p className="max-w-[60ch] text-sm text-muted-foreground">
            Each portal surfaces decisions matching the user&apos;s responsibilities without cross-role clutter.
          </p>
        </div>

        <div className="divide-y divide-border border-y border-border">
          {[
            {
              icon: Users,
              role: "Administrators",
              subtitle: "Institutional control plane and audit oversight",
              items: [
                "Course provisioning, bulk CSV enrollment, and user lifecycle management.",
                "Exam approval windows, retake authorizations, and global proctoring defaults.",
                "Live attempt telemetry, institutional analytics, and immutable audit logs.",
              ],
            },
            {
              icon: FileSpreadsheet,
              role: "Faculty & Teachers",
              subtitle: "Focused authoring studio and transparent grading",
              items: [
                "Draft five question types with optional negative marks and CSV/JSON import.",
                "Evaluate subjective answers with audited grade revisions and score overrides.",
                "Inspect item analysis, publish official scorecards, and export gradebooks.",
              ],
            },
            {
              icon: Lock,
              role: "Candidates",
              subtitle: "Clear instructions and distraction-free focus",
              items: [
                "Guided preflight checks verifying camera, screen share, and fullscreen first.",
                "Real-time autosave indicators, question navigator, and server-synced timers.",
                "Transparent attempt history, immutable receipts, scorecards, and PDF marksheets.",
              ],
            },
          ].map((entry) => {
            const Icon = entry.icon;
            return (
              <div
                key={entry.role}
                className="grid gap-4 py-5 lg:grid-cols-12 lg:items-start"
              >
                <div className="space-y-1 lg:col-span-4">
                  <div className="flex items-center gap-2 text-primary">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-base font-semibold text-foreground">
                      For {entry.role}
                    </h3>
                  </div>
                  <p className="text-xs text-muted-foreground">{entry.subtitle}</p>
                </div>
                <ul className="grid gap-2 text-sm text-muted-foreground lg:col-span-8 sm:grid-cols-3 sm:gap-5">
                  {entry.items.map((point) => (
                    <li key={point} className="leading-relaxed">
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* Privacy & Honest Browser Limitations — Flat Editorial Spec Sheet */}
      <section className="mx-auto max-w-6xl space-y-5 rounded-lg border border-border bg-card p-6 md:p-8">
        <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 md:flex-row md:items-end">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight">
              Honest Browser Security Model &amp; Privacy Notice
            </h2>
            <p className="max-w-[65ch] text-sm text-muted-foreground">
              Web browsers operate within strict sandbox boundaries. Pariksha documents both what is
              enforced server-side and what cannot be guaranteed in a browser session.
            </p>
          </div>
          <Link
            to="/security"
            className="shrink-0 text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
          >
            Read full security limitations &rarr;
          </Link>
        </div>

        <ul className="grid gap-x-8 gap-y-3 text-xs leading-relaxed text-muted-foreground md:grid-cols-2">
          {BROWSER_SECURITY_LIMITATIONS.map((limitation, idx) => (
            <li
              key={limitation}
              className="flex items-start gap-2.5 border-b border-border/50 pb-2.5"
            >
              <span className="font-mono text-xs font-medium tabular-nums text-primary">
                {String(idx + 1).padStart(2, "0")}.
              </span>
              <span>{limitation}</span>
            </li>
          ))}
        </ul>

        <p className="text-xs text-muted-foreground">
          Internal system diagnostics and PostgreSQL health telemetry are restricted strictly to
          authenticated administrators.
        </p>
      </section>

      {/* Footer */}
      <footer className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <ParikshaLogo variant="full" size="sm" />
          <span className="border-l border-border pl-3">
            Pariksha by EOZKA · Institutional Examination &amp; Proctoring Platform
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <ParikshaLogo variant="eozka" size="xs" className="opacity-85" />
          <Link to="/security" className="hover:text-foreground">
            Privacy &amp; Limitations
          </Link>
          <Link to="/login" className="hover:text-foreground">
            Institutional Sign In
          </Link>
        </div>
      </footer>
    </div>
  );
}
