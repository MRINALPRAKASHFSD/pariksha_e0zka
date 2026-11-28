# Pariksha

Pariksha is an online examination, coursework, and browser proctoring platform built with TypeScript, React, Express, Prisma, Socket.IO, and PostgreSQL. It runs as an npm workspace monorepo with separate Admin, Teacher, and Student portals.

## Repository layout

| Path | Purpose |
|---|---|
| `packages/shared` | Zod validation schemas, shared enums, and API DTO types |
| `apps/api` | Express REST API, Socket.IO realtime server, Prisma schema, background workers, and production CLIs |
| `apps/web` | React, Vite, and Tailwind CSS frontend with Playwright E2E suites |
| `docker/` | Nginx reverse-proxy configs (production HTTP and staging TLS) and ClamAV daemon/client configs |
| `docs/` | Architecture, proctoring checklist, security audit, deployment, backup/recovery, and release runbooks |

## Core capabilities

### Authentication, sessions, and coursework

Users sign in with opaque 256-bit session tokens stored in `HttpOnly`, `SameSite=Lax` cookies backed by hashed `Session` rows in PostgreSQL. Every state-changing request checks a session-bound CSRF token. Administrators manage accounts, force temporary password rotation, create courses, import student rosters via CSV, and search audit logs. Teachers create timed assignments, accept validated file uploads, and publish grades.

### Examination lifecycle and immutability

Teachers build exams using five question types (`MULTIPLE_CHOICE`, `MULTIPLE_SELECT`, `TRUE_FALSE`, `SUBJECTIVE_SHORT`, `SUBJECTIVE_LONG`), reorder items, and import or export CSV and JSON question banks. Administrators approve, reject, schedule, pause, version, or cancel exams.

When a student starts an attempt, the server freezes both the question list and the answer key on the `ExamAttempt` row. Answer autosaves use optimistic sequence checks, a background `FOR UPDATE SKIP LOCKED` worker finalizes expired attempts on server time, and PostgreSQL triggers block updates or deletes on finalized answers, terminal attempts, and `ExamSubmission` receipts.

### Browser proctoring and retake controls

Administrators configure an institutional default proctoring policy and optional per-exam overrides at `/admin/proctoring`. Before launching a monitored exam, students pass a preflight check covering webcam access, screen-share surface rules, fullscreen mode, server connectivity, and privacy acknowledgment. The server mints a single-use `PreflightHandshake` token tied to the active session and policy version.

During the exam, the client watches camera and screen tracks, fullscreen state, tab visibility, window focus, and blocked clipboard shortcuts. Raw video stays inside browser memory and never leaves the student's machine. Integrity events run inside row-locked PostgreSQL transactions (`SELECT ... FOR UPDATE`) with a configurable deduplication window. Losing camera or screen share pauses the attempt without extending the deadline, and hitting the strike limit automatically submits the exam and issues an immutable receipt (`PRK-YYYYMMDD-XXXXXXXX`).

Administrators control retake limits, cooldown periods, post-violation retry rules, and per-student bonus attempt grants. Students can inspect previous attempt receipts at `/student/exams/:examId/history`.

### Grading, scorecards, PDF marksheets, and analytics

Finalized attempts automatically grade objective questions (`MULTIPLE_CHOICE`, `MULTIPLE_SELECT` with optional partial credit, and `TRUE_FALSE`) with optional negative marking strictly against the attempt's frozen `answerKeySnapshotJson`. Changing live exam questions after an attempt finishes does not affect historical scores, and attempts with missing or corrupted answer-key snapshots block result publication (`409 UNRELIABLE_HISTORICAL_SNAPSHOT`).

Teachers grade subjective responses in the grading workspace, where every change writes a `GradeRevision` audit row. Official results support `HIGHEST_SCORE`, `LATEST_ATTEMPT`, `FIRST_ATTEMPT`, and `AVERAGE_SCORE` selection policies without overwriting prior submissions or per-attempt grades. Students only see results, detailed scorecards, and PDFKit marksheets (supporting Latin and Devanagari scripts via embedded Noto Sans fonts) after explicit publication. Provisional publication of incomplete subjective results is restricted to `ADMIN` accounts and requires an audited reason.

Admin (`/admin/analytics`), teacher, and student dashboards display `N/A` and explicit empty states when no results have been published yet, separating finalized, graded, pending subjective, and published counts. Operational health diagnostics sit behind `ADMIN` auth at `/admin/system-health`.

### Upload screening and container packaging

Uploaded files go through extension, MIME, size, magic-byte, and OOXML archive checks (rejecting macro-enabled Office files) and are stored under random UUID keys outside the web root. When `MALWARE_SCAN_COMMAND` and `MALWARE_SCAN_REQUIRED=true` are enabled, uploads stream to a private ClamAV daemon (`clamdscan --stream`) and fail closed (`503`) if the scanner times out or goes down.

The repository includes multi-stage Dockerfiles for the API (`Dockerfile.api`), Nginx frontend (`Dockerfile.web`), one-shot Prisma migrator (`Dockerfile.migrator`), and a native multi-arch Alpine ClamAV service (`Dockerfile.clamav`) that runs on both Apple Silicon (`arm64`) and Linux (`amd64`). `Dockerfile.api` installs only production API and shared runtime packages (`--omit=dev --omit=optional`), leaving `prisma` CLI dev packages out of the runtime container.

