# Pariksha Corrective Security Audit Report

## 1. Security Fixes Implemented Across Phases 7 & 8

| Audit Area | Finding Before Hardening | Implemented Resolution | Verification |
|---|---|---|---|
| **Provisional Result Publication** | `allowIncomplete: true` could publish results with pending subjective answers without mandatory justification or role restriction. | Restricted provisional release strictly to `ADMIN` (`403 PROVISIONAL_PUBLICATION_ADMIN_ONLY` for teachers), required `provisionalReason` (>= 8 chars), recorded distinct `AuditAction.RESULTS_PROVISIONALLY_PUBLISHED`, and annotated result remarks (`[PROVISIONAL RELEASE: ...]`). Ordinary publication rejects ungraded subjective items (`409 INCOMPLETE_SUBJECTIVE_GRADING`). | Verified in `phase7` & `phase8` Vitest suites. |
| **Retake Publication Isolation** | Automatic grading after retake submission risked altering already-published official `Result` rows. | `recalculateStudentExamResultInsideTx` defaults `allowUpdatePublished = false`, keeping published scores locked until an authorized instructor/admin explicitly recalculates or re-publishes. | Verified in `phase7` Vitest test #1. |
| **Review Key Suppression** | Disabled `allowReview` needed consistent enforcement at both approval time and scorecard read time. | Added `allowReview` support to `adminApproveExamSchema` and `/admin/exams/:examId/approve`, validated `isCorrect` / `explanation` omission across student endpoints/PDFs when `allowReview = false`, and prevented unpublished result access (`403`). | Verified in `phase7` & `phase8` Vitest suites. |
| **Unicode & Devanagari PDF Rendering** | Legacy Helvetica Type1/WinAnsi generator folded Hindi/Devanagari characters to `?`. | Rebuilt `pdfGenerator.ts` on `pdfkit` (`0.21.0`, MIT) embedding `@expo-google-fonts/noto-sans` & `@expo-google-fonts/noto-sans-devanagari` (`OFL-1.1`), script-run splitting, multi-page footers, and unbroken token wrapping. | Verified Hindi/Devanagari PDF test in `phase8`. |
| **Malware Upload Screening** | Required configurable local AV scanner enforcement without leaking private student submissions online. | Wired `assertUploadedFilesClean` via `execFile` (`MALWARE_SCAN_COMMAND`, `MALWARE_SCAN_ARGS`, `MALWARE_SCAN_TIMEOUT_MS`), rejecting virus exit code `1` (`400 MALWARE_DETECTED`), failing closed on timeout (`503 MALWARE_SCANNER_TIMEOUT`), missing/failing scanner (`503`), and unconfigured required scanner (`503`). Paired with containerized ClamAV (`docker-compose.prod.yml`). | Verified across clean, EICAR fixture, crash, and timeout tests in `phase8` & smoke test. |
| **Runtime Secrets, Cookies & Proxy** | Development defaults must never boot in production. | `env.ts` aborts startup when `NODE_ENV=production` has `dev-only-*` secrets or `COOKIE_SECURE=false`; `TRUST_PROXY`, `Permissions-Policy`, HSTS, and structured JSON log redaction (`redactLogValue`) enforce strict runtime posture. | Verified in `phase7`, `phase8`, `phase5`, and compiled smoke test. |
| **Public Telemetry Removal** | Public landing endpoints must never expose DB/worker diagnostics. | Public `/` renders product overview cleanly; `/api/v1/health/live` & `/ready` expose minimal probes; rich diagnostics moved to `ADMIN`-only `/admin/analytics/system-health`. | Verified in `App.test.tsx`, `phase7`, `phase8`, and Playwright. |

---

## 2. Dependency Security Audit (`npm audit` & Container Runtime Tree)

