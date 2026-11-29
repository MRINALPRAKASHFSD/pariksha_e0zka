# Pariksha enterprise design system specification (`v1.0`)

> **Platform:** Pariksha: Institutional Examination & Browser-Based Proctoring Platform  
> **Stage:** Phase 9 Design Intelligence & Architectural Preparation  
> **Aesthetic Direction:** Quiet Institutional Authority: Graphite, Muted Emerald, Dusty Sage, Warm Ivory & Restrained Champagne  
> **Accessibility Target:** WCAG 2.2 Level AA Verified (`>= 4.5:1` text, `>= 7.0:1` exam reading copy, `>= 3.0:1` UI boundaries & data visualization)  
> **Theme Architecture:** Independently Engineered Light & Dark Themes (`Primitive -> Semantic -> Component` Three-Layer System)

---

## 1. Brand and visual direction: quiet institutional authority

Pariksha operates in high-stakes academic environments where university administrators govern institutional compliance, faculty author and grade complex assessments, and students sit for timed, proctored examinations lasting up to three hours.

Generic SaaS dashboards rely on high-chroma royal blue (`#2563EB`), stark `#FFFFFF` backgrounds, neon status badges, and decorative gradients that induce visual fatigue during prolonged reading and create unnecessary anxiety during proctored sessions. Pariksha replaces generic dashboard styling with **Quiet Institutional Authority**:

1. **Glare-Free Paper & Mineral Surfaces:** Light mode rests on **Warm Ivory** (`#F6F4EE`) paired with **Crisp Warm Alabaster** (`#FCFBF8`) cards and **Deep Graphite** (`#181D1B`) ink, emulating archival examination paper. Dark mode is engineered independently, never inverted, on **Obsidian Graphite** (`#121615`) and **Elevated Mineral Charcoal** (`#181D1B`) with **Warm Ivory** (`#ECE9E1`) typography to eliminate halation in low-light rooms.
2. **Low-Saturation Botanical & Mineral Accents:** Primary actions and authoritative confirmations use **Muted Emerald** (`#1E5643` light / `#56A88B` dark). Structural grouping, secondary controls, and navigation states use **Dusty Sage** (`#DFE7E2` light / `#242E2A` dark). Provisional states, marked-for-review questions, and non-destructive advisories use **Restrained Champagne** (`#EFE5D0` / `#5C451D` light; `#2A2419` / `#DEC596` dark).
3. **Architectural Precision Over Decoration:** Hierarchy is established through typographic scale, hairline mineral borders (`1px`), disciplined whitespace, and `tabular-nums` alignment rather than heavy drop shadows, glassmorphic blurs over text, or ornamental gradients.

### Prohibited styling patterns

| Prohibited Pattern | Reason | Pariksha Replacement |
| :--- | :--- | :--- |
| Bright Royal Blue (`#2563EB`, `blue-*`, `indigo-*`, `sky-*`) | Generic boilerplate SaaS look; high short-wavelength glare during exams | Muted Emerald (`--primary`) & Mineral Slate-Teal (`--info`) |
| Neon Green / Amber / Red (`#10B981`, `#F59E0B`, `#EF4444`) | Triggers false alarm fatigue in proctoring HUDs and dense tables | Botanical Forest (`--success`), Restrained Champagne (`--warning`), Muted Garnet (`--destructive`) |
| Decorative Mesh or Multi-Stop Gradients | Distracts examinees; degrades legibility and perceived academic rigor | Solid architectural surfaces + `1px` tonal borders |
| Pure `#FFFFFF` Full-Viewport Canvas or `#000000` OLED Black | Causes contrast halation and eye strain over 90 to 180 minute attempts | Warm Ivory `#F6F4EE` (Light) / Obsidian Graphite `#121615` (Dark) |
| Bouncy / Spring Animations in Assessment Views | Adds cognitive friction during timed exam navigation and strike recovery | Instant or crisp `150ms` opacity/color transitions; `0ms` on exam timers |
| External CDN Font Requests at Runtime (`fonts.googleapis.com`) | Leaks candidate IP metadata and fails in air-gapped / strict CSP exam labs | Self-hosted `@fontsource-variable/*` bundled directly by Vite |

---

## 2. Design intelligence synthesis

Generated and synthesized using the project-level design intelligence skills in `.agents/skills/` (`ui-ux-pro-max`, `design`, `design-system`, `ui-styling`, and `brand`):

### 2.1 Calibrated system dials (`ui-ux-pro-max`)

| Dial | Portal Console Value | Exam Focus HUD Value | Rationale |
| :--- | :---: | :---: | :--- |
| **`DESIGN_VARIANCE`** | `3 / 10` (Swiss Structured) | `2 / 10` (Strict Symmetry) | Predictable spatial placement across Admin, Faculty, and Candidate workflows |
| **`MOTION_INTENSITY`** | `2 / 10` (Subtle Micro-Transitions) | `1 / 10` (Near-Zero Motion) | Zero distraction during countdowns, autosaves, and fullscreen recovery |
| **`VISUAL_DENSITY`** | `6 / 10` (Structured Enterprise) | `4 / 10` (Spacious Reading) | Compact scanability for audit/attempt tables; generous measure for exam stems |

### 2.2 Structural archetypes

- **Structural Foundation (`minimalism-and-swiss-style`):** 12-column responsive grid, crisp `1px` borders, clear typographic hierarchy, high contrast without visual noise.
- **Operational Telemetry (`Analytics Dashboard`: Drill-Down + Comparative):** KPI metric strip -> comparative distribution / breakdown -> filterable semantic `<Table>` with `tabular-nums` alignment and non-color-solely status indicators (icon + label + tonal badge).
- **Dark Theme Engineering (Refined from `dark-mode-oled`):** Retains low white-light emission and `>= 12.7:1` primary text contrast while explicitly **rejecting** `dark-mode-oled`'s `#000000` pitch black and neon glow recommendations in favor of warm mineral charcoal (`#121615` -> `#181D1B` -> `#1F2623`).
- **Brand Mark Direction (`design/scripts/logo/search.py`):** Minimalist geometric monogram with clean vector strokes, scalable from `16x16` favicon to `40x40` portal header, replacing legacy `#1E3A8A` / `#60A5FA` royal-blue fills with Muted Emerald, Warm Ivory, and Restrained Champagne.

---

## 3. Pre-Phase 9 audit of `apps/web`

Inspection of all `61` source files in `apps/web/src` and automated scanning via `.agents/skills/design-system/scripts/validate-tokens.cjs` identified the following architectural gaps to resolve in Phase 9:

1. **Legacy Royal-Blue HSL Variables (`apps/web/src/index.css`):**
   - Light `--primary` (`224 72% 43%`) and Dark `--primary` (`220 82% 60%`) are high-saturation royal blue.
   - Neutrals (`210` to `222` hue with `28% to 47%` blue saturation) cast a cold blue-slate tint across every card, border, and muted surface.
2. **Unmapped Semantic Tokens (`apps/web/tailwind.config.ts`):**
   - `index.css` defines `--success`, `--warning`, and `--info`, but `tailwind.config.ts` never exposes them (`success`, `warning`, `info`, `champagne`, `surface`, `chart-*` are absent). Consequently, `16` component and page files fall back to `75+` hardcoded `emerald-*`, `amber-*`, and `sky-*` Tailwind utility classes.
3. **Hardcoded Hex Violations Flagged by `validate-tokens.cjs` (`5` Hex + `1` SVG Favicon):**
   - `apps/web/src/components/ParikshaLogo.tsx` (Lines 38, 43): `fill="#60A5FA"` and `stroke="#34D399"`.
   - `apps/web/public/favicon.svg` (Lines 2, 4, 5): `fill="#1E3A8A"`, `fill="#60A5FA"`, `stroke="#34D399"`.
   - `apps/web/src/pages/admin/AdminAnalyticsPage.tsx` (Line 177): `<Bar fill="#2563eb" />`.
   - `apps/web/src/components/ExamAnalyticsPanel.tsx` (Line 159): `<Bar fill="#2563eb" />`.
   - `apps/web/src/pages/student/StudentResultsPage.tsx` (Line 186): `<Bar fill="#2563eb" />`.
