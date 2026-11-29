<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/pariksha-logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="apps/web/public/brand/pariksha-logo-light.svg" />
    <img src="apps/web/public/brand/pariksha-logo-light.svg" alt="Pariksha by EOZKA" width="380" />
  </picture>

  <p><strong>Institutional online examination, coursework grading, and browser proctoring platform</strong></p>
  <p><em>Augmenting Sentient.</em></p>

  <p>
    <a href="https://github.com/MRINALPRAKASHFSD/pariksha_e0zka/actions/workflows/ci.yml">
      <img src="https://github.com/MRINALPRAKASHFSD/pariksha_e0zka/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
    </a>
    <img src="https://img.shields.io/badge/Node.js-22%2B-1E5643?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 22+" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-101E44?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/React-18-101E44?style=flat-square&logo=react&logoColor=white" alt="React 18" />
    <img src="https://img.shields.io/badge/PostgreSQL-16-101E44?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
    <img src="https://img.shields.io/badge/Prisma-6.5-1E5643?style=flat-square&logo=prisma&logoColor=white" alt="Prisma 6.5" />
    <img src="https://img.shields.io/badge/WCAG%202.2-AA-B88E32?style=flat-square" alt="WCAG 2.2 AA" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="#system-architecture">Architecture</a> ·
    <a href="#portals-and-workflows">Portals</a> ·
    <a href="#examination-and-proctoring-lifecycle">Exam Lifecycle</a> ·
    <a href="#security-and-immutability-controls">Security</a> ·
    <a href="#design-system-and-visual-identity">Design System</a> ·
    <a href="#quick-start">Quick Start</a> ·
    <a href="#isolated-https-docker-staging">Docker Staging</a> ·
    <a href="#documentation-index">Docs</a>
  </p>
</div>

---

Pariksha runs three role-isolated academic portals for administrators, teachers, and students on a single TypeScript monorepo. Exam timers, strike counters, grading snapshots, and submission receipts are enforced on the server and in PostgreSQL rather than in browser state.

## Stack at a glance

| Layer | Technology | Role in platform |
|---|---|---|
| Frontend | React 18, Vite 7, Tailwind CSS 3, Recharts | Three role portals, 3-pane exam studio, `Cmd+K` palette, focus room |
| Backend | Node.js 22+ (`.nvmrc`: `24.13.1`), Express 4, Socket.IO 4.8 | Versioned REST API (`/api/v1`), live proctor rooms, background expiry worker |
| Database | PostgreSQL 16, Prisma 6.5, PL/pgSQL triggers | Frozen attempt snapshots, row-locked strike ledger, immutable receipts |
| Documents | PDFKit, OFL-1.1 Noto Sans & Noto Sans Devanagari | Bilingual Latin and Devanagari PDF marksheets and CSV banks |
| Screening | ClamAV daemon (`TCP :3310`), magic-byte & OOXML checks | Fail-closed coursework scan (`503` if scanner unavailable), macro rejection |
| Quality | Vitest, Supertest, Playwright (Chromium & WebKit), `axe-core` | Unit, DB integration, cross-browser E2E, WCAG 2.2 AA contrast & reflow |

---

## System architecture

```mermaid
flowchart LR
  Browser["Browser Portals (Admin / Teacher / Student)"]
  Proxy["Unprivileged Nginx Proxy (TLS / HTTP)"]
  Api["Express API + Socket.IO + Expiry Worker"]
  Db[("PostgreSQL 16 + PL/pgSQL Immutability Triggers")]
  Clam["ClamAV Daemon (TCP :3310)"]
  Uploads[("Private UUID Upload Volume")]
  Migrator["One-Shot Prisma Migrator"]

  Browser -->|"HTTPS + WSS (HttpOnly Session + HMAC CSRF)"| Proxy
  Proxy -->|"/api/* and /socket.io/*"| Api
  Api -->|"Row-Locked Transactions"| Db
  Api -->|"clamdscan --stream"| Clam
  Api -->|"UUID Storage Keys"| Uploads
  Migrator -->|"prisma migrate deploy (9 Migrations)"| Db
```

