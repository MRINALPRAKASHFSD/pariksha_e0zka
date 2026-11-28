<div align="center">
  <img src="apps/web/public/favicon.svg" alt="Pariksha Logo" width="64" height="64" />
  <h1>Pariksha</h1>
  <p><strong>Institutional online examination, coursework, grading, and browser proctoring platform</strong></p>
  <p>
    <a href="https://github.com/MRINALPRAKASHFSD/pariksha_e0zka/actions/workflows/ci.yml"><img src="https://github.com/MRINALPRAKASHFSD/pariksha_e0zka/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
    <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22+" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
    <img src="https://img.shields.io/badge/Vitest-208%20passing-6E9F18?logo=vitest&logoColor=white" alt="Vitest 208 passing" />
    <img src="https://img.shields.io/badge/Playwright-Chromium%20%26%20WebKit-2EAD33?logo=playwright&logoColor=white" alt="Playwright E2E" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-slate.svg" alt="MIT License" /></a>
  </p>
</div>

---

Pariksha is a full-stack academic assessment and browser proctoring system built with TypeScript, React, Express, Prisma, Socket.IO, and PostgreSQL. It provides dedicated portals for administrators, instructors, and students, combining server-authoritative exam timers, PostgreSQL immutability triggers, two-strike proctoring workflows, automated and rubric-based grading, Unicode PDF marksheets, and containerized ClamAV upload screening.

## Table of contents