4. **Typography Loading Gap (`apps/web/index.html` & `package.json`):**
   - `tailwind.config.ts` references `Inter` and `JetBrains Mono`, yet neither font is loaded in `index.html` or bundled in `apps/web/package.json` (while `@fontsource/noto-sans` and `@fontsource/noto-sans-devanagari` exist only in `apps/api` for PDF generation). Browsers without local `Inter` or `JetBrains Mono` silently degrade to `system-ui` and `SFMono-Regular`.
5. **Theme Persistence & Native Control Sync (`apps/web/src/components/ThemeProvider.tsx`):**
   - Theme state lives only in React `useState` without `localStorage` persistence or `document.documentElement.style.colorScheme` synchronization, causing native `<select>` dropdowns and scrollbars to mismatch dark mode after reloads.
6. **Table & PageHeader Standardization:**
   - Several pages (`AdminAnalyticsPage`, `AdminProctoringPage`, `ExamAnalyticsPanel`, `TeacherDashboardPage`, `StudentDashboardPage`) use raw `<table>` elements and ad-hoc header `<div>` blocks rather than the shared `<Table>` and `<PageHeader>` primitives.

---

## 4. Three-layer color token architecture

Following `.agents/skills/design-system/references/token-architecture.md`, all colors flow strictly through **Primitive -> Semantic -> Component** layers.

### 4.1 Layer 1: primitive color scales

Low-saturation architectural palettes tuned so mineral neutrals (`152° to 165°` subtle sage-slate undertone) pair cleanly with Muted Emerald, Dusty Sage, Warm Ivory, and Restrained Champagne.

#### Graphite (Architectural Mineral Charcoal & Ink)
| Token | Hex | HSL | Role |
| :--- | :--- | :--- | :--- |
| `--primitive-graphite-950` | `#0C100F` | `165 14.3% 5.5%` | Deepest modal backdrop / focus ink on dark emerald |
| `--primitive-graphite-900` | `#121615` | `165 10.0% 7.8%` | Dark theme primary canvas |
| `--primitive-graphite-850` | `#181D1B` | `156 9.4% 10.4%` | Light primary ink / Dark elevated card & sidebar |
| `--primitive-graphite-800` | `#1F2623` | `154.3 10.1% 13.5%` | Dark popover, dialog & raised dropdown surface |
| `--primitive-graphite-750` | `#262F2B` | `153.3 10.5% 16.7%` | Dark subtle hairline border & recessed row hover |
| `--primitive-graphite-700` | `#313C37` | `152.7 10.1% 21.4%` | Dark strong structural divider |
| `--primitive-graphite-600` | `#4B5752` | `155 7.4% 31.8%` | Light muted/secondary typography (`7.29:1` on card) |
| `--primitive-graphite-500` | `#606F68` | `152 7.2% 40.6%` | Dark accessible form input border (`3.23:1` on card) |
| `--primitive-graphite-400` | `#838D87` | `144 4.2% 53.3%` | Light accessible form input border (`3.31:1` on card) |
| `--primitive-graphite-300` | `#9EABA4` | `147.7 7.2% 64.5%` | Dark muted/secondary typography (`7.16:1` on card) |

#### Warm Ivory (Low-Glare Archival Paper & Dark-Mode Primary Ink)
| Token | Hex | HSL | Role |
| :--- | :--- | :--- | :--- |
| `--primitive-ivory-25` | `#FCFBF8` | `45 40.0% 98.0%` | Light elevated card, modal & input background |
| `--primitive-ivory-50` | `#F6F4EE` | `45 30.8% 94.9%` | Light primary application & exam canvas |
| `--primitive-ivory-100` | `#EDEAE1` | `45 25.0% 90.6%` | Light muted surface, table header & sidebar footer |
| `--primitive-ivory-150` | `#ECE9E1` | `43.6 22.4% 90.4%` | Dark theme primary Warm Ivory foreground ink |
| `--primitive-ivory-200` | `#DDD8CC` | `43.6 20.8% 83.3%` | Light subtle structural card & table border |
| `--primitive-ivory-300` | `#C8C2B4` | `42 15.6% 74.5%` | Light emphasized section divider |

#### Muted Emerald (Institutional Primary & Verified Integrity)
| Token | Hex | HSL | Role |
| :--- | :--- | :--- | :--- |
| `--primitive-emerald-900` | `#12382B` | `159.5 51.4% 14.5%` | Deep emerald active press state (Light) |
| `--primitive-emerald-800` | `#174636` | `159.6 50.5% 18.2%` | Primary button hover state (Light) |
| `--primitive-emerald-700` | `#1E5643` | `159.6 48.3% 22.7%` | **Light Primary Action**, focus ring & primary chart series |
| `--primitive-emerald-600` | `#286E56` | `159.4 46.7% 29.4%` | Secondary emerald accent |
| `--primitive-emerald-400` | `#56A88B` | `158.8 32.3% 49.8%` | **Dark Primary Action**, focus ring & primary chart series |
| `--primitive-emerald-300` | `#7CC7AA` | `156.8 40.1% 63.3%` | Dark semantic success text & verified badge ink |
| `--primitive-emerald-100` | `#E3EFEA` | `155 27.3% 91.4%` | Light semantic success subtle fill & active nav tint |
| `--primitive-emerald-50` | `#F2F7F5` | `156 23.8% 95.9%` | Light subtle verified card wash / primary button ink (`#F7FAF8`) |
| `--primitive-emerald-950` | `#172922` | `156.7 28.1% 12.5%` | Dark semantic success subtle fill |

#### Dusty Sage (Botanical Secondary Surfaces & Quiet Chrome)
| Token | Hex | HSL | Role |
| :--- | :--- | :--- | :--- |
| `--primitive-sage-850` | `#212926` | `157.5 10.8% 14.5%` | Dark muted surface & table header |
| `--primitive-sage-800` | `#242E2A` | `156 12.2% 16.1%` | Dark secondary button & active nav pill surface |
| `--primitive-sage-700` | `#364740` | `155.3 13.6% 24.5%` | Dark secondary hover border |
| `--primitive-sage-600` | `#526E62` | `154.3 14.6% 37.6%` | Light secondary chart series |
| `--primitive-sage-300` | `#8BA398` | `152.5 11.5% 59.2%` | Dark secondary chart series |
| `--primitive-sage-200` | `#CAD6CF` | `145 14.3% 81.6%` | Light secondary button hover |
| `--primitive-sage-100` | `#DFE7E2` | `142.5 14.3% 89.0%` | Light secondary button & subtle pill fill |
| `--primitive-sage-50` | `#EEF2EF` | `135 14.3% 94.1%` | Light subtle row hover |

#### Restrained Champagne (Provisional States, Review Bookmarks & Advisories)
| Token | Hex | HSL | Role |
| :--- | :--- | :--- | :--- |
| `--primitive-champagne-900` | `#2A2419` | `38.8 25.4% 13.1%` | Dark champagne/warning subtle surface |
| `--primitive-champagne-800` | `#423620` | `38.8 34.7% 19.2%` | Dark champagne border |
| `--primitive-champagne-700` | `#5C451D` | `38.1 52.1% 23.7%` | Light champagne/warning text (`7.22:1` on `#EFE5D0`) |
| `--primitive-champagne-600` | `#8F6F38` | `37.9 43.7% 39.0%` | Light tertiary chart series & icon accent |
| `--primitive-champagne-300` | `#DEC596` | `39.2 52.2% 72.9%` | Dark champagne/warning text & logo check accent |
| `--primitive-champagne-200` | `#DECBA6` | `39.6 46.7% 76.1%` | Light champagne border |
| `--primitive-champagne-100` | `#EFE5D0` | `40.6 49.2% 87.6%` | Light champagne/warning subtle fill & review bookmark |
| `--primitive-champagne-50` | `#F8F3E8` | `41.3 50.0% 94.1%` | Light provisional banner wash |