---

## Portals and workflows

| Capability area | Administrator (`/admin`) | Teacher (`/teacher`) | Student (`/student`) |
|---|---|---|---|
| Home workspace | Priority triage & approval queue | Priority evaluation queue | Active exam spotlight card |
| Calendar & navigation | `/admin/calendar` + `Cmd+K` search | `/teacher/calendar` + `Cmd+K` search | `/student/calendar` + `Cmd+K` search |
| Courses & rosters | Create courses, bulk CSV enrollment | Manage assigned courses | View enrolled courses & uploads |
| Question authoring | Review & approve submitted exams | 3-pane studio (5 types, CSV/JSON bank) | View published exam schedule only |
| Live exam & proctoring | Monitor live attempts, strike logs | Monitor cohort participation | Guided preflight & focus-locked sitting |
| Retake governance | Set limits, issue single-use overrides | View attempt counts | Re-enter only after authorization |
| Grading & marksheets | Authorize provisional results, audit trail | Grade subjective items with history | Immutable receipts (`PRK-*`) & PDF scorecard |
| Platform health | `/admin/system-health` (DB + ClamAV), audit logs | Course analytics | Security limitations disclosure (`/security`) |

---

## Examination and proctoring lifecycle

```mermaid
flowchart LR
  Start["1. Guided Preflight"] --> Check{"Camera, Screen, Fullscreen & Connectivity"}
  Check -->|"Pass"| Token["2. Single-Use Handshake Token"]
  Check -->|"Fail"| Blocked["Blocked Before Attempt Creation"]
  Token --> Sitting["3. Frozen Snapshot Attempt (Server Timer + Autosave)"]
  Sitting --> StreamDrop{"Required Stream or Focus Lost?"}
  StreamDrop -->|"Temporary Drop"| Paused["4. Attempt Paused (expiresAt Never Extended)"]
  Paused -->|"Stream Restored"| Sitting
  StreamDrop -->|"Strike Limit Reached"| AutoSub["AUTO_SUBMITTED"]
  Sitting -->|"Manual Finish or Worker Expiry"| ManualSub["SUBMITTED"]
  AutoSub --> Receipt["5. Immutable DB Receipt (PRK-YYYYMMDD-XXXXXXXX)"]
  ManualSub --> Receipt
  Receipt --> Grade["6. Auto Objective + Manual Subjective Grading"]
  Grade --> Publish["7. Published Result + Unicode PDF Marksheet"]
```

<details>
<summary><strong>Exam room focus constraints and retake policies</strong></summary>

- Entering `/student/exams/:examId/attempt/:attemptId` unmounts global navigation, `Cmd+K` search, notifications, and workflow guides so spatial geometry stays fixed.
- Raw webcam and screen tracks stay inside browser memory and never upload to the server.
- Supported question types: `MULTIPLE_CHOICE`, `MULTIPLE_SELECT` (with optional proportional partial credit), `TRUE_FALSE`, `SUBJECTIVE_SHORT`, and `SUBJECTIVE_LONG`.
- Published cohort scores support `HIGHEST_SCORE`, `LATEST_ATTEMPT`, `FIRST_ATTEMPT`, and `AVERAGE_SCORE` aggregation rules without altering prior attempt rows.

</details>

---

## Security and immutability controls

