# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Institutional Administrators (`ADMIN`):** Manage institutional academic integrity, provision faculty and candidate accounts, oversee course rosters and bulk enrollments, review submitted examinations in approval queues, govern proctoring policies and retake authorizations, monitor live examination attempts, inspect audit logs, and verify runtime database and ClamAV upload-screening health.
- **Academic Faculty & Teachers (`TEACHER`):** Design and refine assessments in a three-pane authoring studio across five question types (`MULTIPLE_CHOICE`, `MULTIPLE_SELECT`, `TRUE_FALSE`, `SUBJECTIVE_SHORT`, `SUBJECTIVE_LONG`), import/export CSV & JSON question banks, track course assignments and pending grading queues, evaluate subjective responses with full revision trails, and publish verified results.
- **Examination Coordinators:** Coordinate multi-cohort examination schedules, monitor candidate compliance and integrity strike telemetry, adjudicate retake review requests, and generate formula-safe CSV/PDF reports.
- **Students & Candidates (`STUDENT`):** Track upcoming examinations and coursework deadlines on a unified academic calendar, pass guided preflight hardware/screen/fullscreen verification, complete timed examinations in a calm, distraction-free workspace with real-time autosave and immutable submission receipts, inspect attempt history, and download Unicode PDF marksheets.

## Product Purpose

**Pariksha by EOZKA** unifies institutional coursework, high-integrity online examination delivery, honest browser-based proctoring, rubric grading, and official result publication in a server-authoritative platform built for universities and accredited institutions.

Success means:
- Students sit timed assessments calmly with zero glare, legible reading measure, clear server-synced timers, and intelligible recovery states when hardware or fullscreen drops occur.
- Faculty author and evaluate exams without cognitive overload or accidental mutation of finalized records.
- Administrators govern cohorts, proctoring policies, and publication readiness with immediate visibility into exceptions requiring human judgment.

## Positioning

Unlike proctoring wrappers that rely on opaque browser extensions or client-trusted timers—or generic courseware dashboards with flattened priority—Pariksha by EOZKA pairs **PostgreSQL-enforced immutability** (frozen attempt question/answer-key snapshots, `SELECT ... FOR UPDATE` row-locked strike deduplication, append-only `ExamSubmission` receipts) and **transparent, privacy-respecting browser limits** (local-only memory streams, zero raw video persistence, zero sensitive `localStorage`) with a mature institutional aesthetic.

## Operating Context

- **Public & Pre-Auth Entry (`/`, `/login`, `/security`):** Evaluators, faculty, and students verify institutional credibility, privacy guarantees (`BROWSER_SECURITY_LIMITATIONS`), and credential security (`HttpOnly` cookies + HMAC CSRF).
- **Authenticated Command & Productivity Workspaces (`/admin/*`, `/teacher/*`, `/student/*`):** Multi-hour administrative oversight, question authoring, grading workflows, academic calendar management, and `Cmd+K` / `Ctrl+K` command search strictly scoped by server-enforced RBAC.
- **High-Stakes Examination Focus Mode (`/student/exams/:examId/preflight`, `/student/exams/:examId/attempt/:attemptId`):** Shared campus labs, laptops, desktop displays, and Safari/Chromium environments on macOS, Windows, and Linux requiring zero external requests, zero distraction overlays, and stable layout geometry across active, paused, recovery, and receipt states.

## Capabilities and Constraints