#### Semantic Support Scales (Muted Garnet Destructive & Mineral Slate-Teal Info)
| Token | Hex | HSL | Role |
| :--- | :--- | :--- | :--- |
| `--primitive-garnet-700` | `#872420` | `2.3 61.7% 32.7%` | Light destructive badge/alert ink |
| `--primitive-garnet-600` | `#9E2F2B` | `2.1 57.2% 39.4%` | Light destructive solid button (`6.88:1` with `#FCF8F7`) |
| `--primitive-garnet-500` | `#A83834` | `2.1 52.7% 43.1%` | Dark destructive solid button (`6.07:1` with `#FCF8F7`) |
| `--primitive-garnet-300` | `#ECA09C` | `3.0 67.8% 76.9%` | Dark destructive badge/alert ink (`7.82:1` on `#2E1B1A`) |
| `--primitive-garnet-100` | `#F7E9E8` | `4.0 48.4% 93.9%` | Light destructive subtle surface |
| `--primitive-garnet-950` | `#2E1B1A` | `3.0 27.8% 14.1%` | Dark destructive subtle surface |
| `--primitive-mineral-700` | `#234E57` | `190.4 42.6% 23.9%` | Light neutral-info text (replaces `sky-*`) |
| `--primitive-mineral-300` | `#8DC0CA` | `189.8 36.5% 67.3%` | Dark neutral-info text (replaces `sky-*`) |
| `--primitive-mineral-100` | `#E4EFF1` | `189.2 31.7% 92.0%` | Light neutral-info subtle surface |
| `--primitive-mineral-950` | `#18272A` | `190.0 27.3% 12.9%` | Dark neutral-info subtle surface |

---

### 4.2 Layer 2: light and dark semantic tokens

Drop-in CSS variable contract for `apps/web/src/index.css` using Tailwind space-separated HSL channels so opacity modifiers (`bg-primary/10`, `border-warning-border`) work natively across every component:

```css
@layer base {
  :root {
    color-scheme: light;

    /* Core Surfaces & Ink (Warm Ivory & Deep Graphite) */
    --background: 45 30.8% 94.9%;          /* #F6F4EE Warm Ivory Canvas */
    --foreground: 156 9.4% 10.4%;          /* #181D1B Deep Graphite Ink */

    --card: 45 40.0% 98.0%;                /* #FCFBF8 Warm Alabaster Card */
    --card-foreground: 156 9.4% 10.4%;     /* #181D1B */

    --popover: 45 40.0% 98.0%;             /* #FCFBF8 */
    --popover-foreground: 156 9.4% 10.4%;  /* #181D1B */

    /* Brand Primary (Muted Institutional Emerald) */
    --primary: 159.6 48.3% 22.7%;          /* #1E5643 Muted Emerald */
    --primary-hover: 159.6 50.5% 18.2%;    /* #174636 Deep Emerald */
    --primary-foreground: 140 23.1% 97.5%; /* #F7FAF8 Crisp Sage-Ivory */

    /* Secondary (Dusty Sage) */
    --secondary: 142.5 14.3% 89.0%;        /* #DFE7E2 Dusty Sage */
    --secondary-foreground: 156.9 18.8% 13.5%; /* #1C2924 Deep Forest Graphite */

    /* Muted & Recessed Chrome */
    --muted: 45 25.0% 90.6%;               /* #EDEAE1 Recessed Ivory */
    --muted-foreground: 155 7.4% 31.8%;    /* #4B5752 Mineral Slate-Sage */

    /* Interactive Accent (Soft Botanical Sage Wash) */
    --accent: 142.5 14.3% 89.0%;           /* #DFE7E2 */
    --accent-foreground: 156.9 18.8% 13.5%;/* #1C2924 */

    /* Restrained Champagne (Bookmarks, Provisional Release, Highlights) */
    --champagne: 40.6 49.2% 87.6%;         /* #EFE5D0 Champagne Surface */
    --champagne-foreground: 38.1 52.1% 23.7%; /* #5C451D Antique Bronze Ink */
    --champagne-border: 39.6 46.7% 76.1%;  /* #DECBA6 */

    /* Semantic Status Families (Subtle Fill + High-Contrast Ink + Hairline) */
    --success: 158.9 53.3% 21.0%;          /* #19523E */
    --success-subtle: 155 27.3% 91.4%;     /* #E3EFEA */
    --success-foreground: 158.9 53.3% 21.0%;
    --success-border: 155 26.0% 78.0%;

    --warning: 38.1 52.1% 23.7%;           /* #5C451D */
    --warning-subtle: 40.6 49.2% 87.6%;    /* #EFE5D0 */
    --warning-foreground: 38.1 52.1% 23.7%;
    --warning-border: 39.6 46.7% 76.1%;

    --destructive: 2.1 57.2% 39.4%;        /* #9E2F2B Muted Garnet */
    --destructive-foreground: 12 45.5% 97.8%; /* #FCF8F7 */
    --destructive-subtle: 4.0 48.4% 93.9%; /* #F7E9E8 */
    --destructive-subtle-foreground: 2.3 61.7% 32.7%; /* #872420 */
    --destructive-border: 3.0 42.0% 82.0%;

    --info: 190.4 42.6% 23.9%;             /* #234E57 Mineral Slate-Teal */
    --info-subtle: 189.2 31.7% 92.0%;      /* #E4EFF1 */
    --info-foreground: 190.4 42.6% 23.9%;
    --info-border: 189.0 25.0% 79.0%;

    /* Structural Hairlines, Accessible Form Controls & Focus Ring */
    --border: 43.6 20.8% 83.3%;            /* #DDD8CC Structural Hairline */
    --input: 144 4.2% 53.3%;               /* #838D87 3.31:1 Accessible Input Border */
    --ring: 159.6 48.3% 22.7%;             /* #1E5643 7.74:1 Focus Ring */

    /* Institutional Analytics Chart Series */
    --chart-1: 159.6 48.3% 22.7%;          /* #1E5643 Muted Emerald */
    --chart-2: 154.3 14.6% 37.6%;          /* #526E62 Dusty Sage */
    --chart-3: 37.9 43.7% 39.0%;           /* #8F6F38 Restrained Champagne */
    --chart-4: 156.0 7.9% 24.7%;           /* #3A4440 Graphite */
    --chart-5: 2.1 57.2% 39.4%;            /* #9E2F2B Muted Garnet */

    --radius: 0.5rem;
  }

  .dark {
    color-scheme: dark;

    /* Core Surfaces & Ink (Obsidian Graphite & Warm Ivory) */
    --background: 165 10.0% 7.8%;          /* #121615 Obsidian Graphite Canvas */
    --foreground: 43.6 22.4% 90.4%;        /* #ECE9E1 Warm Ivory Ink */

    --card: 156 9.4% 10.4%;                /* #181D1B Elevated Mineral Charcoal */
    --card-foreground: 43.6 22.4% 90.4%;   /* #ECE9E1 */

    --popover: 154.3 10.1% 13.5%;          /* #1F2623 Raised Modal / Menu Surface */
    --popover-foreground: 43.6 22.4% 90.4%;/* #ECE9E1 */

    /* Brand Primary (Luminous Low-Chroma Sage-Emerald) */
    --primary: 158.8 32.3% 49.8%;          /* #56A88B Muted Luminous Emerald */
    --primary-hover: 158.3 35.1% 55.3%;    /* #65B598 */
    --primary-foreground: 157.5 25.0% 6.3%;/* #0C1411 Deepest Graphite Ink */

    /* Secondary (Deep Botanical Charcoal) */
    --secondary: 156 12.2% 16.1%;          /* #242E2A */
    --secondary-foreground: 142.5 12.9% 87.8%; /* #DCE4DF */

    /* Muted & Recessed Chrome */
    --muted: 157.5 10.8% 14.5%;            /* #212926 */
    --muted-foreground: 147.7 7.2% 64.5%;  /* #9EABA4 Dusty Sage-Gray */

    /* Interactive Accent */
    --accent: 156 12.2% 16.1%;             /* #242E2A */
    --accent-foreground: 43.6 22.4% 90.4%; /* #ECE9E1 */

    /* Restrained Champagne */
    --champagne: 38.8 25.4% 13.1%;         /* #2A2419 Dark Champagne Surface */
    --champagne-foreground: 39.2 52.2% 72.9%; /* #DEC596 Soft Champagne Gold */
    --champagne-border: 38.8 34.7% 24.0%;

    /* Semantic Status Families */
    --success: 156.8 40.1% 63.3%;          /* #7CC7AA */
    --success-subtle: 156.7 28.1% 12.5%;   /* #172922 */
    --success-foreground: 156.8 40.1% 63.3%;
    --success-border: 156.5 28.0% 22.0%;

    --warning: 39.2 52.2% 72.9%;           /* #DEC596 */
    --warning-subtle: 38.8 25.4% 13.1%;    /* #2A2419 */
    --warning-foreground: 39.2 52.2% 72.9%;
    --warning-border: 38.8 34.7% 24.0%;

    --destructive: 2.1 52.7% 43.1%;        /* #A83834 Solid Garnet Action */
    --destructive-foreground: 12 45.5% 97.8%; /* #FCF8F7 */
    --destructive-subtle: 3.0 27.8% 14.1%; /* #2E1B1A */
    --destructive-subtle-foreground: 3.0 67.8% 76.9%; /* #ECA09C */
    --destructive-border: 3.0 32.0% 25.0%;

    --info: 189.8 36.5% 67.3%;             /* #8DC0CA */
    --info-subtle: 190.0 27.3% 12.9%;      /* #18272A */
    --info-foreground: 189.8 36.5% 67.3%;
    --info-border: 190.0 28.0% 23.0%;

    /* Structural Hairlines, Accessible Form Controls & Focus Ring */
    --border: 153.3 10.5% 16.7%;           /* #262F2B Subtle Structural Hairline */
    --input: 152 7.2% 40.6%;               /* #606F68 3.23:1 Accessible Input Border */
    --ring: 158.8 32.3% 49.8%;             /* #56A88B 6.55:1 Focus Ring */

    /* Institutional Analytics Chart Series */
    --chart-1: 158.8 32.3% 49.8%;          /* #56A88B Luminous Muted Emerald */
    --chart-2: 152.5 11.5% 59.2%;          /* #8BA398 Dusty Sage */
    --chart-3: 39.2 40.5% 63.7%;           /* #C8AE7D Restrained Champagne */
    --chart-4: 49.1 7.1% 69.6%;            /* #B7B5AC Warm Ivory-Slate */
    --chart-5: 2.7 57.3% 62.4%;            /* #D66D68 Soft Garnet */
  }
}
```