| Control domain | Mechanism | Enforcement point |
|---|---|---|
| Session auth | 256-bit opaque token in `HttpOnly`, `SameSite=Lax` cookie (`Secure` in prod) | PostgreSQL hashed `Session` table + instant Socket.IO teardown on revoke |
| CSRF protection | Pre-auth `/api/v1/auth/csrf` handshake + session-bound HMAC token header | Verified on every state-changing endpoint |
| Client storage hygiene | Zero session, exam, answer, or strike persistence in Web Storage or IndexedDB | Tested in component & E2E hygiene suites |
| Answer key isolation | `questionSnapshotJson` + `answerKeySnapshotJson` copied when attempt starts | `409 UNRELIABLE_HISTORICAL_SNAPSHOT` if missing or malformed |
| Database immutability | `trg_exam_answer_immutability`, `trg_exam_attempt_terminal_protection`, `trg_exam_submission_immutability` | PL/pgSQL rejects `UPDATE` and `DELETE` after finalization |
| Upload screening | Extension, MIME, byte-limit, magic-header, OOXML macro check + ClamAV TCP `:3310` | Fails closed with `HTTP 503` if mandatory scan cannot complete |
| Container hardening | Multi-stage builds, runtime-only deps (`--omit=dev --omit=optional`), `USER node` | Separate one-shot `Dockerfile.migrator` keeps `prisma` CLI out of runtime |

> [!NOTE]
> Browser proctoring has hard technical boundaries on unmanaged hardware: a web page cannot list installed extensions, block hardware HDMI capture cards, or see off-camera devices. Extension heuristics default to `AUDIT_ONLY` to avoid false strikes on assistive tools or password managers. Keep API deployment at `replicas: 1` until a Redis adapter backs Socket.IO rooms and rate limits. See [docs/SECURITY_LIMITATIONS.md](docs/SECURITY_LIMITATIONS.md).

---

## Design system and visual identity

Light Mode (**Warm Ivory**) is the explicit default for new visitors regardless of OS dark-mode preferences. Dark Mode (**Obsidian Graphite**) and System preference are optional and stored only outside active exams under `pariksha.ui.preferences`.

### Color palette