- **Workspace Full Audit (`npm audit --json`)**: Reports **4 high-severity** advisories, all along one Prisma CLI chain:
  1. **`deepmerge-ts` (`7.1.5`, affected `<8.0.0`)** — `GHSA-ggr8-5vv4-36mx` (`CWE-674`: stack exhaustion merging recursive object graphs). Path: `prisma@6.19.3 -> @prisma/config@6.19.3 -> deepmerge-ts@7.1.5`.
  2. **`effect` (`3.21.0`, affected `<=3.22.0`)** — `GHSA-7589-6fvf-x4pw` (`CWE-1333`: ReDoS in `Schema.TemplateLiteral` compiled regex). Path: `prisma@6.19.3 -> @prisma/config@6.19.3 -> effect@3.21.0`.
  3. **`@prisma/config` (`6.19.3`, affected `>=6.13.0-dev.1`)** — transitive wrapper pulling `deepmerge-ts` and `effect`.
  4. **`prisma` (`6.19.3`, affected `6.13.0-dev.1 - 7.10.0`)** — CLI `devDependency` pulling `@prisma/config`.
- **Critical Finding Uncovered During Phase 8.1 Container Tree Inspection**:
  - Because `@prisma/client@6.19.3` declares `prisma` as an optional `peerDependency`, npm marks all 38 Prisma CLI packages (`prisma`, `@prisma/config`, `deepmerge-ts`, `effect`, `@prisma/engines`) as `devOptional: true` in `package-lock.json`.
  - Empirically running `npm ci --omit=dev --ignore-scripts` STILL installed those packages (242 packages total), AND the earlier `Dockerfile.api` copied `/app/node_modules/@prisma` from the builder stage, which would have shipped `@prisma/config`, `deepmerge-ts`, and `effect` into the production API image.
- **Applied Mitigation (Empirically Verified Inside Built `pariksha-staging-api` Container)**:
  - Hardened [Dockerfile.api](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/Dockerfile.api) to run `npm ci --omit=dev --omit=optional --workspace=@pariksha/shared --workspace=@pariksha/api --include-workspace-root --ignore-scripts` and copy **only** `/app/node_modules/.prisma` from the builder stage.
  - Verified directly inside the built `pariksha-staging-api-1` container (`uid=1000(node)`, `aarch64`): **`108` installed top-level runtime packages**, native `libquery_engine-linux-musl-arm64-openssl-3.0.x.so.node` (`15.0M`), **zero** `prisma`, `@prisma/config`, `@prisma/engines`, `@prisma/fetch-engine`, `deepmerge-ts`, `effect`, `tsx`, `vitest`, `playwright`, `react`, or `recharts` packages (**`0 vulnerabilities`**), and live Prisma Client queries succeed against PostgreSQL.
  - Running `npm audit fix --force` was deliberately avoided because it triggers a breaking Prisma major upgrade/downgrade.
- **Migration Container Exposure ([Dockerfile.migrator](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/Dockerfile.migrator))**:
  - Verified directly inside the built `pariksha-staging-migrator` image (`uid=1000(node)`): intentionally retains `prisma@6.19.3`, `@prisma/config@6.19.3`, `deepmerge-ts@7.1.5`, and `effect@3.21.0` solely to run `prisma migrate deploy` against local trusted `apps/api/prisma/schema.prisma` files during release windows. It listens on zero network ports, handles zero untrusted user input, and exits immediately (`Exited (0)`) after migration completion — **residual risk: Low (CLI-only, non-networked, trusted schema input)**.
  - Upgrade path: When migrating to Prisma 7.11+ / 8.x (with patched `@prisma/config` / `deepmerge-ts@>=8` / `effect@>3.22`), evaluate and test schema/client compatibility in a dedicated upgrade branch.

---

## 3. Residual Browser & Architectural Constraints

1. **In-Memory Real-Time & Rate-Limit State**: Socket.IO rooms and `express-rate-limit` counters reside in process memory; scale horizontally **only after** integrating a Redis adapter/store (enforced at `replicas: 1` in `docker-compose.prod.yml`).
2. **Inherent Web Proctoring Limits ([SECURITY_LIMITATIONS.md](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/docs/SECURITY_LIMITATIONS.md))**: Web browsers cannot inspect installed extensions, detect hardware/OS screen recorders or secondary cameras/phones, or override OS-level `Cmd+Tab`/`Alt+Tab` shortcuts prior to focus loss.
3. **Physical Verification Prerequisites**: Real macOS Chrome/Safari camera & `getDisplayMedia` picker prompts, live ClamAV signature daemon startup, and Docker Engine build verification in a Docker-enabled host/CI runner remain release sign-off prerequisites.
