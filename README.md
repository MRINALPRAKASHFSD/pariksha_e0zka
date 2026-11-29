<div align="center">
  <img src="apps/web/public/brand/pariksha-monogram.svg" alt="Pariksha by EOZKA" width="72" height="72" />
  <h1>Pariksha by eOzka </h1>
  <p><strong>Institutional online examination, coursework, grading, and browser proctoring platform</strong></p>
  <p><em>Augmenting Sentient.</em></p>
  <p>
    <a href="https://github.com/MRINALPRAKASHFSD/pariksha_e0zka/actions/workflows/ci.yml"><img src="https://github.com/MRINALPRAKASHFSD/pariksha_e0zka/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
    <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22+" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
    <img src="https://img.shields.io/badge/Vitest-217%20passing-6E9F18?logo=vitest&logoColor=white" alt="Vitest 217 passing" />
    <img src="https://img.shields.io/badge/Playwright-14%20passing%20%28WCAG%202.2%20AA%29-2EAD33?logo=playwright&logoColor=white" alt="Playwright 14 E2E" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-slate.svg" alt="MIT License" /></a>
  </p>
</div>

---

Pariksha is a full-stack academic assessment and browser proctoring platform built with TypeScript, React 18, Express, Prisma, Socket.IO, and PostgreSQL 16. Institutions run three role-isolated portals for administrators, faculty, and students backed by server-authoritative timers, PostgreSQL immutability triggers, two-strike proctoring workflows, objective and rubric grading, Unicode PDF marksheets, and containerized ClamAV upload scanning.

## Table of contents