## Requirements

- Node.js 22 or newer (tested on v24.13.1)
- npm 10 or newer (tested on 11.8.0)
- PostgreSQL 16 running on port `5432` with two databases: `pariksha` and `pariksha_test`
- Docker Engine and Docker Compose v2 (optional, for the isolated HTTPS staging stack)

## Keeping secrets outside synced folders

If this repository lives inside iCloud Drive or another synced folder, store real `.env` files outside the synced tree. The API loads environment files in this order without overwriting variables already set in the shell:

1. `PARIKSHA_ENV_FILE` (or `PARIKSHA_TEST_ENV_FILE` when `NODE_ENV=test`)
2. `~/.config/pariksha/.env` (or `~/.config/pariksha/.env.test` when `NODE_ENV=test`)
3. Workspace `.env` or `.env.test` as a gitignored fallback

Development uploads default to `~/.local/share/pariksha/uploads`, and automated tests write to `/tmp/pariksha-test-uploads`.

## Local setup

```bash
npm install
npm run db:generate

# Apply migrations to the development database (pariksha)
npm run db:migrate:deploy

# Apply migrations to the isolated test database (pariksha_test)
NODE_ENV=test npm run db:migrate:deploy

# Verify migration status
npm run db:status
```

### Development accounts and demo data

Account scripts prompt for passwords in hidden terminal mode so credentials do not echo to the screen or end up in shell history:

```bash
# List accounts and roles
npm run dev:users

# Create or update a local admin interactively
npm run dev:bootstrap-admin -- --email admin@pariksha.local --name "Local Admin"

# Reset a local account password interactively
npm run dev:reset-password -- --email teacher@pariksha.local

# Optional: load idempotent demo courses, assignments, and exams
npm run db:seed:demo
```

All development seed and account scripts refuse to run when `NODE_ENV=production`.

### Starting the dev servers

```bash
# Runs the Express API on http://localhost:4000 and Vite on http://localhost:5173
npm run dev
```

## Isolated HTTPS Docker staging

To run the full containerized stack locally (PostgreSQL 16, one-shot migrator, ClamAV daemon, Express API, and TLS Nginx on `https://localhost:8443`) without touching your local development database or relaxing `COOKIE_SECURE=true`:

1. Copy `.env.staging.example` to `~/.config/pariksha/.env.staging` (`chmod 600`) and fill in fresh random values from `openssl rand -hex 48`.
2. Generate a self-signed loopback TLS certificate in `~/.config/pariksha/staging-tls/` (`localhost.crt` and `localhost.key`).
3. Start the stack and bootstrap an admin:

```bash
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml up -d --build --wait

docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml exec api \
  node apps/api/dist/cli/bootstrapProdAdmin.js --email staging-admin@pariksha.local --name "Staging Admin"
```

Stop and remove staging containers and volumes when finished:

```bash
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml down -v
```

## Checks and test suites

```bash
npm run typecheck
npm run lint
npm run build
npm run test

# Playwright Chromium and WebKit E2E suite (runs against pariksha_test on ports 4001 and 5174)
npm run test:e2e -w @pariksha/web

# Compiled NODE_ENV=production smoke test (runs against pariksha_test)
NODE_ENV=test npm run test:prod-smoke -w @pariksha/api
```

Automated tests verify the database name before truncating tables and refuse to run against anything other than `pariksha_test`. Current suite coverage: 208 Vitest tests across 27 files (3 shared, 182 API, 23 web) and 10 Playwright suites across Chromium and WebKit. The production Vite build produces a 389.91 kB (120.58 kB gzip) initial JavaScript bundle with route-level code splitting.

## Security and browser limits

- Browser proctoring relies on standard web APIs and cannot list installed extensions, block OS-level screen recorders, or detect secondary devices. Extension heuristics default to `AUDIT_ONLY` to avoid false-positive strikes from accessibility tools or password managers. See [docs/SECURITY_LIMITATIONS.md](docs/SECURITY_LIMITATIONS.md).
- `npm audit` flags four high-severity advisories inside the dev-only `prisma` CLI tree (`@prisma/config`, `deepmerge-ts`, `effect`). The production API container excludes those packages (`--omit=dev --omit=optional`), leaving zero known advisories in the runtime image. The isolated `migrator` container retains `prisma` CLI only for non-networked `prisma migrate deploy` runs against trusted schema files.
- Socket.IO rooms and `express-rate-limit` counters currently live in process memory, so production deployments run a single API replica until a shared Redis adapter is introduced.

## Documentation

- [Architecture and data model](docs/ARCHITECTURE.md)
- [Proctoring API and physical Safari/Chrome checklist](docs/PROCTORING_GUIDE.md)
- [Browser security limits and privacy model](docs/SECURITY_LIMITATIONS.md)
- [Grading, retakes, portal guides, and backfill runbook](docs/OPERATIONS_AND_USER_GUIDES.md)
- [Production deployment and Docker architecture](docs/PRODUCTION_DEPLOYMENT.md)
- [Backup, restore verification, and incident response](docs/BACKUP_AND_RECOVERY.md)
- [Security audit and container dependency breakdown](docs/SECURITY_AUDIT.md)
- [Requirement-to-test coverage matrix](docs/TEST_COVERAGE_MATRIX.md)
- [Release readiness checklist](docs/RELEASE_CHECKLIST.md)
