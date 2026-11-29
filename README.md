# Pariksha by EOZKA

**Augmenting Sentient.**

Pariksha is a full-stack institutional examination and academic management platform built by EOZKA. It handles the complete examination lifecycle — from question paper authoring and scheduled delivery through live browser-based proctoring, automated grading and result publication — with a security-first architecture designed to meet institutional compliance requirements.

---

## What it does

Pariksha gives three distinct user groups a focused, purpose-built experience.

**Administrators** control the entire examination calendar. They create and approve exams, manage the user roster, monitor live proctoring feeds, review flagged candidate events and publish official results. The admin dashboard presents workload by urgency rather than by date, so the most time-sensitive actions are always at the top.

**Teachers and faculty** author question papers in a distraction-free editing studio. The editor supports multiple question types, configurable scoring, section grouping and scheduled release windows. Faculty can track live participation and download grade reports without leaving the platform.

**Students and candidates** sit examinations in a focus-locked interface. The browser locks down tab-switching, copy-paste and right-click. The timer is server-authoritative — it continues running even if the connection drops briefly, and remaining time is recovered accurately on reconnect. Results become visible the moment an administrator publishes them.

---

## Architecture

The repository is a Node.js monorepo managed with npm workspaces.

```
pariksha_e0zka/
  apps/
    api/          Express + Prisma REST API
    web/          React 18 + Vite + Tailwind frontend
  packages/
    shared/       Zod schemas, type definitions, shared utilities
  docs/
    design-system/   Brand guidelines, design tokens, photography provenance
    ARCHITECTURE.md
    PROCTORING_GUIDE.md
    SECURITY_LIMITATIONS.md
```

The API and web application communicate through a versioned REST interface. The database layer uses Prisma ORM against PostgreSQL. File uploads are scanned by ClamAV before storage. Session cookies are HttpOnly and SameSite-strict; there is no localStorage or sessionStorage used for sensitive data anywhere in the client.

---

## Technology

| Layer | Choice |
|---|---|
| Runtime | Node.js 20 LTS |
| API framework | Express 4 |
| ORM | Prisma 5 |
| Database | PostgreSQL 15 |
| Frontend | React 18, Vite, Tailwind CSS |
| State | Zustand |
| Testing | Vitest, Playwright, Supertest |
| Containerisation | Docker Compose |
| Virus scanning | ClamAV |
| Auth | HttpOnly session cookies, CSRF tokens |

---

## Security design

The platform treats the examination session as an adversarial environment. Key decisions:

- **Zero browser storage for exam data.** Questions and answers are fetched per-request and never cached to disk.
- **Server-authoritative timer.** Remaining time is computed from the server-recorded start timestamp on every API response. The client display is a visual proxy only.
- **HttpOnly CSRF tokens.** The CSRF token is set as an HttpOnly cookie and mirrored as a custom request header. JavaScript cannot read it, so it cannot be exfiltrated via XSS.
- **ClamAV file scanning.** Every uploaded file passes through a ClamAV socket scan before it is accepted. Infected files are rejected and the event is logged.
- **Proctoring event log.** Tab-visibility changes, fullscreen exits and copy events are recorded server-side with timestamps. Administrators can review the event log per candidate per session.

A full description of known limitations and threat model boundaries is in [`docs/SECURITY_LIMITATIONS.md`](docs/SECURITY_LIMITATIONS.md).

---

## Design system

The interface uses a warm, light-first palette with deep navy accents.

| Token | Value | Role |
|---|---|---|
| Warm Ivory | `#F6F4EE` | Default page background |
| Alabaster | `#FCFBF8` | Card and panel surfaces |
| EOZKA Deep Navy | `#101E44` | Primary text, navigation |
| Champagne Gold | `#B88E32` | Brand accent, active states |
| Forest Emerald | `#1E5643` | Success states, confirmations |
| Obsidian Graphite | `#121615` | High-contrast text |

Light mode is the explicit default for new users. Dark mode and system-preference modes are available and preserved across sessions once selected.

