import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { getHomeRouteForRole, useAuth } from "@/context/auth-context";
import { useTheme } from "@/context/theme-context";
import { MEDIA_ASSETS } from "@/lib/mediaAssets";
import { cn } from "@/lib/utils";
import { ParikshaLogo } from "@/components/ParikshaLogo";
import { Button } from "@/components/ui/button";

type StageRoleKey = "candidate" | "faculty" | "admin";
type StudioPanelKey = "authoring" | "grading" | "calendar";

const ROLE_STAGE_PREVIEWS: Record<
  StageRoleKey,
  {
    label: string;
    heading: string;
    description: string;
    metrics: Array<{ label: string; value: string; accent?: boolean }>;
  }
> = {
  candidate: {
    label: "Candidate Focus Mode",
    heading: "Distraction-Free Examination Room",
    description:
      "Global navigation and search overlays unmount automatically so candidates read cleanly with server-synced countdowns.",
    metrics: [
      { label: "Server Clock", value: "01:44:52" },
      { label: "Stream State", value: "LOCAL RAM", accent: true },
      { label: "Storage Keys", value: "0 Sensitive" },
    ],
  },
  faculty: {
    label: "Faculty Authoring",
    heading: "Three-Pane Examination Studio",
    description:
      "Draft MCQ, MSQ, True/False, and Subjective questions alongside a live candidate preview, CSV/JSON import, and audited grade revisions.",
    metrics: [
      { label: "Question Types", value: "5 Supported" },
      { label: "Draft Snapshots", value: "FROZEN", accent: true },
      { label: "Marksheets", value: "Unicode PDF" },
    ],
  },
  admin: {
    label: "Admin Approval",
    heading: "Institutional Governance Console",
    description:
      "Review submitted exam schedules, lock proctoring thresholds, issue single-use retake authorizations, and verify append-only audit trails.",
    metrics: [
      { label: "Queue Custody", value: "Row-Locked" },
      { label: "AV Screening", value: "CLAMAV TCP", accent: true },
      { label: "Policy Audit", value: "Immutable" },
    ],
  },
};

const PLATFORM_CAPABILITIES = [
  {
    title: "Digital Examination Management",
    description:
      "Scheduled exam windows, frozen question snapshots at attempt start, single-use retake grants, and database-locked submissions.",
  },
  {
    title: "Assessment Authoring",
    description:
      "Three-pane studio for five question formats with live candidate preview, structured rubric controls, and CSV/JSON bank import.",
  },
  {
    title: "Browser-Based Examination Integrity",
    description:
      "Preflight hardware checks, fullscreen continuity monitoring, server heartbeats, and transparent audit-only strike heuristics.",
  },
  {
    title: "Institutional Analytics",
    description:
      "Participation completion metrics, telemetry strike ratios, and runtime system diagnostics authorized strictly by role.",
  },
  {
    title: "Academic Workflows",
    description:
      "Course provisioning, CSV roster enrollment, unified academic calendars derived from live records, and ClamAV-screened coursework.",
  },
  {
    title: "Results & Evaluation",
    description:
      "Auto-scored objective keys, audited subjective rubric revisions, publication guards, and Unicode PDF marksheets.",
  },
] as const;