- **Default Light-First Experience:** First-time visitors open in Light Mode (`#F6F4EE` Warm Ivory paper surface, `#FCFBF8` elevated surface, `#1E5643` Muted Emerald primary interactive accent), regardless of `prefers-color-scheme: dark`. Dark (`#121615` Obsidian Graphite) and System modes remain optional user preferences persisted cleanly under `pariksha.ui.preferences` outside active exams.
- **Unicode & Multilingual Support:** Full Latin, European diacritics, and Devanagari rendering across self-hosted fonts (`Plus Jakarta Sans Variable`, `Inter Variable`, `JetBrains Mono Variable`) and server PDFKit generation (`Noto Sans` + `Noto Sans Devanagari` OFL-1.1).
- **Strict Examination Security & Privacy Constraints:**
  - Never alter webcam/screen-share lifecycles, stream handoff, fullscreen recovery listeners, tab-switch/blur detection, monotonic heartbeats, server countdowns, autosave sequence logic, strike warnings, automatic submission, immutable submission receipts, or retake governance for cosmetic purposes.
  - Never trigger global shortcuts (`Cmd+K`), notification drawers, appearance popovers, onboarding cards, decorative animations, or `localStorage` writes during active/paused examinations.
  - Never load external runtime fonts, third-party CDN assets, or development inspection overlays in production or exams.
- **No Unfounded Claims:** Do not fabricate customer rosters, institutional testimonials, adoption counts, certifications, or uptime SLAs.

## Brand Commitments

- **Product Name:** `Pariksha`
- **Parent Company:** `EOZKA`
- **Attribution Lockup:** `Pariksha by EOZKA`
- **Tagline:** `Augmenting Sentient.`
- **Authoritative Visual Identity:** Preserved official **EOZKA** infinity motif (`eo`), graduation cap with champagne tassel, and open-book academic monogram rendered cleanly from `apps/web/public/brand/` (`#101E44` Deep Navy / reversed `#F4F1EA` Dark Ivory + `#B88E32` / `#D8B460` Champagne Gold).
- **Design Personality:** Mature, restrained, sophisticated, trustworthy, editorial, structured, and human-centered. Explicit rejection of neon colors, purple/cyan AI gradients, repetitive identical card grids, decorative rounded icon boxes, nested cards, pill overload, glassmorphic noise, and artificially luxurious ornamentation.

## Evidence on Hand

- Brand vector & PNG assets: `apps/web/public/brand/` (`pariksha-logo-*.svg`, `pariksha-monogram*.svg`, `eozka-logo*.svg`, `favicon*`, `apple-touch-icon.png`)
- Architecture, proctoring, and security documentation: `README.md`, `docs/ARCHITECTURE.md`, `docs/PROCTORING_GUIDE.md`, `docs/SECURITY_LIMITATIONS.md`
- Authoritative design & brand references: `docs/design-system/MASTER.md`, `docs/design-system/BRAND_GUIDELINES.md`
- Automated verification suites: Vitest (`packages/shared`, `apps/api`, `apps/web` — 217 tests) and Playwright Chromium/WebKit E2E + `@axe-core/playwright` WCAG 2.2 AA suites (14 E2E tests).

## Product Principles

1. **Server Truth & Earned Calm:** Present authoritative deadlines, strike rules, and security boundaries plainly without visual alarmism or opaque UI theater.
2. ** Swiss Editorial Clarity Over Dashboard Clutter:** Prioritize asymmetric hierarchy, clean rules, generous paper breathing room, and scannable `tabular-nums` data tables over decorative cards and badge proliferation.
3. **Focus Protection During Assessment:** Keep administrative telemetry and exam workspaces visually distinct; during attempts, strip every non-essential chrome element and maintain immutable spatial geometry.
4. **Honesty in Browser Capabilities:** Communicate privacy assurances and technical browser proctoring limits transparently on public and preflight surfaces.
5. **Accessible Rigor Across Scripts & Devices:** Guarantee keyboard focus visibility, non-color-only state cues, Devanagari/Latin legibility, and zero overflow from `375px` mobile screens to `1920px` displays.

## Accessibility & Inclusion

- Target **WCAG 2.2 Level AA** across both Light (default) and Dark themes (`>= 4.5:1` standard copy, `>= 7.0:1` exam reading stems, `>= 3.0:1` UI boundaries and charts).
- Keyboard-navigable controls with visible `2px` focus rings, logical DOM reading order, and full `prefers-reduced-motion` + explicit Reduced Motion user setting preserving functional state feedback without disruptive spatial motion.
