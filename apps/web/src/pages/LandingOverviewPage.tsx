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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function LandingOverviewPage() {
  const { status, user } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="space-y-16 pb-12">
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl pt-4 md:pt-8">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-7">
            <Badge variant="default" className="px-2.5 py-1 text-xs">
              Institutional Examination &amp; Intelligent Proctoring Platform
            </Badge>
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
              High-integrity online assessments engineered for academic governance.
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
              Pariksha unifies structured examination authoring, server-authoritative timing,
              browser integrity monitoring, and transparent grading workflows in a single audited
              platform for universities and institutions.
            </p>
            <div className="flex flex-wrap items-center gap-3">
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
            <CardHeader className="border-b bg-muted/30">
              <div className="flex items-center justify-between">
                <ParikshaLogo variant="compact" />
                <Badge variant="outline">Server-Authoritative</Badge>
              </div>
              <CardTitle className="pt-2 text-base">Core Architectural Commitments</CardTitle>
              <CardDescription>
                Every examination attempt enforces strict database invariants without relying on
                client-side trust.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y pt-2 text-sm">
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
                    "Camera and screen-share permissions verify stream presence locally without secret background video capture.",
                },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-2.5 py-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <div>
                    <p className="font-medium text-foreground">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.detail}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section id="capabilities" className="mx-auto max-w-6xl space-y-6">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-semibold tracking-tight">
            Built for every stage of the examination lifecycle
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Clear separation of duties across administrators, faculty authors, and candidates.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-3">
              <BookOpenCheck className="mb-2 h-5 w-5 text-primary" />
              <CardTitle className="text-base">Examination Governance</CardTitle>
              <CardDescription>
                Multi-type question banks, CSV/JSON import, admin approval queues, frozen attempt
                snapshots, and immutable versioning.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <ShieldCheck className="mb-2 h-5 w-5 text-primary" />
              <CardTitle className="text-base">Configurable Proctoring</CardTitle>
              <CardDescription>
                Hardware preflight handshakes, Safari &amp; Chromium fullscreen recovery, monotonic
                heartbeats, and transactional strike policies.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <ClipboardCheck className="mb-2 h-5 w-5 text-primary" />
              <CardTitle className="text-base">Grading &amp; Revisions</CardTitle>
              <CardDescription>
                Automatic MCQ, MSQ partial credit, and true/false scoring alongside subjective
                rubric grading and full revision audit trails.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <BarChart3 className="mb-2 h-5 w-5 text-primary" />
              <CardTitle className="text-base">Analytics &amp; Scorecards</CardTitle>
              <CardDescription>
                Controlled result publication, multi-attempt selection policies, PDF marksheets, and
                formula-safe CSV reports.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </section>

      {/* Role Workflows */}
      <section className="mx-auto max-w-6xl space-y-6">
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <Users className="mb-1 h-5 w-5 text-primary" />
              <CardTitle className="text-base">For Administrators</CardTitle>
              <CardDescription>Institutional control plane and audit visibility</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>• Course provisioning, bulk CSV enrollment, and user lifecycle controls.</p>
              <p>• Exam approval windows, retake authorizations, and global proctoring policies.</p>
              <p>• Live attempt telemetry, analytics dashboards, and immutable audit logs.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <FileSpreadsheet className="mb-1 h-5 w-5 text-primary" />
              <CardTitle className="text-base">For Faculty &amp; Teachers</CardTitle>
              <CardDescription>Focused authoring and transparent grading</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>• Draft five question types with optional negative marks and import templates.</p>
              <p>• Evaluate subjective answers with audited grade revisions and score overrides.</p>
              <p>• Review item analysis, control result publication, and export course gradebooks.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Lock className="mb-1 h-5 w-5 text-primary" />
              <CardTitle className="text-base">For Candidates</CardTitle>
              <CardDescription>Clear instructions and distraction-free focus</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>• Guided preflight checks verifying camera, screen share, and fullscreen first.</p>
              <p>• Real-time autosave indicators, question palette, and server-synced timers.</p>
              <p>• Transparent attempt history, receipts, scorecards, and PDF marksheets.</p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Privacy & Honest Browser Limitations */}
      <section className="mx-auto max-w-6xl">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Honest Browser Security Model &amp; Privacy Notice
            </CardTitle>
            <CardDescription>
              Web browsers operate within strict sandbox boundaries. Pariksha documents both what
              is enforced server-side and what cannot be guaranteed in a standard browser tab.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="grid gap-2 text-xs text-muted-foreground md:grid-cols-2">
              {BROWSER_SECURITY_LIMITATIONS.map((limitation) => (
                <li key={limitation} className="rounded-md border bg-muted/20 p-3 leading-relaxed">
                  {limitation}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
              <span>
                Internal system diagnostics and PostgreSQL health telemetry are restricted to
                authenticated administrators.
              </span>
              <Link to="/security" className="font-medium text-primary underline underline-offset-4">
                Read full security limitations &rarr;
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Footer */}
      <footer className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 border-t pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <ParikshaLogo variant="compact" size="sm" />
          <span>Institutional Examination &amp; Proctoring Platform</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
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