- [System architecture](#system-architecture)
- [Capabilities by portal](#capabilities-by-portal)
- [Technical highlights](#technical-highlights)
- [Design system and brand](#design-system-and-brand)
- [Monorepo layout](#monorepo-layout)
- [Local development setup](#local-development-setup)
- [Isolated HTTPS Docker staging](#isolated-https-docker-staging)
- [Workspace command reference](#workspace-command-reference)
- [Testing and verification](#testing-and-verification)
- [Security model and known limits](#security-model-and-known-limits)
- [Documentation index](#documentation-index)
- [License](#license)

## System architecture

```mermaid
flowchart LR
  Browser["Browser Portals (Admin / Teacher / Student)"]
  Proxy["Nginx Unprivileged Reverse Proxy (TLS / HTTP)"]
  Api["Express API + Socket.IO + Background Workers"]
  Db[("PostgreSQL 16 + PL/pgSQL Immutability Triggers")]
  Clam["ClamAV Daemon (TCP :3310)"]
  Uploads[("Private Upload Storage")]
  Migrator["One-Shot Prisma Migrator"]

  Browser -->|"HTTPS + WSS (HttpOnly Cookies + CSRF)"| Proxy
  Proxy -->|"/api/* & /socket.io/*"| Api
  Api -->|"Row-Locked Transactions"| Db
  Api -->|"clamdscan --stream"| Clam
  Api -->|"UUID Storage Keys"| Uploads
  Migrator -->|"prisma migrate deploy"| Db
```

## Capabilities by portal

| Role | Route prefix | Primary workflows |
|---|---|---|
| **Administrator** | `/admin` | Run the institutional command center, provision accounts and temporary passwords, manage courses and CSV rosters, review the exam approval queue, set proctoring and retake policies, authorize single-use retakes, monitor live attempts, inspect audit logs and `/admin/calendar`, and check `/admin/system-health` |
| **Teacher** | `/teacher` | Work from a priority evaluation queue, manage assigned courses, publish timed assignments, author exams in a three-pane studio with live candidate preview across 5 question types, import/export CSV and JSON banks, grade subjective responses with revision history, track `/teacher/calendar`, and release results |
| **Student** | `/student` | Launch active or upcoming exams from a priority spotlight card, check deadlines on `/student/calendar`, upload scanned coursework files, pass camera/screen/fullscreen preflight checks, sit distraction-free proctored exams with server autosave, view immutable receipts, and download PDF marksheets |

## Technical highlights

### Session authentication and request protection

Users sign in with opaque 256-bit tokens stored in `HttpOnly`, `SameSite=Lax` cookies (`Secure` enforced in production) backed by hashed `Session` rows in PostgreSQL. Every state-changing endpoint verifies a session-bound HMAC CSRF token, including a pre-authentication CSRF cookie handshake on `/api/v1/auth/csrf` before login. Deactivating a user or rotating a password immediately revokes active sessions and drops open Socket.IO connections.

### Frozen snapshots and database-enforced immutability

Starting an attempt snapshots the question list and answer key directly onto the `ExamAttempt` row. Draft answers save with monotonic client sequence numbers, a background worker finalizes expired attempts via `SELECT ... FOR UPDATE SKIP LOCKED`, and PL/pgSQL triggers (`trg_exam_answer_immutability`, `trg_exam_attempt_terminal_protection`, `trg_exam_submission_immutability`) reject any `UPDATE` or `DELETE` on finalized answers, terminal attempts, or `ExamSubmission` receipts.

### Browser proctoring and retake governance

Before launching a monitored exam, candidates complete a preflight check covering camera continuity, screen-share surface rules (such as `MONITOR`), fullscreen verification, connectivity, and a plain-language privacy notice. Passing preflight mints a single-use `PreflightHandshake` token bound to the candidate's session and policy version.

Raw webcam and screen video tracks stay in browser memory and are never uploaded. Client integrity events (`FULLSCREEN_EXIT`, `TAB_SWITCH`, `WINDOW_BLUR`, `CAMERA_INTERRUPTED`, `SCREEN_SHARE_INTERRUPTED`) are recorded inside row-locked PostgreSQL transactions with configurable deduplication windows. Losing a required stream pauses the attempt without extending `expiresAt`, and reaching the strike limit triggers `AUTO_SUBMITTED` with an immutable receipt (`PRK-YYYYMMDD-XXXXXXXX`). Sensitive session, exam, and violation data never touches `localStorage`, `sessionStorage`, or `IndexedDB`.

### Grading, scorecards, and Unicode PDF marksheets

Objective items (`MULTIPLE_CHOICE`, `MULTIPLE_SELECT` with optional proportional partial credit, and `TRUE_FALSE`) grade automatically with optional negative marking against the attempt's frozen `answerKeySnapshotJson`. Edits to live exam questions cannot change historical scores, and missing or malformed snapshots block publication with HTTP `409 UNRELIABLE_HISTORICAL_SNAPSHOT`.

Instructors score `SUBJECTIVE_SHORT` and `SUBJECTIVE_LONG` responses in a grading workspace that records an append-only `GradeRevision` audit trail. Official results support `HIGHEST_SCORE`, `LATEST_ATTEMPT`, `FIRST_ATTEMPT`, and `AVERAGE_SCORE` policies across retakes without mutating prior submissions. Students see scorecards and downloadable PDFKit marksheets (rendering Latin and Devanagari scripts with embedded OFL-1.1 Noto Sans fonts) only after publication. Provisional publication of incomplete subjective grades requires an `ADMIN` account and an audited reason.

### Design system, workspace tools, and accessibility

The frontend uses a three-layer CSS token system documented in [docs/design-system/MASTER.md](docs/design-system/MASTER.md) with two independently tuned themes: Warm Ivory and Graphite for light mode, and Obsidian Graphite and Sage for dark mode. Light mode is the default for new users. Dark and System appearance modes are available through the user preferences panel. Four SIL Open Font License 1.1 typefaces (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`, and `Noto Sans Devanagari`) are bundled locally as subsetted `.woff2` files, so candidate browsers make zero external font requests.

Outside active exams, users get an RBAC-scoped `Cmd+K` / `Ctrl+K` command palette, a consolidated academic calendar (monthly, weekly, and agenda views), a session-memory notification center, sortable data tables with column visibility and compact/comfortable density controls, dismissible workflow guides, and a collapsible sidebar. Non-sensitive visual settings (`themeMode`, `density`, `reducedMotion`, `sidebarCollapsed`, `dismissedGuides`) persist to `pariksha.ui.preferences` only when a user explicitly changes a control outside an exam. Entering `/student/exams/:examId/attempt/:attemptId` unmounts global navigation, command search, notifications, and onboarding guides, leaving a calm reading and telemetry view. Color contrast, keyboard focus, heading order, label-in-name semantics, and `375px` mobile reflow are verified in CI with `axe-core` and `@axe-core/playwright`.

## Design system and brand

Pariksha carries the official EOZKA brand identity. The monogram combines the EOZKA infinity motif, a graduation cap, and an open book. Brand assets live in `apps/web/public/brand/` and cover light and dark variants, the full horizontal lockup, the standalone monogram, an SVG favicon, a PNG favicon, and an Apple touch icon.

The design system uses a semantic token contract defined in [docs/design-system/MASTER.md](docs/design-system/MASTER.md) and [docs/design-system/BRAND_GUIDELINES.md](docs/design-system/BRAND_GUIDELINES.md):

| Token group | Light (Warm Ivory) | Dark (Obsidian Graphite) |
|---|---|---|
| Background default | `#F6F4EE` Warm Ivory | `#1A1C1E` Obsidian |
| Background surface | `#FFFFFF` | `#242628` Graphite |
| Accent primary | `#2D6A4F` Forest Emerald | `#74C69D` Sage |
| Accent secondary | `#B8974A` Champagne Gold | `#D4AF6A` Gold |
| Text primary | `#1A1A2E` Near Black | `#E8E6E0` Warm White |
| Text muted | `#6B7280` | `#9CA3AF` |

Typography scale: `Plus Jakarta Sans` for display headings, `Inter` for interface copy, `JetBrains Mono` for timers and numerical references. All fonts load from self-hosted `.woff2` files at `apps/web/public/fonts/`.

### Upload screening and container hardening

Coursework uploads check extensions, MIME types, byte size, magic headers, and OOXML archive entries (blocking macro-enabled Office files), then stream to ClamAV (`MALWARE_SCAN_COMMAND`) before writing to disk under UUID keys. If mandatory scanning fails or times out, the API fails closed with HTTP `503`.

`Dockerfile.api` installs only `@pariksha/shared` and `@pariksha/api` runtime packages (`--omit=dev --omit=optional`), running as non-root `USER node` with zero `prisma` CLI advisories. `Dockerfile.clamav` builds natively on both `linux/arm64` (Apple Silicon) and `linux/amd64`.

## Monorepo layout

```text
pariksha/
├── apps/
│   ├── api/                    # Express, Prisma, Socket.IO, workers, and CLI entrypoints
│   │   ├── prisma/             # Schema and 9 sequential SQL migrations (incl. triggers)
│   │   ├── scripts/            # Dev account, demo seed, load benchmark, and smoke scripts
│   │   ├── src/                # Routes, services, middleware, PDF generator, and prod CLIs
│   │   └── tests/              # 22 Vitest unit and PostgreSQL integration suites
│   └── web/                    # React 18, Vite 7, Tailwind CSS, and Recharts portals
│       ├── e2e/                # Playwright Chromium & WebKit E2E + WCAG 2.2 AA suites
│       ├── public/             # Brand assets, favicon, fonts, and static resources
│       ├── src/                # Role portals, command palette, calendar, studio, & hooks
│       └── tests/              # Vitest + React Testing Library + axe-core component suites
├── packages/
│   └── shared/                 # Shared Zod schemas, enums, and TypeScript DTO contracts
├── docker/
│   ├── clamav/                 # ClamAV daemon config, entrypoint, and TCP stream wrapper
│   └── nginx/                  # Unprivileged Nginx configs (prod HTTP & staging TLS)
├── docs/                       # Architecture, design system, security, deployment, and QA docs
├── Dockerfile.api              # Multi-stage production API image (non-root node:22-alpine)
├── Dockerfile.clamav           # Multi-arch Alpine ClamAV daemon image (arm64 + amd64)
├── Dockerfile.migrator         # Isolated one-shot Prisma migration image
├── Dockerfile.web              # Multi-stage Vite build + unprivileged Nginx image
├── docker-compose.prod.yml     # Production-like single-replica Compose stack
└── docker-compose.staging.yml  # Isolated loopback HTTPS staging stack (:8443)
```

## Local development setup

### Prerequisites

- **Node.js** `>= 22.0.0` (tested on `v24.13.1`)
- **npm** `>= 10.0.0` (tested on `11.8.0`)
- **PostgreSQL 16** listening on `localhost:5432` with two databases: `pariksha` (development) and `pariksha_test` (automated tests)
- **Docker Engine & Compose v2** (optional, required only for containerized HTTPS staging)

> [!IMPORTANT]
> If you clone this repository inside iCloud Drive, Dropbox, or OneDrive, store real `.env` files outside the synced folder (for example in `~/.config/pariksha/.env` and `~/.config/pariksha/.env.test` with `chmod 600`). The API checks `PARIKSHA_ENV_FILE`, then `~/.config/pariksha/.env`, and falls back to workspace `.env` without overwriting existing shell variables.

### 1. Install dependencies and run migrations

```bash
npm install
npm run db:generate

# Apply all 9 migrations to the development database (pariksha)
npm run db:migrate:deploy

# Apply all 9 migrations to the isolated test database (pariksha_test)
NODE_ENV=test npm run db:migrate:deploy

# Confirm migration status
npm run db:status
```

### 2. Provision local accounts and optional demo data

Interactive CLI commands read passwords in hidden terminal mode so credentials do not appear on screen or in shell history:

```bash
# Create or update a local administrator account
npm run dev:bootstrap-admin -- --email admin@pariksha.local --name "Local Administrator"

# Optional: seed idempotent demo courses, enrollments, assignments, and exams
npm run db:seed:demo

# List local accounts and roles (never outputs password hashes)
npm run dev:users
```

> [!NOTE]
> All `dev:*` and `db:seed:demo` commands refuse to run when `NODE_ENV=production`.

### 3. Start the development servers

```bash
# Starts Express API on http://localhost:4000 and Vite on http://localhost:5173
npm run dev
```

## Isolated HTTPS Docker staging

You can boot the containerized stack locally on `https://localhost:8443` with dedicated `pariksha_staging` volumes, live ClamAV virus scanning, HSTS, self-hosted `.woff2` fonts, and `COOKIE_SECURE=true` intact without touching your local `pariksha` development database:

```bash
# 1. Create ~/.config/pariksha/.env.staging (chmod 600) from .env.staging.example
#    with fresh random secrets from `openssl rand -hex 48`

# 2. Generate a loopback self-signed TLS certificate for localhost / 127.0.0.1
mkdir -p "$HOME/.config/pariksha/staging-tls"
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 7 \
  -keyout "$HOME/.config/pariksha/staging-tls/localhost.key" \
  -out "$HOME/.config/pariksha/staging-tls/localhost.crt" \
  -subj "/CN=localhost/O=Pariksha Local Staging" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

# 3. Build all four images, run migrations, initialize ClamAV, and start services
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml up -d --build --wait

# 4. Provision the initial staging administrator via compiled CLI
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml exec api \
  node apps/api/dist/cli/bootstrapProdAdmin.js --email staging-admin@pariksha.local --name "Staging Admin"
```

Stop the staging containers while keeping staging volumes intact, or pass `down -v` when you want to discard staging-only data:

```bash
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml stop
```

## Workspace command reference

| Command | Description |
|---|---|
| `npm run dev` | Run Express API (`:4000`) and Vite frontend (`:5173`) concurrently |
| `npm run build` | Build `@pariksha/shared`, `@pariksha/api`, and `@pariksha/web` production bundles |
| `npm run typecheck` | Run strict TypeScript project checks across all three workspaces |
| `npm run lint` | Run ESLint across the monorepo (`0` errors, `0` warnings) |
| `npm run test` | Run all `217` Vitest unit, `axe-core`, and `pariksha_test` PostgreSQL integration tests |
| `npm run test:e2e -w @pariksha/web` | Run all `14` Playwright Chromium and WebKit E2E and WCAG 2.2 AA suites (`:4001` / `:5174`) |
| `npm run db:migrate:deploy` | Apply pending Prisma migrations without interactive prompts |
| `npm run db:status` | Verify Prisma migration status against the configured database |
| `npm run db:backfill:grading` | Idempotently backfill missing objective grades on legacy finalized attempts (`-- --dry-run` supported) |
| `npm run prod:bootstrap-admin` | Provision the initial production administrator using the compiled Node CLI |
| `NODE_ENV=test npm run test:prod-smoke -w @pariksha/api` | Run compiled `NODE_ENV=production` smoke and restart-persistence checks |

## Testing and verification

```bash
npm run typecheck && npm run lint && npm run build
npm run test
npm run test:e2e -w @pariksha/web
```

Destructive test helpers (`resetTestDatabase`) check the target database name before truncating tables and abort immediately if pointed at anything other than `pariksha_test`.

| Verification layer | Coverage | Observed baseline |
|---|---|---|
| Shared schema unit tests (`@pariksha/shared`) | Policy validation, dedup groups, threshold bounds | `1` file, `3/3` passing |
| Backend integration suites (`@pariksha/api`) | Auth, CSRF, RBAC, triggers, proctoring, retakes, grading, Unicode PDF, AV fail-closed, backfill, container guards, brand PDF letterhead | `22` files, `183/183` passing |
| Frontend component & a11y suites (`@pariksha/web`) | Routing, storage hygiene, lockdown hooks, Safari recovery, retake badges, command palette, calendar, `axe-core` checks, brand identity and light-first | `7` files, `31/31` passing |
| Cross-browser E2E & WCAG 2.2 AA (`Playwright`) | Multi-role workflows across Chromium and WebKit, `@axe-core/playwright` Light/Dark contrast, `375px` mobile reflow, brand light-first visual | `14/14` passing |
| Production web bundle (`Vite`) | Route-level code splitting (`KeyedSuspense` + `React.lazy`) + subsetted `.woff2` OFL-1.1 fonts | `473.63 kB` vendor (`145.46 kB` gzip), CSS `51.30 kB` (`13.69 kB` gzip), `0` npm vulnerabilities |

## Security model and known limits

Browser APIs have hard boundaries that no web app can bypass on an unmanaged machine. A standard web page cannot list installed browser extensions, block OS-level screen recorders or external HDMI capture cards, or spot a second device off camera. Extension heuristics default to `AUDIT_ONLY` so password managers and assistive tools do not cause false strikes. For high-stakes exams, run Pariksha inside supervised labs or managed kiosk browsers; see [docs/SECURITY_LIMITATIONS.md](docs/SECURITY_LIMITATIONS.md) for the full threat model.

For dependency hygiene, `npm audit` across the full workspace (`602` packages) and runtime-only tree (`npm ci --omit=dev --omit=optional`) currently reports `0` vulnerabilities. `Dockerfile.api` ships only runtime packages as non-root `USER node`, while the one-shot `migrator` image keeps the `prisma` CLI isolated to schema deployment with no open listening ports.

Socket.IO room membership and `express-rate-limit` counters currently live in Node process memory. Keep API deployments at `replicas: 1` until a Redis Socket.IO adapter and Redis rate-limit store are configured.

## Documentation index

| Document | Scope |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Database schema, PL/pgSQL triggers, API surface, and concurrency design |
| [docs/design-system/MASTER.md](docs/design-system/MASTER.md) | Warm Ivory and Obsidian Graphite token specification, WCAG 2.2 AA contrast matrix, and typography scale |
| [docs/design-system/BRAND_GUIDELINES.md](docs/design-system/BRAND_GUIDELINES.md) | Official EOZKA brand identity, logo usage rules, color palette, and typography |
| [DESIGN.md](DESIGN.md) | Design token YAML contract and semantic surface mapping |
| [PRODUCT.md](PRODUCT.md) | Platform product schema, capability inventory, and design philosophy |
| [docs/PHASE9_OPTIONAL_WORKSTREAMS.md](docs/PHASE9_OPTIONAL_WORKSTREAMS.md) | Session-memory notification architecture and optional future Prisma schema for cross-device read receipts |
| [docs/PROCTORING_GUIDE.md](docs/PROCTORING_GUIDE.md) | Proctoring state machine, Socket.IO events, and physical Safari/Chrome verification checklist |
| [docs/SECURITY_LIMITATIONS.md](docs/SECURITY_LIMITATIONS.md) | Browser proctoring threat boundaries and candidate privacy guarantees |
| [docs/OPERATIONS_AND_USER_GUIDES.md](docs/OPERATIONS_AND_USER_GUIDES.md) | Grading formulas, retake governance, portal walkthroughs, and historical backfill procedure |
| [docs/PRODUCTION_DEPLOYMENT.md](docs/PRODUCTION_DEPLOYMENT.md) | Reverse-proxy topology, environment variables, PostgreSQL least-privilege roles, and Docker runbooks |
| [docs/BACKUP_AND_RECOVERY.md](docs/BACKUP_AND_RECOVERY.md) | `pg_dump` / `pg_restore` drills, upload volume backups, migration rollback, and incident response |
| [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) | Corrective security audit findings, runtime container dependency audit, and mitigations |
| [docs/TEST_COVERAGE_MATRIX.md](docs/TEST_COVERAGE_MATRIX.md) | Requirement-to-test traceability across unit, integration, E2E, and container suites |
| [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) | Pre-release automated gates, physical sign-off items, and go/no-go criteria |

## License

Released under the [MIT License](LICENSE).
