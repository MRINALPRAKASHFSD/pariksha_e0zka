# Pariksha by EOZKA — Brand Guidelines (`v1.0`)

## Quick Reference
- **Product Name:** `Pariksha`
- **Parent Identity:** `EOZKA`
- **Attribution Lockup:** `Pariksha by EOZKA`
- **Corporate Tagline:** `Augmenting Sentient.`
- **Default Theme Mode:** Light Mode (`#F6F4EE` Warm Ivory canvas, `#FCFBF8` surface, `#1E5643` Muted Emerald primary interactive accent)
- **Brand Identity Colors:** Deep EOZKA Navy (`#101E44` / `#1D1B4D`) & Champagne Gold (`#B88E32` / `#D8B460`)
- **UI Typography:** Plus Jakarta Sans (Display), Inter (UI), JetBrains Mono (Timers & Telemetry)

---

## 1. Brand Marks & Asset Architecture

All approved production brand files reside in `apps/web/public/brand/` and are rendered in React exclusively via [`ParikshaLogo`](../../apps/web/src/components/ParikshaLogo.tsx).

### 1.1 Supplied & Production-Prepared Assets
1. **Standalone Academic Monogram** (`pariksha-monogram.svg`, `-light.svg`, `-dark.svg`, `-monochrome.svg`, `pariksha-monogram.png`):
   - Features the mortarboard graduation cap, hanging champagne gold tassel, intertwined `eo` infinity ribbon, and open academic book.
   - Traced cleanly into multi-layer semantic SVG `<path>` vectors (`fill-rule="evenodd"`, transparent background, zero glow or drop shadows).
2. **Original EOZKA Corporate Lockup** (`eozka-logo.svg`, `-light.svg`, `-dark.svg`):
   - Features the bold lowercase `eozka` geometric infinity wordmark and italic serif tagline `Augmenting Sentient.`.
3. **Full Pariksha EOZKA Horizontal Lockup** (`pariksha-logo-light.svg`, `-dark.svg`, `-monochrome.svg`, plus compact header variants `pariksha-logo-compact-light.svg`, `-dark.svg`):
   - Pairs the standalone academic monogram on the left, a vertical champagne gold rule, wide-tracked `PARIKSHA` uppercase title, the `eozka` infinity wordmark, and `Augmenting Sentient.` below.
4. **Compact App Icons & Favicons** (`pariksha-monogram-compact.svg`, `favicon.svg`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`):
   - Places the Navy/Gold academic monogram on a crisp Warm Alabaster rounded badge (`#FCFBF8` with subtle `#DDD6C7` hairline border) so tab favicons and collapsed `72px` sidebar icons stay recognizable across both dark and light browser/OS chrome.

### 1.2 Usage Rules & Clear Space
- **Clear Space:** Maintain padding around any logo equal to at least half the height of the monogram cap-to-book height (`>= 8px` in UI headers, `>= 16px` on hero and login surfaces).
- **Minimum Sizes:**
  - Full horizontal lockup (`full` / `horizontal`): minimum `100px` wide (do not render the sub-tagline below `32px` height; switch to `compact` or `icon` instead).
  - Compact monogram (`monogram` / `icon`): legible down to `16x16px` favicon and `28px` UI header mark.
- **Proportions & Effects:** Always preserve native SVG aspect ratio (`w-auto object-contain`). Never skew, stretch, rotate, crop, apply CSS blur/glow shadows, or recolor paths to unapproved neon hues.
- **Exam Focus Discipline:** During active or paused examinations (`StudentExamTakingPage`), display only the static `monogram` mark—never animate, attach navigation links, or trigger external requests.

---

## 2. Color Palette & Accessibility Balance

| Role | Light Mode | Dark Mode | Usage Boundary |
| :--- | :--- | :--- | :--- |
| **Brand Deep Navy (`--brand-navy`)** | `#101E44` | `#F4F1EA` (Reversed Ivory) | Brand lockups, PDF vector headings, institutional seals |
| **Brand Champagne Gold (`--brand-gold`)** | `#B88E32` | `#D8B460` | Monogram infinity loop, tassel, book accents, divider rules (never small gold text on light canvas) |
| **Canvas (`--background`)** | `#F6F4EE` (Warm Ivory) | `#121615` (Obsidian Graphite) | Application background |
| **Elevated Surface (`--card`)** | `#FCFBF8` | `#181D1B` | Cards, navigation rail, sticky exam HUD |
| **Interactive Primary (`--primary`)** | `#1E5643` (Muted Emerald) | `#56A88B` (Restrained Sage Emerald) | Primary CTA buttons, active links, keyboard focus rings |
| **Restrained Champagne Text (`--champagne-foreground`)** | `#5C451D` | `#DEC596` | Warning & review badge text (`>= 4.5:1` WCAG AA) |

---

## 3. Light-First Theme Policy & Persistence

1. **First-Time Default:** Every new visitor starts in **Light Mode** (`themeMode: "light"`), even when `prefers-color-scheme: dark` is active at the OS level.
2. **Pre-Paint Synchronous Loader:** `apps/web/public/theme-init.js` executes synchronously in `<head>` prior to Vite CSS/React hydration without requiring `unsafe-inline` script permissions.
3. **Explicit User Overrides:** Selecting `Dark` or `System` persists `{ themeMode, density, reducedMotion, sidebarCollapsed, dismissedGuides }` strictly under `pariksha.ui.preferences` only when changed outside active exams.
4. **Safe Fallback:** Missing or malformed `pariksha.ui.preferences` payloads fall back safely to Light Mode without throwing errors or mutating `localStorage` during passive renders.

---

## 4. Official Printed Documents & PDF Marksheets

Server-generated PDFs in [`apps/api/src/lib/pdfGenerator.ts`](../../apps/api/src/lib/pdfGenerator.ts) draw the **Pariksha by EOZKA** vector monogram natively via `brandVector.ts` (`EOZKA_MONOGRAM_NAVY_PATH` + `EOZKA_MONOGRAM_GOLD_PATH`) paired with embedded SIL OFL-1.1 Noto Sans & Noto Sans Devanagari fonts. Generated marksheets and institutional exam reports support full English, European diacritics, and Devanagari Unicode scripts without external asset dependencies or alterations to historical receipts and grades.
