---
name: Pariksha by EOZKA
description: Augmenting Sentient. — Swiss-editorial institutional examination and intelligent proctoring design system.
colors:
  warm-ivory: "#f6f4ee"
  alabaster-surface: "#fcfbf8"
  obsidian-graphite: "#121615"
  mineral-charcoal: "#181d1b"
  forest-emerald: "#1e5643"
  sage-emerald-dark: "#56a88b"
  dusty-sage: "#dfe7e2"
  brand-navy: "#101e44"
  brand-gold: "#b88e32"
  brand-gold-dark: "#d8b460"
  champagne-surface: "#efe5d0"
  champagne-ink: "#5c451d"
  garnet-destructive: "#9e302a"
  mineral-border: "#dcd7cb"
typography:
  display:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter Variable', 'Noto Sans Devanagari', system-ui, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter Variable', 'Noto Sans Devanagari', system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter Variable', 'Noto Sans Devanagari', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "'Inter Variable', 'Inter', 'Noto Sans Devanagari', system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "'Inter Variable', 'Inter', 'Noto Sans Devanagari', system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.06em"
  mono:
    fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "tnum"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.forest-emerald}"
    textColor: "{colors.alabaster-surface}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.alabaster-surface}"
    textColor: "{colors.mineral-charcoal}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  card:
    backgroundColor: "{colors.alabaster-surface}"
    textColor: "{colors.mineral-charcoal}"
    rounded: "{rounded.lg}"
    padding: "20px"
---

# Design System: Pariksha by EOZKA

> Authoritative visual tokens, full contrast verification tables, and brand asset specs live alongside this contract in [`docs/design-system/MASTER.md`](docs/design-system/MASTER.md) and [`docs/design-system/BRAND_GUIDELINES.md`](docs/design-system/BRAND_GUIDELINES.md). Do not create conflicting token definitions elsewhere.

## Overview

**Creative North Star: "Swiss Archival Examination Authority"**

Pariksha by EOZKA replaces boilerplate SaaS chrome with disciplined, editorial clarity tuned for three distinct operating contexts: high-trust institutional entry (**Persuade**), dense role-scoped administrative and teaching consoles (**Operate**), and distraction-free, multi-hour timed assessment rooms (**Read / Focus**).

Default first-visit surfaces render on glare-free Warm Ivory (`#F6F4EE`) and Warm Alabaster (`#FCFBF8`) with Forest Emerald (`#1E5643`) interactive anchoring and official EOZKA Deep Navy (`#101E44`) + Champagne Gold (`#B88E32`) brand locks. Dark mode uses an independently calibrated Obsidian Graphite (`#121615`) and Restrained Sage (`#56A88B`) palette.

**Key Characteristics:**
- Hierarchy through typographic weight, `1px` hairline structural rules, and asymmetric proportions rather than nested containers or decorative shadows.
- Restrained, high-contrast status semantics combining hue, icon, and explicit text labels.
- Self-hosted Latin, numeric monospace (`tabular-nums`), and Devanagari font delivery with zero runtime CDN calls.

## Colors

Low-saturation architectural earth neutrals paired with botanical Forest Emerald interactive controls and corporate EOZKA Navy/Gold marks:

### Primary
- **Forest Emerald (`--primary`)** (`#1E5643` Light / `#56A88B` Dark): Primary calls to action, active navigation indicators, selected question-option accents, and keyboard focus rings (`>= 4.5:1` AA).
- **EOZKA Deep Navy (`--brand-navy`)** (`#101E44` Light / Reversed `#F4F1EA` Dark): Official **Pariksha by EOZKA** horizontal lockup, academic monogram, and vector PDF marksheet headers.

### Secondary
- **Champagne Gold (`--brand-gold`, `--champagne`)** (`#B88E32` / `#EFE5D0` Light; `#D8B460` / `#2A2419` Dark): EOZKA infinity motif ribbon, academic tassel, PDF hairline rule, and flagged-for-review badges paired with accessible `--champagne-foreground` (`#5C451D` Light).
- **Dusty Sage (`--secondary`, `--muted`)** (`#DFE7E2` / `#ECE8DE` Light; `#242E2A` Dark): Secondary surfaces, active pill backgrounds, table headers, and grouping bands.

### Neutral & Semantic
- **Warm Ivory (`--background`)** (`#F6F4EE` Light) / **Obsidian Graphite (`--background`)** (`#121615` Dark): Primary viewport canvas.
- **Alabaster (`--card`)** (`#FCFBF8` Light) / **Mineral Charcoal (`--card`)** (`#181D1B` Dark): Primary structural surface.
- **Ink (`--foreground`)** (`#181D1B` Light / `#ECE9E1` Dark): High-contrast primary copy and examination stems.
- **Hairline Border (`--border`)** (`#DCD7CB` Light / `#262F2B` Dark): Structural dividers and single-layer borders.
- **Garnet (`--destructive`)** (`#9E302A` Light / `#A83934` Dark): Validation errors, termination alerts, and strike threshold escalation.

**The Single-Accent Rule.** Reserve Forest Emerald (`--primary`) strictly for primary actions, active route markers, and focus rings so primary decisions remain unmistakable within one glance. Never place decorative royal blue (`#2563EB`), purple/cyan gradients, or low-contrast gold text over Warm Ivory.

## Typography