- [System architecture](#system-architecture)
- [Capabilities by portal](#capabilities-by-portal)
- [Technical highlights](#technical-highlights)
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
| **Administrator** | `/admin` | Provision users and temporary passwords, manage courses and CSV enrollments, approve/schedule/version exams, configure proctoring and retake policies, grant student bonus attempts, monitor live proctored attempts, inspect audit logs, view institutional analytics, and check `/admin/system-health` |
| **Teacher** | `/teacher` | View assigned courses and rosters, publish timed assignments with validated attachments, author exams across 5 question types, import/export CSV and JSON question banks, evaluate subjective responses with revision history, publish official results, and export CSV/PDF reports |
| **Student** | `/student` | Track upcoming/submitted/graded assignments, upload verified coursework files, complete hardware/fullscreen preflight checks, take proctored exams with live server autosave, review immutable submission receipts, inspect published scorecards, and download official PDF marksheets |

## Technical highlights

### Session authentication and request protection

Users authenticate with opaque 256-bit tokens stored in `HttpOnly`, `SameSite=Lax` cookies (`Secure` enforced in production) backed by hashed `Session` rows in PostgreSQL. Every state-changing request verifies a session-bound HMAC CSRF token. Account deactivation or password resets immediately revoke active sessions and disconnect open Socket.IO clients.

### Frozen snapshots and database-enforced immutability

Starting an exam attempt snapshots both the question list and the answer key directly onto the `ExamAttempt` record. Draft answers save with optimistic sequence numbers, a background worker finalizes expired attempts using `SELECT ... FOR UPDATE SKIP LOCKED`, and PL/pgSQL triggers (`trg_exam_answer_immutability`, `trg_exam_attempt_terminal_protection`, `trg_exam_submission_immutability`) reject any `UPDATE` or `DELETE` on finalized answers, terminal attempts, or `ExamSubmission` receipts.

### Browser proctoring and retake governance

Before entering a monitored exam, candidates complete a preflight check (camera track, screen-share surface validation such as `MONITOR`, fullscreen state, connectivity ping, and privacy notice) to mint a single-use `PreflightHandshake` token bound to their session and policy version.

During the attempt, raw webcam and screen streams stay in browser memory and are never uploaded. Client telemetry events (`FULLSCREEN_EXIT`, `TAB_SWITCH`, `WINDOW_BLUR`, `CAMERA_INTERRUPTED`, `SCREEN_SHARE_INTERRUPTED`) are evaluated inside row-locked PostgreSQL transactions with a configurable deduplication window. Losing media pauses the attempt without extending `expiresAt`, and hitting the strike limit triggers `AUTO_SUBMITTED` with an immutable receipt (`PRK-YYYYMMDD-XXXXXXXX`). Exam state never touches `localStorage`, `sessionStorage`, or `IndexedDB`.

### Grading, scorecards, and Unicode PDF marksheets

Objective items (`MULTIPLE_CHOICE`, `MULTIPLE_SELECT` with optional proportional partial credit, and `TRUE_FALSE`) auto-grade with optional negative marking strictly against the attempt's frozen `answerKeySnapshotJson`. Edits to live exam questions cannot alter historical scores, and missing or malformed snapshots block publication (`409 UNRELIABLE_HISTORICAL_SNAPSHOT`).

Instructors grade `SUBJECTIVE_SHORT` and `SUBJECTIVE_LONG` answers in a dedicated workspace that records an append-only `GradeRevision` trail. Official results support `HIGHEST_SCORE`, `LATEST_ATTEMPT`, `FIRST_ATTEMPT`, and `AVERAGE_SCORE` selection across retakes without mutating prior submissions. Students see results and downloadable PDFKit marksheets (supporting Latin and Devanagari scripts via embedded OFL-1.1 Noto Sans fonts) only after publication. Provisional publication of incomplete subjective grades is restricted to `ADMIN` accounts with a mandatory audited reason.

### Upload screening and container hardening

Coursework uploads validate extensions, MIME types, file size, magic bytes, and OOXML archive entries (blocking macro-enabled Office files), then stream to ClamAV (`MALWARE_SCAN_COMMAND`) before touching persistent disk under UUID keys. If mandatory scanning times out or fails, uploads fail closed with HTTP `503`.

The production API image (`Dockerfile.api`) installs only `@pariksha/shared` and `@pariksha/api` runtime dependencies (`--omit=dev --omit=optional`), shipping 108 runtime packages as non-root `USER node` with zero `prisma` CLI advisories. `Dockerfile.clamav` builds natively on both `linux/arm64` (Apple Silicon) and `linux/amd64`.

## Monorepo layout

```text
pariksha/
├── apps/
│   ├── api/                    # Express, Prisma, Socket.IO, workers, and CLI entrypoints
│   │   ├── prisma/             # Schema and 9 sequential SQL migrations (incl. triggers)
│   │   ├── scripts/            # Dev account, demo seed, load benchmark, and smoke scripts
│   │   ├── src/                # Routes, services, middleware, PDF generator, and prod CLIs
│   │   └── tests/              # 21 Vitest unit and PostgreSQL integration suites
│   └── web/                    # React 18, Vite 7, Tailwind CSS, and Recharts portals
│       ├── e2e/                # Playwright Chromium and WebKit end-to-end suites
│       ├── public/             # Vector favicon and static assets
│       ├── src/                # Pages, design-system primitives, media & lockdown hooks
│       └── tests/              # Vitest + React Testing Library component suites
├── packages/
│   └── shared/                 # Shared Zod schemas, enums, and TypeScript DTO contracts
├── docker/
│   ├── clamav/                 # ClamAV daemon config, entrypoint, and TCP stream wrapper
│   └── nginx/                  # Unprivileged Nginx configs (prod HTTP & staging TLS)
├── docs/                       # Architecture, security, deployment, backup, and QA guides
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

Interactive CLI commands read passwords in hidden terminal mode so credentials never appear on screen or in shell history:

```bash
# Create or update a local administrator account
npm run dev:bootstrap-admin -- --email admin@pariksha.local --name "Local Administrator"

# Optional: seed idempotent demo courses, enrollments, assignments, and exams
npm run db:seed:demo

# List local accounts and roles (never outputs password hashes)
npm run dev:users
```

> [!NOTE]
> All `dev:*` and `db:seed:demo` commands explicitly refuse to run when `NODE_ENV=production`.

### 3. Start the development servers

```bash
# Starts Express API on http://localhost:4000 and Vite on http://localhost:5173
npm run dev
```

## Isolated HTTPS Docker staging

You can boot the complete containerized stack locally on `https://localhost:8443` with dedicated `pariksha_staging` volumes, live ClamAV virus scanning, HSTS, and `COOKIE_SECURE=true` intact (without touching your local `pariksha` database):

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

Tear down the staging containers and staging-only volumes when done:

```bash
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml down -v
```

## Workspace command reference

| Command | Description |
|---|---|
| `npm run dev` | Run Express API (`:4000`) and Vite frontend (`:5173`) concurrently |
| `npm run build` | Build `@pariksha/shared`, `@pariksha/api`, and `@pariksha/web` production bundles |
| `npm run typecheck` | Run strict TypeScript project checks across all three workspaces |
| `npm run lint` | Run ESLint across the entire monorepo |
| `npm run test` | Run all Vitest unit and `pariksha_test` PostgreSQL integration suites |
| `npm run test:e2e -w @pariksha/web` | Run Playwright Chromium and WebKit E2E suites (`:4001` / `:5174`) |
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

All destructive test helpers (`resetTestDatabase`) validate the target database name before truncating tables and abort immediately if pointed at anything other than `pariksha_test`.

| Verification layer | Coverage | Observed baseline |
|---|---|---|
| Shared schema unit tests (`@pariksha/shared`) | Policy validation, dedup groups, threshold bounds | `1` file, `3/3` passing |
| Backend integration suites (`@pariksha/api`) | Auth, CSRF, RBAC, triggers, proctoring, retakes, grading, Unicode PDF, AV fail-closed, backfill, container guards | `21` files, `182/182` passing |
| Frontend component suites (`@pariksha/web`) | Routing, storage hygiene, lockdown hooks, Safari recovery, retake badges, empty-analytics `N/A` states | `5` files, `23/23` passing |
| Cross-browser E2E (`Playwright`) | Full multi-role lifecycles across Chromium and WebKit, light/dark themes, responsive viewports (`390px` to `1920px`) | `10/10` passing |
| Frontend initial JS bundle (`Vite`) | Route-level lazy loading (`React.lazy` + `Suspense`) | `389.91 kB` (`120.58 kB` gzip) |

## Security model and known limits

- **Browser proctoring boundaries:** Standard web APIs cannot enumerate installed browser extensions, block OS screen recorders or hardware capture cards, or detect secondary devices. Extension heuristics default to `AUDIT_ONLY` so accessibility tools and password managers do not trigger automatic strikes. High-stakes exams should pair Pariksha with supervised labs or managed kiosk environments. Full details are in [docs/SECURITY_LIMITATIONS.md](docs/SECURITY_LIMITATIONS.md).
- **Dependency isolation:** `npm audit` reports 4 high-severity advisories inside the dev-only `prisma` CLI package tree (`@prisma/config`, `deepmerge-ts`, `effect`). `Dockerfile.api` and CI runtime checks exclude those packages via `npm ci --omit=dev --omit=optional` (`0` runtime vulnerabilities). The isolated one-shot `migrator` container retains `prisma` CLI solely to run `prisma migrate deploy` against local schema files with no open network ports.
- **Single-replica realtime state:** Socket.IO room state and `express-rate-limit` counters currently run in process memory. Keep API deployments at `replicas: 1` until a Redis Socket.IO adapter and Redis rate-limit store are configured.

## Documentation index

| Document | Scope |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Database schema, PL/pgSQL triggers, API surface, and concurrency design |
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