Typography uses the Inter type family throughout, with editorial weight variation (300–700) to establish hierarchy without relying on colour alone.

The complete token specification, component catalogue and motion guidelines are in [`docs/design-system/MASTER.md`](docs/design-system/MASTER.md).

---

## Photography

The platform uses four university campus photographs for illustrative and atmospheric purposes in the landing page, authentication screen and marketing surfaces.

```
apps/web/public/photography/
  campus-aerial.webp        Landing page hero (panoramic aerial)
  campus-heritage.webp      Authentication panel (classical red-brick)
  campus-modern.webp        Capabilities section (coastal modern campus)
  campus-riverside.webp     Closing band (riverside classical bridge)
```

> **Licensing notice.** These photographs were supplied by the project owner for development and design reference. They require verified commercial licensing before use in public-facing production deployments. The pictured institutions are not Pariksha customers or partners, and no institutional endorsement is implied.

Original source files are preserved in `docs/design-system/photography-originals/`. Provenance details are in [`docs/design-system/PHOTOGRAPHY_PROVENANCE.md`](docs/design-system/PHOTOGRAPHY_PROVENANCE.md).

---

## Getting started

**Prerequisites**

- Node.js 20 LTS
- PostgreSQL 15 (local or Docker)
- Docker and Docker Compose (optional, for the full stack)

**Environment setup**

Copy the example environment files and fill in your local values:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

The required variables are documented inside each `.env.example` file. At minimum you need a `DATABASE_URL` pointing at your PostgreSQL instance and a `SESSION_SECRET`.

**Install dependencies**

```bash
npm install
```

**Run database migrations**

```bash
cd apps/api && npx prisma migrate dev
```

**Start the development servers**

```bash
npm run dev
```

This starts both the API server (default port 3001) and the Vite dev server (default port 5173) concurrently. Hot module replacement is active on the frontend.

**Docker Compose (full stack)**

```bash
docker compose up --build
```

This starts PostgreSQL, ClamAV, the API and the web server in containers. The API will apply migrations automatically on startup.

---

## Running tests

**Unit and integration tests**

```bash
npm run test
```

This runs Vitest across all workspaces: `@pariksha/shared` (schema validators), `@pariksha/web` (component tests) and `@pariksha/api` (integration tests against a real PostgreSQL instance).

**End-to-end and accessibility tests**

```bash
npm run test:e2e
```

Playwright tests run against Chromium and WebKit. The suite covers the full authentication flow, examination sitting, proctoring event capture, role-based access control and WCAG 2.2 AA contrast requirements.

**Token validation**

```bash
node validate-tokens.cjs
```

Checks every Tailwind CSS token reference in the codebase against the approved design system. Reports violations.

---

## Branch and PR structure

Development follows a feature-branch workflow. All branches target `main` through pull requests. The principal feature branches are:

| Branch | Scope |
|---|---|
| `feat/pariksha-platform-phases-1-5` | Core examination engine, auth, role system |
| `feat/shared-schema-migrations` | Prisma schema evolution and Zod validators |
| `infra/docker-staging-clamav-ci` | Docker Compose, ClamAV integration, CI pipeline |
| `release/tests-docker-and-docs` | Vitest, Playwright, documentation |
| `feat/phase9-design-tokens-and-ui` | Design token system and Tailwind configuration |
| `feat/phase9-role-dashboards-and-focus-studio` | Role-specific dashboard layouts |
| `feat/phase9-brand-light-default` | Phase 9 brand identity and light-first default |
| `feat/phase9-3-authentic-photography` | Authentic campus photography integration |
| `docs/readme-and-contributing` | Root README and contributing guide |

---

## Contributing

Please open an issue before starting work on a significant change. For small fixes, a pull request with a clear description is enough.

Commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`). PR titles follow the same convention.

---

## License

Copyright 2024 EOZKA. All rights reserved.

This repository contains proprietary source code. Unauthorised copying, redistribution or use outside of an agreed EOZKA licence is prohibited.

---

*Pariksha by EOZKA — Augmenting Sentient.*