### 4.3 Layer 3: component and exam domain tokens

| Domain Surface / Control | Token Mapping | Purpose |
| :--- | :--- | :--- |
| **Sidebar Active Item** | `bg-primary/10 text-primary border-l-2 border-primary` | Crisp institutional indicator without heavy pill fills |
| **Question Palette: Unvisited** | `bg-card text-muted-foreground border-border` | Neutral unattempted state |
| **Question Palette: Current** | `ring-2 ring-primary border-primary bg-card text-foreground font-semibold` | Distinct geometric indicator independent of fill color |
| **Question Palette: Answered** | `bg-success-subtle text-success-foreground border-success-border` | Calm botanical confirmation |
| **Question Palette: Marked for Review** | `bg-champagne text-champagne-foreground border-champagne-border` | Restrained Champagne bookmark (replaces harsh amber) |
| **Proctoring HUD: Nominal** | `bg-success-subtle text-success-foreground border-success-border` | Verified camera, screen share, fullscreen & heartbeat |
| **Proctoring HUD: Grace / Paused** | `bg-warning-subtle text-warning-foreground border-warning-border` | Recoverable fullscreen/media interruption notice |
| **Proctoring HUD: Strike / Critical** | `bg-destructive-subtle text-destructive-subtle-foreground border-destructive-border` | Server-confirmed strike increment or connection loss |

---

### 4.4 Verified WCAG 2.2 AA contrast matrix

Every foreground/background, control boundary, focus ring, and chart series pair was mathematically verified using WCAG 2.1 relative luminance (`(L1 + 0.05) / (L2 + 0.05)`):

| Theme | Token Pair | Foreground | Surface | Contrast Ratio | WCAG Target | Result |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| **Light** | Body Ink on Warm Ivory Canvas | `#181D1B` | `#F6F4EE` | **15.52 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Body Ink on Alabaster Card | `#181D1B` | `#FCFBF8` | **16.49 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Muted Ink on Warm Ivory Canvas | `#4B5752` | `#F6F4EE` | **6.86 : 1** | `>= 4.5:1` | AA Pass |
| **Light** | Muted Ink on Recessed Muted Surface | `#4B5752` | `#EDEAE1` | **6.27 : 1** | `>= 4.5:1` | AA Pass |
| **Light** | Muted Ink on Alabaster Card | `#4B5752` | `#FCFBF8` | **7.29 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Primary Button Label on Muted Emerald | `#F7FAF8` | `#1E5643` | **8.10 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Primary Emerald Link on Ivory Canvas | `#1E5643` | `#F6F4EE` | **7.74 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Secondary Ink on Dusty Sage | `#1C2924` | `#DFE7E2` | **11.97 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Champagne Ink on Champagne Surface | `#5C451D` | `#EFE5D0` | **7.22 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Destructive Button Label on Garnet | `#FCF8F7` | `#9E2F2B` | **6.88 : 1** | `>= 4.5:1` | AA Pass |
| **Light** | Destructive Badge Ink on Subtle Fill | `#872420` | `#F7E9E8` | **7.72 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Success Badge Ink on Subtle Fill | `#19523E` | `#E3EFEA` | **7.68 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Info Badge Ink on Mineral Fill | `#234E57` | `#E4EFF1` | **7.79 : 1** | `>= 4.5:1` | AAA Pass |
| **Light** | Form Input Border on Card | `#838D87` | `#FCFBF8` | **3.31 : 1** | `>= 3.0:1` | AA Pass |
| **Light** | Chart Series `1 to 5` on Card | `#1E5643`..`#9E2F2B` | `#FCFBF8` | **4.51 to 9.75 : 1** | `>= 3.0:1` | AA Pass |
| **Dark** | Warm Ivory Ink on Graphite Canvas | `#ECE9E1` | `#121615` | **15.03 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Warm Ivory Ink on Charcoal Card | `#ECE9E1` | `#181D1B` | **14.07 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Warm Ivory Ink on Popover / Dialog | `#ECE9E1` | `#1F2623` | **12.73 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Dusty Sage Muted Ink on Canvas | `#9EABA4` | `#121615` | **7.66 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Dusty Sage Muted Ink on Card | `#9EABA4` | `#181D1B` | **7.16 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Dusty Sage Muted Ink on Muted Surface | `#9EABA4` | `#212926` | **6.25 : 1** | `>= 4.5:1` | AA Pass |
| **Dark** | Graphite Ink on Luminous Emerald Button | `#0C1411` | `#56A88B` | **6.56 : 1** | `>= 4.5:1` | AA Pass |
| **Dark** | Luminous Emerald Link on Card / Muted | `#56A88B` | `#181D1B` / `#212926` | **5.99 / 5.23 : 1** | `>= 4.5:1` | AA Pass |
| **Dark** | Secondary Ink on Dark Sage Surface | `#DCE4DF` | `#242E2A` | **10.81 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Champagne Ink on Dark Champagne Surface | `#DEC596` | `#2A2419` | **9.18 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Destructive Button Label on Garnet | `#FCF8F7` | `#A83834` | **6.07 : 1** | `>= 4.5:1` | AA Pass |
| **Dark** | Destructive Badge Ink on Subtle Fill | `#ECA09C` | `#2E1B1A` | **7.82 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Success Badge Ink on Subtle Fill | `#7CC7AA` | `#172922` | **7.70 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Info Badge Ink on Mineral Fill | `#8DC0CA` | `#18272A` | **7.73 : 1** | `>= 4.5:1` | AAA Pass |
| **Dark** | Form Input Border on Card / Canvas | `#606F68` | `#181D1B` / `#121615` | **3.23 / 3.45 : 1** | `>= 3.0:1` | AA Pass |
| **Dark** | Chart Series `1 to 5` on Card | `#56A88B`..`#D66D68` | `#181D1B` | **5.08 to 8.31 : 1** | `>= 3.0:1` | AA Pass |