- **Display & Headings:** `'Plus Jakarta Sans Variable'` (self-hosted local `.woff2` variable font, with `'Noto Sans Devanagari'` fallback)
- **Body & Interface:** `'Inter Variable'` (self-hosted local `.woff2` variable font, with `'Noto Sans Devanagari'` fallback)
- **Timers, Receipts & Metrics:** `'JetBrains Mono Variable'` (self-hosted local `.woff2` variable font)

**Character:** Swiss editorial contrast between geometric display headings (`text-wrap: balance`, restrained tracking `-0.02em` to `-0.03em`), high-legibility `15px–16px` interface copy (`45–75ch` reading measure on exam stems and prose with `text-wrap: pretty`), and crisp `tabular-nums` alignment on countdowns, timestamps, scores, and analytics columns.

### Named Rules
**The Scale & Measure Rule.** Every view separates page title, section heading, body copy (`45–75ch`), and uppercase metadata labels (`11px`, `0.06em` tracking) by clear weight and spacing intervals (`margin-top > margin-bottom`). Never mimic technical importance by styling prose in monospace.

## Layout

- **Landing & Auth (Persuade Mode):** `max-w-6xl` editorial containers with asymmetric 12-column splits (`7 cols + 5 cols`), section rhythm alternating between open typographic bands and structured reference tables or panels rather than repeated identical card grids.
- **Portals (Operate Mode):** Collapsible `256px` (collapsed `72px`) navigation rail (`w-64` when open) with sticky `64px` breadcrumb utility bar, responsive `1px` border panels, sortable `<Table>` views, and priority-ordered workflows tailored independently for Admin, Teacher, and Student roles.
- **Examination Workspace (Focus Mode):** Unmounted portal navigation and global overlays; sticky top telemetry strip (static EOZKA monogram, exam title, autosave status, countdown, submit CTA) above an asymmetric two-column workspace (`8 cols` question canvas with `max-w-[70ch]` reading measure + `4 cols` Question Palette rail, stacking below `< 1024px`).
- **Spacing Rhythm:** Tight grouping inside clusters (`gap-1.5` to `gap-2.5`, `8–10px`) contrasted cleanly against generous section and block separation (`gap-6` to `gap-12`, `24–48px`).

## Elevation & Depth

Surfaces follow the **Flat-By-Default Rule**: structure relies on subtle surface contrast (`Warm Ivory #F6F4EE` canvas vs. `Alabaster #FCFBF8` surface) and crisp `1px` mineral hairline borders (`hsl(var(--border))`). Declare either border OR overlay shadow—never stack heavy shadows under bordered cards or nest bordered cards inside bordered cards. Modal dialogs and popovers (`--shadow-overlay`) elevate cleanly above dimmed backdrops.

## Shapes

- Crisp architectural corners: `rounded-lg` (`8px`) on primary panels and dialogs, `rounded-md` (`6px`) on buttons, inputs, and table rows, and `rounded` (`4px`) on compact status tags.
- Avoid pill-shaped eyebrow badges above major headings and remove ornamental square icon boxes around standard section or KPI headings.
- Always render **Pariksha by EOZKA** assets via `ParikshaLogo` (`apps/web/public/brand/`) with natural SVG aspect ratios.

## Components

- **Buttons (`Button`):** `36px` (`h-9`) default height, `rounded-md`, `font-medium`, exponential `150ms` transition, high-contrast `2px` focus ring (`focus-visible:ring-ring`).
- **Cards (`Card`):** `Alabaster` (`#FCFBF8`) and `Mineral Charcoal` (`#181D1B`) surfaces, single `1px` border, flat at rest (no redundant stacked shadow under border). Never nest `<Card>` inside `<Card>`; use horizontal dividers (`border-t`) or subtle tonal rows (`bg-muted/35`) inside panels.
- **KPI / Metric Strips (`MetricCard`):** Flat architectural stat blocks using clean inline typographic labels + subtle unboxed inline icons + `tabular-nums` values instead of boxed icon badges.
- **Alerts (`Alert`):** Full `1px` semantic border + subtle tonal background fill + leading semantic icon (no thick `3px` rounded side-tab stripe clashing with border radius).
- **Tables (`Table`, `SortableTableHead`):** Sticky uppercase `11px` header row (`bg-muted/45`), `tabular-nums` numeric columns, minimum `44px` interactive row/button targets, horizontal scroll wrapper with zero page overflow on mobile.
- **Navigation (`AppShell`):** Role-scoped grouped navigation with clear active state highlight, collapse/expand persistence (`pariksha.ui.preferences`), mobile slide-over drawer, and complete suppression inside active/paused exam attempts.

## Do's and Don'ts

### Do:
- **Do** keep Light Mode (`#F6F4EE`) as the first-visit default and synchronize `pariksha.ui.preferences` cleanly via `/theme-init.js` without passive storage writes.
- **Do** preserve `text-wrap: balance` on major headings, `45–75ch` reading measure on exam stems, and full Latin + Devanagari rendering across UI and PDFs.
- **Do** use tables, typographic rules, and two-column editorial splits when presenting structured information rather than wrapping every item in a card.
- **Do** guard every exam-taking screen against layout shift, animated buttons/timers, global shortcuts, and external asset requests.

### Don't:
- **Don't** place kicker/eyebrow badges above page or hero `<h1>` headlines.
- **Don't** nest `<Card>` containers or decorate KPI titles with bordered square icon boxes.
- **Don't** apply side-tab (`border-l-[3px]`) stripe borders to rounded alert boxes or use bounce easing.
- **Don't** invent testimonials, fake certification seals, or synthetic usage metrics on the public site.
- **Don't** weaken proctoring hooks, immutability invariants, or Content Security Policy rules for visual experimentation.
