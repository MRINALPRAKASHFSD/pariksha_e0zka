# Pariksha by EOZKA — Photographic Asset Provenance & Licensing Ledger (`v1.0`)

## 1. Usage Rights & Publication Notice

> [!WARNING]
> **Commercial Licensing Verification Required Before External Production Deployment**
> The four campus photographs documented below were supplied directly by the project stakeholder during Phase 9.3. Automated metadata inspection shows no attached license grant, photographer attribution, or institutional media release inside these static JPEG files.
>
> **Action Required Prior to Public Deployment:** Legal / brand owners must confirm commercial web-publication rights (stock license, institution-granted permission, or Creative Commons attribution fulfillment) or substitute verified licensed campus photography before hosting on a public marketing origin.

### Strict Non-Endorsement Policy
- Every campus photograph on `/` and `/login` serves solely as **illustrative academic architecture**.
- **Never** add captions, alt text, university names, crests, testimonials, or partnership badges claiming or implying that any pictured campus is a Pariksha customer, pilot site, partner, or endorser.
- Decorative photography is strictly restricted to public `/` and `/login` routes. Admin, Teacher, and Student portals remain task-focused, and active/paused examination views (`StudentExamTakingPage`) contain zero decorative photography.

---

## 2. Supplied Original Inventory & Production Derivatives

Original photographs are preserved unaltered in `docs/design-system/photography-originals/` (never upscaled or overwritten). Optimized `.webp` derivatives live in `apps/web/public/photography/` alongside `640w` responsive variants.

| Surface Role | Production Asset | Natural Size & Ratio | Original JPEG Size | Optimized WebP (`full` / `640w`) | Placement |
|---|---|---|---|---|---|
| Image 1 — Panoramic aerial campus quad & clocktower | [`campus-aerial.webp`](../../apps/web/public/photography/campus-aerial.webp) | `960 × 480` (`2.00:1`) | `191 KB` | Converted cleanly at `q=84` | Public Landing `/` Hero (`loading="eager"`, priority) |
| Image 2 — Ornate red-brick collegiate quadrangle & tower | [`campus-heritage.webp`](../../apps/web/public/photography/campus-heritage.webp) | `1024 × 511` (`2.00:1`) | `306 KB` | Converted cleanly at `q=84` | Split-Screen Login `/login` (`loading="eager"`) |
| Image 3 — Modern terraced coastal mountain campus | [`campus-modern.webp`](../../apps/web/public/photography/campus-modern.webp) | `980 × 490` (`2.00:1`) | `191 KB` | Converted cleanly at `q=84` | Landing `/` Platform Capabilities section (`loading="lazy"`) |
| Image 4 — Red-brick arched riverside bridge & campus skyline | [`campus-riverside.webp`](../../apps/web/public/photography/campus-riverside.webp) | `960 × 480` (`2.00:1`) | `204 KB` | Converted cleanly at `q=84` | Landing `/` Closing Institutional CTA section (`loading="lazy"`) |

---

## 3. Consistent Treatment & Resolution Rules

- **Zero Upscaling:** Because source masters span `960px` to `1024px` wide at `2:1` aspect ratio, display containers maintain matched landscape aspect ratios (`aspect-[2/1]` or horizontal gallery proportions) so images render near `<= 1.0x` native scale without blur or heavy cropping of towers, horizons, or bridge arches.
- **Tonal Cohesion:** All four photographs share subtle CSS calibration (`saturate(0.86) contrast(1.03) brightness(0.99)`) paired with mineral hairline borders (`hsl(var(--border))`) to sit harmoniously on Warm Ivory (`#F6F4EE`), Deep EOZKA Navy (`#101E44`), and Obsidian Graphite (`#121615`).
- **Former AI Assets Removed:** Previously generated synthetic architectural room files in `apps/web/public/media/` were deleted cleanly prior to Phase 9.3 completion.