| Semantic token | Light theme (Default) | Dark theme | Usage |
|---|---|---|---|
| Canvas (`--background`) | ![](https://img.shields.io/badge/-%20%20-F6F4EE?style=flat-square) `#F6F4EE` Warm Ivory | ![](https://img.shields.io/badge/-%20%20-121615?style=flat-square) `#121615` Obsidian Graphite | Viewport background |
| Card surface (`--card`) | ![](https://img.shields.io/badge/-%20%20-FCFBF8?style=flat-square) `#FCFBF8` Alabaster | ![](https://img.shields.io/badge/-%20%20-181D1B?style=flat-square) `#181D1B` Mineral Charcoal | Panels, tables, forms |
| Interactive (`--primary`) | ![](https://img.shields.io/badge/-%20%20-1E5643?style=flat-square) `#1E5643` Forest Emerald | ![](https://img.shields.io/badge/-%20%20-56A88B?style=flat-square) `#56A88B` Sage Emerald | CTAs, focus rings, active states |
| Brand ink (`--brand-navy`) | ![](https://img.shields.io/badge/-%20%20-101E44?style=flat-square) `#101E44` EOZKA Deep Navy | ![](https://img.shields.io/badge/-%20%20-F4F1EA?style=flat-square) `#F4F1EA` Dark Ivory | Wordmark, monogram, PDF letterhead |
| Brand accent (`--brand-gold`) | ![](https://img.shields.io/badge/-%20%20-B88E32?style=flat-square) `#B88E32` Champagne Gold | ![](https://img.shields.io/badge/-%20%20-D8B460?style=flat-square) `#D8B460` Gold | Infinity ribbon, tassel, rule lines |
| Structural hairline (`--border`) | ![](https://img.shields.io/badge/-%20%20-DCD7CB?style=flat-square) `#DCD7CB` Mineral Border | ![](https://img.shields.io/badge/-%20%20-262F2B?style=flat-square) `#262F2B` Slate Hairline | `1px` dividers and card outlines |

### Typography & brand assets

- **Typefaces:** `Plus Jakarta Sans` (headings), `Inter` (UI & stems), `JetBrains Mono` with `tabular-nums` (timers & audit IDs), and `Noto Sans Devanagari`. Bundled locally as subsetted `.woff2` files so browsers make zero external font requests.
- **Brand marks:** Vector lockups, standalone monograms, and favicons live in [`apps/web/public/brand/`](apps/web/public/brand/).

### Campus photography inventory

| Hero (`/` Eager) | Login Panel (`/login` Eager) | Capabilities (`/` Lazy) | Closing CTA (`/` Lazy) |
| :---: | :---: | :---: | :---: |
| <img src="apps/web/public/photography/campus-aerial.webp" alt="Aerial collegiate campus" width="190" /> | <img src="apps/web/public/photography/campus-heritage.webp" alt="Red-brick collegiate courtyard" width="190" /> | <img src="apps/web/public/photography/campus-modern.webp" alt="Modern coastal terrace campus" width="190" /> | <img src="apps/web/public/photography/campus-riverside.webp" alt="Red-brick riverside campus bridge" width="190" /> |
| `campus-aerial.webp` | `campus-heritage.webp` | `campus-modern.webp` | `campus-riverside.webp` |

> [!WARNING]
> **Photography licensing & non-endorsement:** These four photographs serve strictly as illustrative academic architecture on `/` and `/login`. Pictured campuses are not Pariksha customers or pilot institutions, and commercial licensing must be verified before external production deployment. Originals and dimensions are tracked in [docs/design-system/PHOTOGRAPHY_PROVENANCE.md](docs/design-system/PHOTOGRAPHY_PROVENANCE.md).

---

## Monorepo structure

<details>
<summary><strong>Click to expand workspace directory tree</strong></summary>

```text
pariksha/
├── apps/
│   ├── api/                    # Express, Prisma, Socket.IO, expiry worker, PDFKit, production CLIs
│   │   ├── prisma/             # schema.prisma + 9 sequential SQL migrations (incl. PL/pgSQL triggers)
│   │   ├── scripts/            # dev account provisioning, demo seed, load benchmark, smoke harness
│   │   ├── src/                # REST routes (13 modules), services, middleware, pdfGenerator
│   │   └── tests/              # 25 Vitest unit and PostgreSQL integration test suites
│   └── web/                    # React 18, Vite, Tailwind CSS, Recharts role portals
│       ├── e2e/                # 10 Playwright Chromium & WebKit E2E + WCAG 2.2 AA suites
│       ├── public/             # Brand SVGs/PNGs, photography WebPs, subsetted fonts, theme-init.js
│       ├── src/                # Role pages, CommandPalette, AcademicCalendarPage, proctoring hooks
│       └── tests/              # 8 Vitest + React Testing Library + axe-core component suites
├── packages/
│   └── shared/                 # Shared Zod schemas, role enums, proctoring policy bounds, DTO types
├── docker/
│   ├── clamav/                 # ClamAV daemon config, entrypoint, and TCP stream wrapper
│   └── nginx/                  # Unprivileged Nginx reverse proxy configs (prod HTTP & staging TLS)
├── docs/                       # Architecture, design tokens, proctoring, deployment, QA & runbooks
├── .github/workflows/ci.yml    # Automated CI: Postgres 16 service, typecheck, lint, Vitest, Playwright
├── Dockerfile.api              # Multi-stage API image (node:22-alpine, USER node, zero dev deps)
├── Dockerfile.clamav           # Multi-arch Alpine ClamAV daemon (linux/arm64 + linux/amd64)
├── Dockerfile.migrator         # Isolated one-shot Prisma migration container
├── Dockerfile.web              # Multi-stage Vite build served by unprivileged Nginx
├── docker-compose.prod.yml     # Single-replica production Compose stack
└── docker-compose.staging.yml  # Isolated loopback HTTPS staging stack (:8443)
```

</details>

---

## Quick start

### Prerequisites

| Requirement | Version / Target | Notes |
|---|---|---|
| Node.js | `>= 22.0.0` (`.nvmrc` pins `24.13.1`) | Managed via `nvm` or Volta |
| npm | `>= 10.0.0` | Workspaces support required |
| PostgreSQL | `16` on `localhost:5432` | Two DBs: `pariksha` (dev) and `pariksha_test` (tests) |
| Docker Compose v2 | Optional | Required only for containerized HTTPS staging / ClamAV |

> [!IMPORTANT]
> **Cloud-synced folders (iCloud Drive, Dropbox, OneDrive):** Store real `.env` files outside the synced tree (for example `~/.config/pariksha/.env` and `~/.config/pariksha/.env.test` with `chmod 600`). The API checks `PARIKSHA_ENV_FILE`, then `~/.config/pariksha/.env`, before falling back to workspace `.env`. See [`.env.example`](.env.example).

### Boot locally

```bash
# 1. Install workspace packages and generate Prisma client
npm install
npm run db:generate

# 2. Deploy all 9 SQL migrations (dev and isolated test DBs)
npm run db:migrate:deploy
NODE_ENV=test npm run db:migrate:deploy

# 3. Provision a local admin account (prompts in hidden terminal mode) and optional demo courses
npm run dev:bootstrap-admin -- --email admin@pariksha.local --name "Local Administrator"
npm run db:seed:demo

# 4. Start Express API (:4000) and Vite frontend (:5173)
npm run dev
```

---

## Isolated HTTPS Docker staging

Run a production-like stack on `https://localhost:8443` with isolated `pariksha_staging` volumes, live ClamAV virus scanning, self-signed loopback TLS, HSTS, and `COOKIE_SECURE=true` without touching your local development database.

<details>
<summary><strong>Click to expand Docker staging bootstrap and teardown commands</strong></summary>

```bash
# 1. Create ~/.config/pariksha/.env.staging (chmod 600) from .env.staging.example
#    Generate secrets with `openssl rand -hex 48`

# 2. Generate a 7-day loopback TLS certificate for localhost / 127.0.0.1
mkdir -p "$HOME/.config/pariksha/staging-tls"
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 7 \
  -keyout "$HOME/.config/pariksha/staging-tls/localhost.key" \
  -out "$HOME/.config/pariksha/staging-tls/localhost.crt" \
  -subj "/CN=localhost/O=Pariksha Local Staging" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

# 3. Build all four images, apply migrations, warm ClamAV, and boot
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml up -d --build --wait

# 4. Create the initial staging administrator via the compiled production CLI
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml exec api \
  node apps/api/dist/cli/bootstrapProdAdmin.js --email staging-admin@pariksha.local --name "Staging Admin"

# Stop staging containers while preserving staging volumes (append `down -v` to purge)
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml stop
```

</details>

---

## Workspace command reference

<details>
<summary><strong>Development, database, build, and CLI scripts</strong></summary>

| Command | Action |
|---|---|
| `npm run dev` | Run Express API (`:4000`) and Vite frontend (`:5173`) concurrently |
| `npm run build` | Build `@pariksha/shared`, `@pariksha/api`, and `@pariksha/web` bundles |
| `npm run typecheck` | Run TypeScript project checks across all three workspaces |
| `npm run lint` | Run ESLint across the repository |
| `npm run test` | Run Vitest suites across `shared`, `api`, and `web` |
| `npm run test:e2e -w @pariksha/web` | Run Playwright E2E and WCAG 2.2 AA suites (`:4001` / `:5174`) |
| `npm run db:generate` | Generate Prisma Client from `apps/api/prisma/schema.prisma` |
| `npm run db:migrate:deploy` | Apply pending SQL migrations without interactive prompts |
| `npm run db:status` | Check Prisma migration state against `DATABASE_URL` |
| `npm run db:seed:demo` | Seed local demo courses, users, and exams (blocked in `production`) |
| `npm run db:backfill:grading` | Idempotently backfill objective grades on legacy attempts (`-- --dry-run`) |
| `npm run dev:users` | List local accounts and roles (never prints password hashes) |
| `npm run prod:bootstrap-admin` | Create initial admin using the compiled Node CLI |
| `NODE_ENV=test npm run test:prod-smoke -w @pariksha/api` | Run compiled `NODE_ENV=production` smoke and restart checks |

</details>

---

## Testing and verification

```bash
npm run typecheck && npm run lint && npm run build
npm run test
npm run test:e2e -w @pariksha/web
```

| Verification layer | Location | Scope |
|---|---|---|
| Shared schema unit tests | `packages/shared` | Policy schema validation, strike dedup groups, threshold bounds |
| API integration suites | `apps/api/tests/` (`25` files) | Auth, CSRF, RBAC, DB triggers, proctoring, retakes, grading, PDF marksheets, ClamAV fail-closed |
| Web component & a11y suites | `apps/web/tests/` (`8` files) | Routing, storage hygiene, lockdown hooks, command palette, calendar, brand identity, `axe-core` |
| Cross-browser E2E & WCAG 2.2 AA | `apps/web/e2e/` (`10` specs) | Full multi-role workflows in Chromium & WebKit, Light/Dark contrast, `375px` mobile reflow |

> [!CAUTION]
> Integration test helpers (`resetTestDatabase` in `apps/api/tests/testDbGuard.ts`) abort immediately if pointed at any database not ending in `_test` or if `NODE_ENV !== "test"`. Always run suites against `pariksha_test`.

---

## Documentation index

| Document | Audience | Topic |
|---|---|---|
| [PRODUCT.md](PRODUCT.md) | Product & design | Role workflows, positioning, operating contexts, product rules |
| [DESIGN.md](DESIGN.md) | Frontend engineers | YAML token contract, surface hierarchy, spacing & typography |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Backend engineers | Schema, PL/pgSQL triggers, REST routes, concurrency model |
| [docs/PROCTORING_GUIDE.md](docs/PROCTORING_GUIDE.md) | Engineering & QA | Proctoring state machine, Socket.IO events, Safari/Chrome matrix |
| [docs/SECURITY_LIMITATIONS.md](docs/SECURITY_LIMITATIONS.md) | Institutional reviewers | Browser threat boundaries and candidate privacy guarantees |
| [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) | Security reviewers | Audit findings, container runtime audit, applied mitigations |
| [docs/OPERATIONS_AND_USER_GUIDES.md](docs/OPERATIONS_AND_USER_GUIDES.md) | Admins & faculty | Grading policies, retake governance, backfill runbook |
| [docs/PRODUCTION_DEPLOYMENT.md](docs/PRODUCTION_DEPLOYMENT.md) | DevOps | Reverse-proxy setup, env secrets, PostgreSQL roles, Compose |
| [docs/BACKUP_AND_RECOVERY.md](docs/BACKUP_AND_RECOVERY.md) | DevOps | `pg_dump` / `pg_restore` drills, upload backups, rollback |
| [docs/TEST_COVERAGE_MATRIX.md](docs/TEST_COVERAGE_MATRIX.md) | QA & reviewers | Requirement-to-test traceability matrix |
| [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) | Release leads | Automated gates, manual browser sign-off, go/no-go steps |
| [docs/design-system/MASTER.md](docs/design-system/MASTER.md) | Designers & UI | Full Warm Ivory / Obsidian Graphite token spec & contrast ratios |
| [docs/design-system/BRAND_GUIDELINES.md](docs/design-system/BRAND_GUIDELINES.md) | Brand & UI | Official EOZKA identity, monogram geometry, lockup rules |
| [docs/design-system/PHOTOGRAPHY_PROVENANCE.md](docs/design-system/PHOTOGRAPHY_PROVENANCE.md) | Legal & design | Campus asset dimensions, non-endorsement, licensing status |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Contributors | Local DB setup, safety guards, pre-PR verification checklist |
| [SECURITY.md](SECURITY.md) | Security researchers | Responsible vulnerability disclosure contact & expectations |

---

## License

Released under the [MIT License](LICENSE).