export function LandingOverviewPage() {
  const { status, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeStageRole, setActiveStageRole] = useState<StageRoleKey>("candidate");
  const [activeStudioPanel, setActiveStudioPanel] = useState<StudioPanelKey>("authoring");

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [mobileNavOpen]);

  const currentStage = ROLE_STAGE_PREVIEWS[activeStageRole];

  const primaryCtaAction = () => {
    if (status === "authenticated" && user) {
      navigate(getHomeRouteForRole(user.role));
    } else {
      navigate("/login");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Floating Architectural Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-[74px] max-w-[1380px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-9">
          <Link to="/" aria-label="Pariksha by EOZKA home" className="shrink-0">
            <ParikshaLogo variant="full" size="md" decorative />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-full border border-border bg-card p-1 lg:flex"
          >
            <a
              href="#capabilities"
              className="rounded-full px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70"
            >
              Capabilities
            </a>
            <a
              href="#studio-preview"
              className="rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            >
              Platform Studio
            </a>
            <a
              href="#lifecycle"
              className="rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            >
              Portals
            </a>
            <Link
              to="/security"
              className="rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            >
              Privacy &amp; Limits
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              className="rounded-full"
            >
              {theme === "light" ? (
                <>
                  <Moon className="h-4 w-4" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="h-4 w-4" />
                  <span className="hidden sm:inline">Light</span>
                </>
              )}
            </Button>

            <button
              type="button"
              onClick={primaryCtaAction}
              className="hidden items-center gap-2.5 rounded-full bg-primary py-1.5 pl-4 pr-1.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              <span>
                {status === "authenticated" && user
                  ? `Open ${user.role} Workspace`
                  : "Institutional Sign In"}
              </span>
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-card text-primary"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 lg:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          className="fixed inset-0 z-40 flex lg:hidden"
        >
          <div
            className="fixed inset-0 bg-background/80"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="pariksha-enter relative z-50 flex w-72 flex-col justify-between border-r border-border bg-card p-5">
            <div>
              <div className="mb-5 flex items-center justify-between border-b border-border pb-3">
                <ParikshaLogo variant="compact" size="sm" decorative />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileNavOpen(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <nav aria-label="Mobile navigation" className="space-y-1.5">
                <a
                  href="#capabilities"
                  onClick={() => setMobileNavOpen(false)}
                  className="block rounded-md px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Capabilities
                </a>
                <a
                  href="#studio-preview"
                  onClick={() => setMobileNavOpen(false)}
                  className="block rounded-md px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Platform Studio
                </a>
                <a
                  href="#lifecycle"
                  onClick={() => setMobileNavOpen(false)}
                  className="block rounded-md px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Institutional Portals
                </a>
                <Link
                  to="/security"
                  onClick={() => setMobileNavOpen(false)}
                  className="block rounded-md px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Privacy &amp; Browser Limits
                </Link>
              </nav>
            </div>
            <Button
              className="w-full rounded-full"
              onClick={() => {
                setMobileNavOpen(false);
                primaryCtaAction();
              }}
            >
              {status === "authenticated" && user
                ? `Open ${user.role} Workspace`
                : "Institutional Sign In"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </aside>
        </div>
      )}

      <main>
        {/* Asymmetric Hybrid Photography + Product-Led Hero */}
        <section className="mx-auto max-w-[1380px] px-4 pb-16 pt-8 sm:px-6 lg:px-9 lg:pb-20 lg:pt-10">
          <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Editorial Thesis & Institutional Action */}
            <div className="min-w-0 flex flex-col justify-between lg:col-span-6 lg:pt-2">
              <div>
                <h1 className="text-[2.35rem] font-semibold leading-[1.06] tracking-[-0.032em] text-brand-navy sm:text-[3.1rem] lg:text-[3.65rem]">
                  Empowering education. Preserving integrity.
                </h1>
                <p className="mt-5 max-w-[49ch] text-base leading-relaxed text-muted-foreground sm:text-[1.06rem]">
                  Pariksha by EOZKA connects serene institutional confidence with database-enforced
                  assessment custody: structured exam authoring, server-authoritative timers, local
                  continuity checks, and audited evaluation workflows.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={primaryCtaAction}
                    className="inline-flex min-h-[48px] items-center gap-3 rounded-full bg-primary py-2 pl-6 pr-2.5 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>
                      {status === "authenticated" && user
                        ? `Open ${user.role} Workspace`
                        : "Institutional Sign In"}
                    </span>
                    <span
                      aria-hidden="true"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-card text-primary"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </button>

                  <a
                    href="#capabilities"
                    className="inline-flex min-h-[48px] items-center rounded-full border border-border bg-card px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Explore Platform Capabilities
                  </a>
                </div>
              </div>

              {/* Architectural Guarantee Strip */}
              <div className="mt-10 grid gap-5 border-t border-border pt-6 sm:grid-cols-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Zero Sensitive Browser Storage
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Questions, answer keys, and CSRF secrets stay out of localStorage and
                    sessionStorage.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Server-Authoritative Timers
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    PostgreSQL row locks and triggers safeguard finalized submissions against
                    tampering.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Local Media Continuity Only
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Webcam and screen permissions verify presence in RAM without video uploads.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Clean Panoramic Aerial Campus Frame + Interactive Product-Led Dock */}
            <div className="min-w-0 flex flex-col gap-4 lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-surface">
                <div className="aspect-[2/1] w-full overflow-hidden">
                  <img
                    {...MEDIA_ASSETS.campusAerial}
                    loading="eager"
                    decoding="sync"
                    className="academic-photo h-full w-full object-cover object-[50%_38%]"
                  />
                </div>
              </div>

              <div
                role="region"
                aria-label="Interactive Portal Preview"
                className="rounded-2xl border border-border bg-card p-4 shadow-surface sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div
                    className="flex flex-wrap items-center gap-1"
                    role="group"
                    aria-label="Role Preview Selector"
                  >
                    {(Object.keys(ROLE_STAGE_PREVIEWS) as StageRoleKey[]).map((key) => {
                      const active = activeStageRole === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setActiveStageRole(key)}
                          className={cn(
                            "whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors",
                            active
                              ? "bg-secondary text-primary"
                              : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                          )}
                        >
                          {ROLE_STAGE_PREVIEWS[key].label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-primary">
                    Illustrative UI
                  </span>
                </div>

                <div className="mt-3.5 grid gap-4 sm:grid-cols-12 sm:items-center">
                  <div className="sm:col-span-7">
                    <p className="font-display text-sm font-semibold text-foreground">
                      {currentStage.heading}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {currentStage.description}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-background px-3.5 py-2.5 font-mono text-xs sm:col-span-5">
                    {currentStage.metrics.map((metric) => (
                      <div key={metric.label} className="flex items-center justify-between py-0.5">
                        <span className="text-muted-foreground">{metric.label}</span>
                        <span
                          className={cn(
                            "font-semibold",
                            metric.accent ? "text-primary" : "text-foreground",
                          )}
                        >
                          {metric.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities & Educational Innovation Showcase with Modern Coastal Campus Photograph */}
        <section id="capabilities" className="border-y border-border bg-card py-16 lg:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-9">
            <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="flex flex-col gap-5 lg:col-span-5">
                <div>
                  <h2 className="text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl">
                    Built for rigorous academic governance from authoring to marksheets.
                  </h2>
                  <p className="mt-3 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
                    Every academic workflow enforces clear role boundaries across institutional
                    operations without relying on opaque browser extensions.
                  </p>
                </div>

                <div className="overflow-hidden rounded-2xl border border-border bg-background shadow-surface">
                  <div className="aspect-[2/1] w-full overflow-hidden">
                    <img
                      {...MEDIA_ASSETS.campusModern}
                      loading="lazy"
                      decoding="async"
                      className="academic-photo h-full w-full object-cover object-[50%_44%]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:col-span-7 lg:pt-2">
                {PLATFORM_CAPABILITIES.map((cap) => (
                  <div key={cap.title} className="border-t border-border pt-4">
                    <h3 className="font-display text-base font-semibold text-foreground">
                      {cap.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {cap.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Three-Pane Authoring & Evaluation Product Showcase */}
        <section id="studio-preview" className="bg-background py-16 lg:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-9">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-xl">
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Inside the three-pane authoring and evaluation studio.
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Sanitized architectural demonstration of Pariksha&apos;s faculty studio,
                  subjective evaluation trail, and academic schedule coordination.
                </p>
              </div>

              <div
                className="inline-flex w-fit flex-wrap items-center gap-1 rounded-full border border-border bg-card p-1"
                role="group"
                aria-label="Workspace Preview Tabs"
              >
                {[
                  { id: "authoring" as const, label: "Authoring Studio" },
                  { id: "grading" as const, label: "Subjective Grading" },
                  { id: "calendar" as const, label: "Academic Calendar" },
                ].map((item) => {
                  const active = activeStudioPanel === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActiveStudioPanel(item.id)}
                      className={cn(
                        "rounded-full px-4 py-1.5 text-xs font-semibold transition-colors",
                        active
                          ? "bg-brand-institutional text-brand-institutional-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {activeStudioPanel === "authoring" && (
              <div className="mt-9 grid overflow-hidden rounded-2xl border border-border bg-card shadow-surface lg:grid-cols-12">
                <div className="border-b border-border p-5 lg:col-span-3 lg:border-b-0 lg:border-r">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Question Navigator (Sample)
                  </p>
                  <div className="mt-3.5 space-y-2 text-xs">
                    <div className="rounded-lg border border-primary bg-secondary/70 p-3">
                      <p className="font-mono font-semibold text-primary">
                        Q1 &middot; MCQ &middot; 4 Marks
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        Row-level lock concurrency in ACID transactions...
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background p-3">
                      <p className="font-mono font-semibold text-foreground">
                        Q2 &middot; MSQ &middot; 6 Marks
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        Proportional partial credit sets for isolation levels...
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background p-3">
                      <p className="font-mono font-semibold text-foreground">
                        Q3 &middot; SUBJECTIVE &middot; 15 Marks
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        अपरिवर्तनीय सबमिशन रसीद किस स्तर पर सुरक्षित रहती है?
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-b border-border bg-card p-6 lg:col-span-6 lg:border-b-0 lg:border-r">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Live Candidate Preview
                  </p>
                  <h3 className="mt-3 font-display text-lg font-semibold leading-snug text-foreground">
                    Which PostgreSQL mechanism ensures expired attempts finalize safely across
                    concurrent worker nodes?
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Select one best architectural guarantee.
                  </p>
                  <div className="mt-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-primary bg-secondary/75 px-3.5 py-2.5 font-semibold text-primary">
                      <span>SELECT ... FOR UPDATE SKIP LOCKED row-level custody</span>
                      <span className="font-mono text-[11px]">Answer Key</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3.5 py-2.5 text-foreground">
                      <span>Client-side timer dispatch via browser localStorage</span>
                      <span className="font-mono text-[11px] text-muted-foreground">Distractor</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3.5 py-2.5 text-foreground">
                      <span>Unverified optimistic overwrite without sequence guard</span>
                      <span className="font-mono text-[11px] text-muted-foreground">Distractor</span>
                    </div>
                  </div>
                </div>

                <div className="bg-background/60 p-5 lg:col-span-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Policy &amp; Scoring Invariants
                  </p>
                  <div className="mt-3.5 divide-y divide-border text-xs">
                    <div className="pb-3">
                      <p className="font-semibold text-foreground">Frozen Attempt Snapshot</p>
                      <p className="mt-1 leading-relaxed text-muted-foreground">
                        Questions and answer keys freeze onto the attempt record when started.
                      </p>
                    </div>
                    <div className="py-3">
                      <p className="font-semibold text-foreground">Preflight Handshake</p>
                      <p className="mt-1 leading-relaxed text-muted-foreground">
                        Single-use token confirms surface policy and continuity before entry.
                      </p>
                    </div>
                    <div className="pt-3">
                      <p className="font-semibold text-foreground">Grade Revision Audit</p>
                      <p className="mt-1 leading-relaxed text-muted-foreground">
                        Every subjective rubric edit appends an immutable GradeRevision entry.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeStudioPanel === "grading" && (
              <div className="mt-9 grid overflow-hidden rounded-2xl border border-border bg-card shadow-surface lg:grid-cols-12">
                <div className="border-b border-border p-6 lg:col-span-7 lg:border-b-0 lg:border-r">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Rubric Evaluation Workspace (Sample)
                  </p>
                  <h3 className="mt-2 font-display text-lg font-semibold text-foreground">
                    Immutable Transcript &amp; Snapshot Protection Analysis
                  </h3>
                  <p className="mt-2 rounded-lg border border-border bg-background p-4 text-xs leading-relaxed text-muted-foreground">
                    &ldquo;Candidate response explains how PostgreSQL BEFORE UPDATE triggers enforce
                    read-only permanence on finalized exam receipts while preserving historical
                    question wording across curriculum revisions.&rdquo;
                  </p>
                </div>
                <div className="p-6 lg:col-span-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Audited Score &amp; Publication Guard
                  </p>
                  <div className="mt-3 divide-y divide-border text-xs">
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-muted-foreground">Rubric Score Assigned</span>
                      <span className="font-mono font-semibold text-primary">14.0 / 15.0</span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-muted-foreground">Provisional Override Policy</span>
                      <span className="font-mono text-foreground">Admin Reason Required</span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-muted-foreground">PDF Marksheet Scripts</span>
                      <span className="font-mono text-foreground">Latin + Devanagari</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeStudioPanel === "calendar" && (
              <div className="mt-9 grid overflow-hidden rounded-2xl border border-border bg-card shadow-surface lg:grid-cols-12">
                <div className="border-b border-border p-6 lg:col-span-7 lg:border-b-0 lg:border-r">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Consolidated Academic Calendar (Sample)
                  </p>
                  <div className="mt-3 divide-y divide-border text-xs">
                    <div className="flex items-center justify-between py-3">
                      <div>
                        <p className="font-semibold text-foreground">
                          CS-304 &middot; Operating Systems Midterm Assessment
                        </p>
                        <p className="text-muted-foreground">
                          Authoritative Server Exam Window &middot; 90 min
                        </p>
                      </div>
                      <span className="font-mono text-primary">Local TZ Synced</span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <div>
                        <p className="font-semibold text-foreground">
                          CS-405 &middot; Coursework Dossier Upload Deadline
                        </p>
                        <p className="text-muted-foreground">
                          ClamAV TCP stream screening active
                        </p>
                      </div>
                      <span className="font-mono text-foreground">Coursework</span>
                    </div>
                  </div>
                </div>
                <div className="p-6 lg:col-span-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    RBAC Calendar Guarantees
                  </p>
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    Calendar events derive exclusively from server-side courses, enrollments, and
                    approved examination windows without fabricated placeholders.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Separated Role Workspaces & Transparent Security Disclosure */}
        <section id="lifecycle" className="border-t border-border bg-card py-16 lg:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-9">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Role-separated academic workspaces.
                </h2>
                <p className="mt-2 max-w-[56ch] text-sm leading-relaxed text-muted-foreground">
                  Administrators, faculty authors, and students operate inside separated surfaces
                  tailored to institutional governance rather than a generic dashboard template.
                </p>
              </div>
              <Link
                to="/security"
                className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary underline underline-offset-4 hover:opacity-90"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Review browser security boundaries</span>
              </Link>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              <div className="rounded-2xl border border-border bg-background p-6">
                <p className="font-mono text-xs font-semibold text-primary">/admin</p>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-foreground">
                  Administrators
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Provision accounts, manage courses and CSV rosters, sign off pending exams, issue
                  single-use retake authorizations, and inspect immutable audit logs.
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-background p-6">
                <p className="font-mono text-xs font-semibold text-primary">/teacher</p>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-foreground">
                  Faculty &amp; Teachers
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Author five question types in a three-pane studio, import CSV/JSON banks, evaluate
                  ClamAV-screened coursework, and publish official scorecards.
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-background p-6">
                <p className="font-mono text-xs font-semibold text-primary">/student</p>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-foreground">
                  Students
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Track assessment schedules on a consolidated calendar, pass transparent preflight
                  checks, sit calm proctored exams, and download PDF marksheets.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Closing Institutional Deep-Navy Showcase Band with Riverside Campus Photograph */}
        <section
          id="closing-cta"
          className="border-t-2 border-brand-institutional-gold bg-brand-institutional py-16 text-brand-institutional-foreground lg:py-20"
        >
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-9">
            <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-5">
                <h2 className="text-3xl font-semibold leading-tight tracking-tight text-brand-institutional-foreground sm:text-[2.25rem]">
                  Building the future of academic assessment.
                </h2>
                <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-brand-institutional-foreground/85 sm:text-[15px]">
                  Equip administrators, faculty authors, and candidates with transparent assessment
                  infrastructure combining timeless institutional credibility with verifiable server
                  guarantees.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={primaryCtaAction}
                    className="inline-flex min-h-[48px] items-center gap-3 rounded-full bg-brand-institutional-foreground py-2 pl-6 pr-2.5 text-[15px] font-semibold text-brand-institutional transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-institutional-gold"
                  >
                    <span>
                      {status === "authenticated" && user
                        ? `Open ${user.role} Workspace`
                        : "Institutional Sign In"}
                    </span>
                    <span
                      aria-hidden="true"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-institutional text-brand-institutional-foreground"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </button>

                  <Link
                    to="/security"
                    className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-brand-institutional-foreground/30 px-5 py-2.5 text-sm font-medium text-brand-institutional-foreground transition-colors hover:bg-brand-institutional-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-institutional-gold"
                  >
                    <ShieldCheck className="h-4 w-4 text-brand-institutional-gold" />
                    <span>Browser Limits</span>
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="overflow-hidden rounded-2xl border border-brand-institutional-foreground/20 bg-brand-institutional shadow-overlay">
                  <div className="aspect-[2/1] w-full overflow-hidden">
                    <img
                      {...MEDIA_ASSETS.campusRiverside}
                      loading="lazy"
                      decoding="async"
                      className="academic-photo h-full w-full object-cover object-[55%_45%]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Official Pariksha by EOZKA Attribution Footer */}
      <footer className="border-t border-border bg-card text-foreground">
        <div className="mx-auto max-w-[1380px] px-4 py-8 sm:px-6 lg:px-9">
          <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-4">
              <ParikshaLogo variant="full" size="sm" decorative />
              <span className="hidden h-5 w-px bg-border sm:inline-block" aria-hidden="true" />
              <ParikshaLogo variant="eozka" size="xs" decorative />
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                Pariksha by EOZKA &middot; Augmenting Sentient.
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ClipboardCheck className="h-3.5 w-3.5 text-primary" />
                Illustrative academic photography carries no implied institutional endorsement.
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