---

## 5. Typography system

### 5.1 Self-hosted font stack

To uphold Pariksha's strict privacy and proctoring posture (zero external Google Fonts CDN calls during candidate sessions and full offline/Docker staging compatibility), fonts are bundled locally via `@fontsource-variable` packages in `apps/web`:

1. **Display & Institutional Headings (`font-display`):** **`Plus Jakarta Sans Variable`** (`@fontsource-variable/plus-jakarta-sans`)
   - Geometric precision with warm humanist terminals; conveys executive authority on page titles, hero statements, and scorecard headers without feeling sterile.
2. **UI Controls, Data Tables & Examination Reading Copy (`font-sans`):** **`Inter Variable`** (`@fontsource-variable/inter`) + `Noto Sans Devanagari` fallback
   - OpenType features enabled globally: `font-feature-settings: "cv02", "cv03", "cv04", "cv11"` (disambiguated `I`, `l`, `1`, `0` critical for technical/CS examination prompts and course codes).
3. **Timers, Receipts, Telemetry & Scores (`font-mono`):** **`JetBrains Mono Variable`** (`@fontsource-variable/jetbrains-mono`)
   - Enforces `font-variant-numeric: tabular-nums` so ticking countdown clocks (`01:29:59 -> 01:29:58`), strike tallies (`1 / 2`), database latencies (`2 ms`), and percentage columns never jitter horizontally.

```ts
// tailwind.config.ts fontFamily extension
fontFamily: {
  display: ["Plus Jakarta Sans Variable", "Plus Jakarta Sans", "Inter Variable", "system-ui", "sans-serif"],
  sans: ["Inter Variable", "Inter", "Noto Sans", "Noto Sans Devanagari", "system-ui", "-apple-system", "sans-serif"],
  mono: ["JetBrains Mono Variable", "JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
}
```

### 5.2 Type scale and reading measure

| Token / Role | Font Family | Size (`rem` / `px`) | Weight | Line Height | Letter Spacing | Usage |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `display-hero` | `font-display` | `2.5rem` (`40px`) / `lg:3rem` (`48px`) | `600` | `1.12` | `-0.025em` | Public overview hero title |
| `heading-page` (`h1`) | `font-display` | `1.5rem` (`24px`) / `sm:1.75rem` (`28px`) | `600` | `1.20` | `-0.02em` | `<PageHeader>` portal titles |
| `heading-section` (`h2`) | `font-display` | `1.125rem` (`18px`) | `600` | `1.30` | `-0.015em` | Major workspace section headings |
| `heading-card` (`h2` / `h3`) | `font-sans` | `0.9375rem` (`15px`) | `600` | `1.35` | `-0.01em` | `<CardTitle>`, modal titles |
| `exam-prompt` | `font-sans` | `1.0rem` (`16px`) / `md:1.0625rem` (`17px`) | `450` / `400` | `1.65` | `0em` | Candidate question stems (`max-w-[70ch]` measure) |
| `body-default` | `font-sans` | `0.875rem` (`14px`) | `400` | `1.55` | `0em` | Standard portal copy, form inputs, table cells |
| `body-caption` | `font-sans` | `0.75rem` (`12px`) | `400` to `500` | `1.45` | `0.01em` | `<CardDescription>`, helper hints, timestamps |
| `overline-label` | `font-sans` | `0.6875rem` (`11px`) | `600` | `1.30` | `0.07em` | Uppercase sidebar group headers & `<TableHead>` |
| `metric-kpi` | `font-display` | `1.625rem` (`26px`) | `600` | `1.15` | `-0.02em` | `<MetricCard>` values (`tabular-nums`) |
| `timer-hud` | `font-mono` | `1.125rem` (`18px`) | `600` | `1.00` | `-0.01em` | Live server-synced exam countdown (`tabular-nums`) |
| `code-receipt` | `font-mono` | `0.75rem` (`12px`) | `500` | `1.40` | `0em` | Audit action codes, receipt IDs, policy versions |

---

## 6. Grid, density tiers, elevation, and motion

### 6.1 Console vs. exam focus density

Pariksha serves two fundamentally different cognitive modes:

1. **Portal Console Mode (Admin, Faculty, Student Overview):**
   - **Container:** `max-w-7xl` (`1280px`) centered with `px-4 sm:px-6 lg:px-8` and `py-6 lg:py-8` rhythm.
   - **Vertical Rhythm:** `space-y-6` (`24px`) between sections; `gap-4` (`16px`) in 4-column KPI grids (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`).
   - **Table Cell Density:** `px-4 py-2.5` (`40px` row height) with sticky header option, subtle `divide-y divide-border`, and `hover:bg-muted/45`.
2. **Distraction-Free Exam Focus Mode (`StudentExamTakingPage`):**
   - **Chrome Suppression:** `AppShell` hides sidebar and global navigation (`isExamFocusMode`).
   - **Layout:** Sticky `56px` authoritative telemetry top bar (Exam Title + Autosave Badge + Connection Indicator + Strike Counter + Champagne/Emerald Timer Pill + Submit CTA) above a `12`-column workspace (`lg:col-span-8` Question & Answer Canvas with `p-6 md:p-8` breathing room + `lg:col-span-4` sticky Question Palette & Compact Camera Continuity Preview).
   - **Reading Measure:** Question prompts constrained to `max-w-[70ch]` with generous `space-y-4` option cards (`min-h-[48px]` click targets) so candidates never mis-click options under time pressure.

### 6.2 Borders, radius, and shadow scale

- **Radius Scale:** `--radius: 0.5rem` (`8px` for cards, modals, and major containers; `6px` for buttons, inputs, and alerts; `4px` for compact status badges and code chips).
- **Surface Separation:** Primary separation relies on **surface contrast** (`--background` Warm Ivory `#F6F4EE` vs. `--card` Warm Alabaster `#FCFBF8` in Light; `--background` `#121615` vs. `--card` `#181D1B` in Dark) reinforced by a crisp `1px solid hsl(var(--border))`.
- **Elevation Tokens:**
  - `--shadow-card`: `0 1px 2px 0 rgb(18 22 21 / 0.04)` (Light) / `0 1px 2px 0 rgb(0 0 0 / 0.28)` (Dark): subtle card depth.
  - `--shadow-overlay`: `0 12px 32px -8px rgb(18 22 21 / 0.14)` (Light) / `0 16px 40px -8px rgb(0 0 0 / 0.55)` (Dark): reserved strictly for `<DialogContent>`, `<DropdownMenu>`, and toasts.

### 6.3 Motion and reduced-motion rules

- **Micro-Interactions:** `150ms cubic-bezier(0.16, 1, 0.3, 1)` on background, border, and opacity changes only.
- **Modal & Drawer Entry:** `160ms` subtle opacity + `scale(0.98 -> 1)` via `tailwindcss-animate`.
- **Strict Zero-Animation Zones:** Countdown timer digits, live Socket.IO proctoring table refreshes, and fullscreen strike recovery dialogs render **immediately** with zero bounce or layout shift.
- **`prefers-reduced-motion: reduce`:** Preserved globally in `index.css` (`animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; scroll-behavior: auto`).

---

## 7. Component and portal specifications

### 7.1 Brand mark (`ParikshaLogo.tsx` and `public/favicon.svg`)

- Replace royal-blue `#1E3A8A` / `#60A5FA` and neon `#34D399` with semantic SVG tokens:
  - **Container Squircle (`rx="7"`):** `fill="#1E5643"` (Muted Emerald) in static `favicon.svg`; `className="fill-primary"` in `ParikshaLogo.tsx`.
  - **Primary 'P' Architectural Stroke:** `stroke="#F7FAF8"` (`className="stroke-primary-foreground"`).
  - **Inner Counter Accent:** Dusty Sage / Champagne translucent fill (`fill="hsl(var(--champagne))"` at `0.35` opacity in Light, `0.28` in Dark).
  - **Integrity Verification Checkmark:** Restrained Champagne (`#DEC596` on dark container / `#E5C98B` in `favicon.svg`), symbolizing verified academic integrity without neon green.

### 7.2 Shared UI primitives (`apps/web/src/components/ui/*`)

| Component | Refinement Specification |
| :--- | :--- |
| **`Button`** | Variants: `default` (`bg-primary text-primary-foreground hover:bg-[hsl(var(--primary-hover))] shadow-xs`), `secondary` (`bg-secondary text-secondary-foreground hover:bg-secondary/80`), `outline` (`border-input bg-card hover:bg-muted text-foreground`), `champagne` (`bg-champagne text-champagne-foreground border border-champagne-border`), `destructive`, `ghost`. Minimum `h-9` (`36px`) console / `h-10` (`40px`) primary forms & exam actions. |
| **`Badge`** | Semantic variants consume `--success-subtle` / `--success-foreground` / `--success-border`, `--warning-subtle` (Champagne), `--destructive-subtle`, and `--info-subtle` (Mineral Slate-Teal). Zero hardcoded `emerald-*`, `amber-*`, or `sky-*` classes. |
| **`Alert`** | Left accent bar (`border-l-[3px]`) + subtle tonal fill + Lucide status icon + `role="alert"` / `role="status"` preserved for screen readers and existing tests. |
| **`Card` & `MetricCard`** | `rounded-lg border border-border bg-card shadow-card`. `MetricCard` displays `overline-label` title, muted `16px` icon in a subtle `bg-muted/60` `28x28` badge frame, and `font-display tabular-nums` KPI figure. |
| **`Table`** | Standardized across all Admin, Faculty, and Student tables: `bg-muted/50` header with `11px` uppercase `tracking-wider` labels, `tabular-nums` right-aligned numeric columns, and `hover:bg-muted/35` row transitions. |
| **`Input` & `Select`** | `border-input` (`>= 3.23:1` contrast in both Light & Dark), `bg-card`, `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background`. Shared `<Select>` styling replaces unstyled raw `<select>` elements while keeping native `<select>` DOM semantics so all Vitest/Playwright selectors continue passing. |
| **`Dialog`** | `bg-popover` in Dark mode (`#1F2623`) so modals sit visibly elevated above `#121615` / `#181D1B` backdrops with a crisp `border-border` frame. |

### 7.3 Recharts data visualization theme

All charts in `AdminAnalyticsPage.tsx`, `ExamAnalyticsPanel.tsx`, and `StudentResultsPage.tsx` must consume CSS variables via a shared `chartTheme.ts` helper instead of `#2563eb`:

- **Primary Bar Fill (Score Distribution & Course Trends):** `hsl(var(--chart-1))` (Muted Emerald `#1E5643` Light / `#56A88B` Dark) with `radius={[4, 4, 0, 0]}` and active hover cursor `fill="hsl(var(--muted) / 0.55)"`.
- **Secondary / Comparison Series:** `hsl(var(--chart-2))` (Dusty Sage) and `hsl(var(--chart-3))` (Restrained Champagne).
- **Grid & Axes:** `CartesianGrid` `stroke="hsl(var(--border))"` (`strokeDasharray="3 3"`), `XAxis`/`YAxis` ticks in `hsl(var(--muted-foreground))` (`12px`, `JetBrains Mono` for numeric ticks).
- **Accessible Fallback:** Every chart remains paired with its adjacent structured summary badges and `<Table>` breakdown so screen-reader and keyboard users have complete data parity.

### 7.4 Portal surface rules

1. **Public Overview & Institutional Login (`LandingOverviewPage`, `LoginPage`, `SecurityLimitationsPage`):**
   - Editorial Swiss split hero on Warm Ivory / Obsidian Graphite; architectural trust card highlighting `Zero Sensitive Browser Storage`, `Immutable Submission Receipts`, and `Local Media Continuity Only` with Muted Emerald verification icons and Restrained Champagne `Server-Authoritative` badge.
   - Centered institutional credential card on `/login` with clear security posture callouts and zero visual clutter.
2. **Administrator Console (`AdminDashboardPage`, `AdminProctoringPage`, `AdminAnalyticsPage`, `AdminSystemHealthPage`, `AdminExamsPage`, `AdminUsersPage`, `AdminAuditLogsPage`):**
   - Collapsible `256px` / `72px` sidebar with subtle active emerald rail, grouped section headers (`Operations`, `Assessment & Integrity`, `Governance`, `Account`), and persistent theme switcher.
   - `AdminProctoringPage` policy matrix cards gain clean toggle rows, tabular numeric threshold inputs, and semantic live attempt telemetry (`IN_PROGRESS` emerald, `PAUSED` champagne, `TERMINATED` / `AUTO_SUBMITTED` garnet).
3. **Faculty Portal (`TeacherDashboardPage`, `TeacherExamEditorPage`, `ExamGradingWorkspace`, `TeacherAssignmentsPage`):**
   - Standardized `<PageHeader>` and `<MetricCard>` 5-column KPI row on `TeacherDashboardPage`.
   - `ExamGradingWorkspace` uses Muted Emerald for auto-graded full credit, Restrained Champagne callouts for pending subjective evaluations and provisional publication notices, and clean monospace revision history logs.
4. **Candidate Workspace (`StudentDashboardPage`, `StudentExamPreflightPage`, `StudentExamTakingPage`, `StudentResultsPage`, `StudentResultDetailPage`):**
   - `StudentExamPreflightPage`: Calm step-by-step hardware readiness cards (Webcam, Screen Share, Fullscreen) transitioning from neutral border to `border-success-border bg-success-subtle/50` as each check passes, with Restrained Champagne guidance for Safari/macOS permissions.
   - `StudentExamTakingPage`: Glare-free Warm Ivory / Obsidian Graphite reading canvas, high-legibility radio/checkbox option rows (`border-primary bg-primary/8` when selected), Champagne `Mark for Review` toggle, and unmistakable yet non-panicking fullscreen recovery dialog.
   - `StudentResultDetailPage`: Official academic transcript aesthetic with tabular score breakdown, question-by-question rubric feedback, and one-click Unicode PDF marksheet download.

---

## 8. Responsive layout and WCAG 2.2 AA rules

### 8.1 Breakpoints

| Breakpoint | Viewport | Layout Adaptation |
| :--- | :--- | :--- |
| **Mobile (`< 640px`, tested at `375px`)** | `375px  to  639px` | Slide-over drawer navigation (`w-64`), stacked `<PageHeader>` actions, single-column KPI cards, horizontally scrollable `<Table>` containers, bottom-accessible Question Palette sheet/card in Exam view. |
| **Tablet (`sm: 640px`  to  `md: 768px`)** | `640px  to  1023px` | Compact sidebar / drawer transition at `md:768px`, 2-column KPI & form grids, preserved touch target minimum (`>= 44x44px` on mobile controls). |
| **Desktop (`lg: 1024px`  to  `xl: 1280px+`)** | `1024px  to  1440px+` | Full `w-64` collapsible sidebar, 4/5-column KPI strips, 12-column split analytics & `8/4` Exam Taking + Question Palette workspace. |

### 8.2 Accessibility invariants

- **Keyboard Focus Visibility (`2.4.7` & `2.4.11`):** `2px solid hsl(var(--ring))` with `2px` offset (`7.74:1` Light / `6.55:1` Dark), unobscured by sticky headers in all scroll states.
- **Non-Color State Distinction (`1.4.1`):** Every status badge, proctoring indicator, and question palette button pairs color with text labels, distinct borders/rings, or Lucide icons (`CheckCircle2`, `Bookmark`, `ShieldAlert`, `PauseCircle`).
- **DOM & Test Contract Preservation:** All existing `aria-label`, `role`, `htmlFor`/`id`, route paths, button text labels, and modal semantics remain 100% intact so zero regressions occur across the `211` Vitest tests and `12` Chromium and WebKit Playwright E2E tests.

---

## 9. Implementation workstreams

When Phase 9 implementation begins, execute changes in six atomic, verifiable workstreams without touching backend security invariants or database records:

### Workstream 1: Self-Hosted Fonts, Token Foundation & Theme Persistence
1. Add `@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/inter`, and `@fontsource-variable/jetbrains-mono` to `apps/web/package.json` and import them in `apps/web/src/main.tsx`.
2. Update `apps/web/src/index.css` with the Primitive, Light (`:root`), and Dark (`.dark`) semantic token layers and `tabular-nums` utility rules.
3. Extend `apps/web/tailwind.config.ts` with `fontFamily.display`, `champagne`, `success`, `warning`, `destructive-subtle`, `info`, `chart-1..5`, and `--shadow-card` / `--shadow-overlay`.
4. Upgrade `apps/web/src/components/ThemeProvider.tsx` + inline theme-init script in `apps/web/index.html` to persist user preference in `localStorage` (`pariksha.ui.preferences`, written only on explicit user interaction outside active exams) and sync `document.documentElement.style.colorScheme`.

### Workstream 2: Brand Mark & Shared UI Primitives
1. Refactor `apps/web/src/components/ParikshaLogo.tsx` and `apps/web/public/favicon.svg` to the Muted Emerald, Warm Ivory, and Restrained Champagne geometric mark (eliminating `#1E3A8A`, `#60A5FA`, and `#34D399`).
2. Upgrade `button.tsx`, `badge.tsx`, `alert.tsx`, `card.tsx`, `metric-card.tsx`, `page-header.tsx`, `table.tsx`, `input.tsx`, `select.tsx`, `tabs.tsx`, `dialog.tsx`, `progress.tsx`, and `empty-state.tsx` to use semantic tokens exclusively.
3. Add `apps/web/src/lib/chartTheme.ts` exporting theme-aware Recharts axis, grid, tooltip, and series token helpers.

### Workstream 3: Application Shell, Public Overview & Authentication
1. Refine `AppShell.tsx` (active sidebar rail, refined typography, mobile drawer polish, sticky top bar border/backdrop, role badge styling).
2. Elevate `LandingOverviewPage.tsx`, `LoginPage.tsx`, `SecurityLimitationsPage.tsx`, `SecuritySettingsPage.tsx`, and `UnauthorizedPage.tsx` with `font-display` headings and semantic status surfaces.

### Workstream 4: Administrator & Faculty Portals + Data Visualization
1. Migrate `AdminAnalyticsPage.tsx`, `ExamAnalyticsPanel.tsx`, and `StudentResultsPage.tsx` Recharts `<Bar>` fills from `#2563eb` to `hsl(var(--chart-1))`.
2. Standardize `<PageHeader>`, `<MetricCard>`, and `<Table>` usage and replace inline `emerald-*`/`amber-*` classes across `AdminDashboardPage`, `AdminProctoringPage`, `AdminSystemHealthPage`, `AdminExamDetailPage`, `TeacherDashboardPage`, `TeacherExamEditorPage`, and `ExamGradingWorkspace`.

### Workstream 5: Candidate Preflight, Distraction-Free Exam HUD & Scorecards
1. Refine `StudentExamPreflightPage.tsx` hardware verification cards and browser guidance banners using semantic `success` and `champagne` tokens.
2. Polish `StudentExamTakingPage.tsx` top telemetry HUD, `70ch` question reading canvas, option selection states, Champagne review bookmarks, and fullscreen/media recovery dialogs, preserving every single lockdown hook, sequence number, and WebKit fullscreen handler untouched.
3. Polish `StudentDashboardPage.tsx`, `StudentExamsPage.tsx`, `StudentExamHistoryPage.tsx`, `StudentResultsPage.tsx`, and `StudentResultDetailPage.tsx`.

### Workstream 6: Automated Token Audit & Full Verification Gate
1. Run `node .agents/skills/design-system/scripts/validate-tokens.cjs -d apps/web/src` to confirm **zero** hardcoded hex colors remain in application components.
2. Run `npm run typecheck`, `npm run lint`, `npm test` (`211/211` Vitest), `npm run build`, and `npm run test:e2e` (`12/12` Chromium and WebKit Playwright) plus visual inspection in both Light and Dark themes across `375px`, `768px`, `1024px`, and `1440px`.

---

## 10. Official Pariksha by EOZKA brand identity & light-first experience (`v1.1`)

See [`docs/design-system/BRAND_GUIDELINES.md`](BRAND_GUIDELINES.md) for full asset usage, clear-space, and typography specifications.

### 10.1 Brand lockups & UI color separation

- **Product & Parent Attribution:** Product spelling is **`Pariksha`**, parent company is **`EOZKA`**, attribution lockup is **`Pariksha by EOZKA`**, and the corporate tagline **`Augmenting Sentient.`** is preserved verbatim in official horizontal and corporate lockups.
- **Role of Corporate Brand Colors vs. Interactive UI Tokens:**
  - Deep EOZKA Navy (`--brand-navy`, `#101E44` Light / Reversed `#F4F1EA` Dark) and Champagne Gold (`--brand-gold`, `#B88E32` Light / `#D8B460` Dark) anchor official logos, horizontal divider rules, and formal PDF/printed marksheet letterheads.
  - Interactive UI buttons, active navigation indicators, links, focus rings, and data charts retain **Muted Emerald (`--primary`, `#1E5643` Light / `#56A88B` Dark)** over **Warm Ivory (`#F6F4EE`)** / **Obsidian Graphite (`#121615`)**.
  - Light-mode body text never uses low-contrast champagne gold directly against Warm Ivory; amber/champagne text badges always resolve to `--champagne-foreground` (`#5C451D`).

### 10.2 Default Light Mode architecture & FOUC prevention

- **Explicit Light-First Default:** Both [`apps/web/src/components/ThemeProvider.tsx`](../../apps/web/src/components/ThemeProvider.tsx) and [`apps/web/public/theme-init.js`](../../apps/web/public/theme-init.js) initialize `themeMode` to **`"light"`** for first-time visitors and fall back safely to `"light"` when `pariksha.ui.preferences` is missing, malformed, or lacks a valid `themeMode`.
- **OS Preference Override Behavior:** When no explicit preference is saved (default `"light"`), `prefers-color-scheme: dark` does **not** override Light Mode. Users retain full manual switching across `light`, `dark`, and `system` via the `AppearanceMenu` or `SecuritySettingsPage` outside active exams.
- **CSP-Compliant Synchronous Pre-Paint Loader:** `apps/web/index.html` loads local `/theme-init.js` synchronously in `<head>` (compatible with strict `script-src 'self'` CSP policies) and updates `<meta name="theme-color">` (`#F6F4EE` light / `#121615` dark) cleanly before first paint, eliminating dark-to-light flashing without writing to `localStorage` on passive loads.

### 10.3 Production brand assets (`apps/web/public/brand/`)

| Asset | Role | Dimensions / ViewBox |
| :--- | :--- | :--- |
| `pariksha-logo-light.svg` | Full horizontal lockup (`PARIKSHA`, `eozka`, `Augmenting Sentient.`) for Light surfaces | Vector `1480x510` |
| `pariksha-logo-dark.svg` | Reversed Ivory + luminous Gold full lockup for Dark surfaces | Vector `1480x510` |
| `pariksha-logo-compact-light.svg` / `-dark.svg` | Horizontal lockup omitting sub-tagline for navbars and drawers | Vector `1480x470` |
| `pariksha-logo-monochrome.svg` | Single-ink `#111827` lockup for print stylesheets & formal documents | Vector `1480x510` |
| `pariksha-monogram.svg`, `-light.svg`, `-dark.svg`, `-monochrome.svg` | Standalone EOZKA infinity (`eo`) + mortarboard + open book monogram | Vector `552x470` |
| `pariksha-monogram-compact.svg` | High-legibility Ivory badge icon for collapsed sidebar and small chrome (`<= 32px`) | Vector `640x640` |
| `pariksha-monogram.png` | Cleaned, noise-trimmed transparent high-res raster monogram (`552x470`) | PNG `552x470` |
| `eozka-logo.svg`, `-light.svg`, `-dark.svg` | Standalone parent **EOZKA** corporate wordmark (`Augmenting Sentient.`) | Vector `874x356` |
| `favicon.svg`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png` | Cross-browser tab icons and iOS home screen touch icon (`180x180`) | SVG & PNG |

- All SVG brand assets use true traced cubic Bézier `<path>` outlines with transparent backgrounds (`fill-rule="evenodd"`) rather than wrapped raster `<image>` tags.
- Official printable PDF reports and student marksheets ([`apps/api/src/lib/pdfGenerator.ts`](../../apps/api/src/lib/pdfGenerator.ts)) draw the EOZKA vector monogram natively in PDF paths alongside embedded Latin + Devanagari fonts without external network fetches or historical record changes.

---

## 11. Impeccable design craft & Swiss-editorial refinement (`v1.2`)

Complementing the system specification above, [`DESIGN.md`](../../DESIGN.md) and [`PRODUCT.md`](../../PRODUCT.md) serve as the root Impeccable design & product contracts governing layout craft, elevation discipline, typography measure, and runtime polish:

- **Single-Elevation Discipline & Flat Lists:** Bordered `<Card>` surfaces no longer stack outer elevation shadows; nested sub-cards inside dashboards (`AdminDashboardPage`, `TeacherDashboardPage`, `StudentDashboardPage`), analytics (`AdminAnalyticsPage`), preflight (`StudentExamPreflightPage`), `StudentResultsPage`, `AcademicCalendarPage`, and `ContextualOnboarding` use `divide-y divide-border` rows, `dl` key-value lists, or subtle tonal bands.
- **Uncluttered Headings & Iconography:** Public hero copy on `LandingOverviewPage` maintains a `max-w-[58ch]` reading measure without eyebrow kicker pills; `<MetricCard>` renders unboxed inline icons paired with `12px` labels; `<Alert>` uses full `1px` perimeter rules without `border-l-[3px]` stripe clashes.
- **Microtypography, Contrast & Mobile Ergonomics:** UI body labels meet a `>= 12px` legibility floor (`text-xs` / `11px` uppercase column headers only), global `input::placeholder, textarea::placeholder` enforce `hsl(var(--muted-foreground))` (`opacity: 1`) for `>= 4.5:1` AA contrast, mobile controls scale cleanly (`text-base md:text-sm` preventing iOS focus zoom, `44px` drawer toggles, accessible dialog semantics), and `tabular-nums` prevents layout jitter across all timers and tables.
- **Devanagari & Reduced-Motion Refinements:** Bold `@fontsource/noto-sans-devanagari/devanagari-700.css` supplements normal weight for Hindi/Sanskrit headings, `text-wrap: balance` / `pretty` guard heading orphans, and reduced-motion styles preserve `120ms` opacity/color state transitions while suppressing spatial translation.
- **Focus Mode & Responsive Ordering:** `StudentExamTakingPage` orders the active question canvas ahead of the Question Palette on `< 1024px` screens (`order-1 lg:order-2`) while preserving all server timers, media streams, fullscreen listeners, and submission confirmation contracts.

---

## 12. Phase 9.3 hybrid photography & product-led architecture (`v1.3`)

Extending [`DESIGN.md`](../../DESIGN.md), Phase 9.3 integrates authentic architectural campus photography supplied directly by the project owner alongside an interactive product-led landing page, a full-height split-screen authentication portal, and priority-led continuous academic ledgers across authenticated portals:

- **Constant Institutional Navy & Gold Surface Tokens:** `--institutional-navy` (`#101E44`), `--institutional-navy-foreground` (`#FCFBF8`), and `--institutional-gold` (`#D8B460`) guarantee high-contrast Deep Navy priority cards, closing institutional bands, and split-screen brand panels across both Light and Dark themes without color inversion issues.
- **Public Landing (`LandingOverviewPage`):** Uses a sticky full-width architectural navigation bar, an asymmetric 6/6 hero (`Empowering education. Preserving integrity.`), an unobstructed `aspect-[2/1]` aerial campus panorama (`campus-aerial.webp`) stacked above a functional three-role interactive preview dock (`Candidate Focus Mode`, `Faculty Authoring`, `Admin Approval`), an asymmetric capabilities & coastal modern campus section (`campus-modern.webp`), a three-tab interactive studio specimen (`Authoring Studio`, `Subjective Grading`, `Academic Calendar`), role-separated workspaces (`/admin`, `/teacher`, `/student`), a closing EOZKA Deep Navy banner pairing `Building the future of academic assessment.` with `campus-riverside.webp`, and a dual-lockup attribution footer (`Pariksha by EOZKA` + `eozka`).
- **Full-Height Split-Screen Login (`LoginPage`):** Full-viewport `min-h-screen` 6/6 split coupling an EOZKA Deep Navy institutional brand column and authentic collegiate quadrangle frame (`campus-heritage.webp`, `object-[62%_40%]`) with a generous **Warm Ivory** (`#F6F4EE`) authentication sheet (`h-12` controls, rounded pill `Sign In`, CSRF/HttpOnly disclosures, inline theme switch), collapsing cleanly into a mobile-first compact header below `< 1024px`.
- **Priority-Led Portal Ledgers (`AdminDashboardPage`, `TeacherDashboardPage`, `StudentDashboardPage`):** Replace uniform KPI card rows with continuous hairline-divided broadsheet metric ledgers (`divide-border`) anchored by high-priority **EOZKA Deep Navy** spotlight cards for pending approvals (`Admin`) and next/resumable examinations (`Student`), while keeping active examinations (`StudentExamTakingPage`) completely free of decorative photography and motion.
- **Local WebP Media Assets & Provenance (`apps/web/public/photography/`):** Authentic project-owner supplied photographs preserved untouched in `docs/design-system/photography-originals/` and served cleanly in `.webp` format without upscaling (`campus-aerial.webp` `960x480`, `campus-heritage.webp` `1024x511`, `campus-modern.webp` `980x490`, `campus-riverside.webp` `960x480`) plus `640w` responsive breakpoints, subtle `.academic-photo` warm-editorial normalization (`saturate(0.86) contrast(1.03) brightness(0.99)`), explicit dimensions, `loading="eager"` above the fold, `loading="lazy"` below the fold, complete removal of legacy `apps/web/public/media/`, and strict non-endorsement attribution. See [`PHOTOGRAPHY_PROVENANCE.md`](PHOTOGRAPHY_PROVENANCE.md) for asset specs and deployment licensing verification notes.
