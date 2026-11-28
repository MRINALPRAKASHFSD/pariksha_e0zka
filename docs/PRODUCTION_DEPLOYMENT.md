# Pariksha Production Deployment & Architecture Guide

## 1. Hosting Architecture Assessment

Pariksha cannot run purely on static hosting (Vercel static, Netlify, GitHub Pages, or S3-only buckets) because it requires:
- A **persistent Node.js 22+ / Express HTTP server** with background cron/interval sweeps (`sweepExpiredExamAttempts`, `sweepMissingHeartbeats`).
- Long-lived stateful **Socket.IO WebSocket connections** with periodic session sweeps.
- Persistent **PostgreSQL 16+** with PL/pgSQL immutability triggers (`pariksha` transactional invariants).
- Durable **private filesystem or private object storage** (`UPLOAD_DIR`) for assignment attachments and submissions.
- Optional **ClamAV (`clamd`) daemon / binary** for fail-closed file upload screening.

### Recommended Topology (Same-Origin Reverse Proxy)
Serve both the static Vite bundle and API/WebSockets behind a **single institutional HTTPS domain** (e.g. `https://exams.institution.edu`):
1. **TLS Termination / CDN-Edge / Reverse Proxy**: Terminates HTTPS (TLS 1.2+, HSTS enabled), sets `X-Forwarded-Proto: https` and `X-Forwarded-For`.
2. **Frontend Web Container ([Dockerfile.web](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/Dockerfile.web), [nginx default.conf](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/docker/nginx/default.conf))**: Serves compiled React assets (`nginxinc/nginx-unprivileged`) and proxies `/api/` and `/socket.io/` (WebSocket `Upgrade`) to `api:4000` on the private network. Same-origin routing eliminates cross-origin `SameSite=Lax` cookie friction during WebKit/Safari exams.
3. **Single-Instance API Container ([Dockerfile.api](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/Dockerfile.api))**: Non-root `node:22-alpine` process executing `node apps/api/dist/server.js`.
   - **Important Horizontal Scaling Constraint**: While PostgreSQL background sweeps use `FOR UPDATE SKIP LOCKED`, Socket.IO rooms (`attempt:<id>`, `admin:proctoring`) and `express-rate-limit` counters currently use **in-memory adapters/stores**. Deploy **strictly 1 API replica** until a Redis Socket.IO adapter and Redis rate-limit store are added.
4. **Isolated Migrator Container ([Dockerfile.migrator](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/Dockerfile.migrator))**: Runs `prisma migrate deploy` using dedicated migration credentials (`MIGRATION_DATABASE_URL`) before API startup and exits cleanly, keeping Prisma CLI dev dependencies out of the runtime container.
5. **Managed PostgreSQL 16+ & Private Persistent Upload Volume**: Encrypted managed DB with TLS (`sslmode=require` / `verify-full`) and private disk/EBS/PV mounted at `/var/lib/pariksha/uploads` (`pariksha_uploads`).
6. **ClamAV Service (`clamav/clamav:1.4`)**: Private container reachable via `clamdscan --stream` (`MALWARE_SCAN_COMMAND=/usr/local/bin/pariksha-clamscan`, `MALWARE_SCAN_REQUIRED=true`).

### Paid Institutional Infrastructure Considerations
Production hosting requires paid compute/managed services (small container host/VM or ECS/Cloud Run/DigitalOcean Droplet with persistent volume, managed PostgreSQL 16 with automated point-in-time recovery, custom HTTPS domain + DNS, and centralized log/error monitoring such as Sentry/Datadog/Grafana).

---

## 2. Environment Configuration Reference ([.env.production.example](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/.env.production.example))

Validated strictly on startup by [env.ts](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/apps/api/src/config/env.ts). **In `NODE_ENV=production`, startup fails immediately if `SESSION_SECRET`/`CSRF_SECRET` start with `dev-only-` or if `COOKIE_SECURE` is `false`.**

| Variable | Requirement | Purpose |
|---|---|---|
| `NODE_ENV` | `production` | Enables HSTS, production strict secret/cookie guards, blocks `allowUnproctoredDev`, blocks dev CLI tools |
| `PORT` | `4000` | Express & Socket.IO listening port |
| `TRUST_PROXY` | `1` (or proxy hops) | Express `trust proxy` setting behind Nginx / load balancer |
| `CLIENT_ORIGIN` | `https://exams.example.edu` | Primary allowed origin for CORS & CSP `connect-src` |
| `CORS_ALLOWED_ORIGINS` | Optional CSV | Additional trusted origins if multi-alias access is required |
| `DATABASE_URL` | `postgresql://...sslmode=require` | Least-privilege runtime PostgreSQL DSN |
| `SESSION_SECRET` | Random >=32 chars (`openssl rand -hex 48`) | Session token cryptographic domain separation |
| `CSRF_SECRET` | Random >=32 chars (`openssl rand -hex 48`) | Session-bound CSRF HMAC & preflight handshake signing |
| `SESSION_TTL_HOURS` | `12` (`1..168`) | HttpOnly session lifetime |
| `TEMP_PASSWORD_TTL_HOURS` | `24` (`1..168`) | Temporary password expiration window |
| `COOKIE_SECURE` | `true` | Forces `Secure` flag on session & pre-auth cookies |
| `RATE_LIMIT_WINDOW_MS` / `MAX_REQUESTS` | `900000` / `300` | General `/api` rate limiter |
| `AUTH_RATE_LIMIT_WINDOW_MS` / `MAX_REQUESTS` | `900000` / `20` | Auth route brute-force limiter |
| `UPLOAD_RATE_LIMIT_MAX_REQUESTS` | `40` | Coursework file upload rate limiter |
| `UPLOAD_DIR` | `/var/lib/pariksha/uploads` | Private persistent storage outside web roots |
| `MAX_UPLOAD_SIZE_BYTES` / `MAX_UPLOAD_FILES` | `10485760` / `5` | Per-file upload caps |
| `MALWARE_SCAN_COMMAND` | `/usr/local/bin/pariksha-clamscan` | Upload screening binary executed via `execFile` |
| `MALWARE_SCAN_ARGS` / `MALWARE_SCAN_TIMEOUT_MS` | `""` / `15000` | Extra CLI flags and scanner timeout (ms) |
| `MALWARE_SCAN_REQUIRED` | `true` | Fail closed (`503`) if scanner is unavailable/misconfigured |
| `SOCKET_PING_INTERVAL_MS` / `TIMEOUT_MS` | `25000` / `20000` | Socket.IO WebSocket keepalive tuning |
| `LOG_LEVEL` | `info` | Structured JSON logger verbosity (`debug`, `info`, `warn`, `error`) |
| `VITE_API_BASE_URL` / `VITE_SOCKET_URL` | `/api/v1` / `""` | Build-time frontend routing through same-origin Nginx proxy |

---

## 3. PostgreSQL Production Setup & Least-Privilege Roles

1. **Provision Separate Roles (run as DBA in fresh production PostgreSQL)**:
   - `pariksha_migrator`: Owns schema DDL during deployments (`MIGRATION_DATABASE_URL`), restricted to maintenance windows/migration container.
   - `pariksha_runtime`: Runtime DML privileges ONLY (`CONNECT`, `USAGE ON SCHEMA public`, `SELECT, INSERT, UPDATE, DELETE` on application tables; **NO `CREATE`, `ALTER`, `DROP`, or `TRUNCATE`**).
2. **Require TLS**: Enforce `ssl = on` in `postgresql.conf` / managed cloud DB and specify `sslmode=require` (or `verify-full` with CA cert) in `DATABASE_URL`.
3. **Verify Database Indexes & Triggers**: Prisma migrations create indexes on active exam lookups (`[status, expiresAt]`, `[examId, status]`), integrity queries, grading lookups, and PL/pgSQL immutability triggers (`trg_exam_answer_immutability`, `trg_exam_attempt_terminal_protection`, `trg_exam_submission_immutability`).

---

## 4. Exact Production Deployment & Bootstrap Procedure

```bash
# 1. Populate secrets outside Git (e.g., /etc/pariksha/.env.production with chmod 600)
cp .env.production.example /etc/pariksha/.env.production
# Generate 48-byte random secrets:
openssl rand -hex 48   # -> SESSION_SECRET
openssl rand -hex 48   # -> CSRF_SECRET

# 2. Build & start database, ClamAV, run isolated Prisma migrations, then start API & Web
PARIKSHA_PROD_ENV_FILE=/etc/pariksha/.env.production \
  docker compose -f docker-compose.prod.yml up -d --build

# 3. Verify database migrations & container health
docker compose -f docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:8080/api/v1/health/ready

# 4. Provision the single initial production Administrator interactively (hidden prompt, no shell history; uses compiled dist/cli without tsx)
docker compose -f docker-compose.prod.yml exec api \
  node apps/api/dist/cli/bootstrapProdAdmin.js --email admin@institution.edu --name "Institutional Administrator"

# 5. (Upgrades with legacy finalized attempts only) Dry-run and execute idempotent historical grading backfill once
docker compose -f docker-compose.prod.yml exec api node apps/api/dist/cli/backfillHistoricalGrading.js --dry-run
docker compose -f docker-compose.prod.yml exec api node apps/api/dist/cli/backfillHistoricalGrading.js
```

### Isolated Local HTTPS Docker Staging Stack (`docker-compose.staging.yml`)
Use [docker-compose.staging.yml](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/docker-compose.staging.yml), [staging-tls.conf](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/docker/nginx/staging-tls.conf), and [.env.staging.example](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/.env.staging.example) to run a completely isolated loopback-only HTTPS staging stack (`https://localhost:8443`, preserving `COOKIE_SECURE=true`, dedicated `pariksha_staging` DB, `pariksha_staging_*` volumes, and native multi-arch `Dockerfile.clamav`):

```bash
# Startup (with outside-Git chmod 600 env file and generated loopback TLS cert/key in PARIKSHA_STAGING_TLS_DIR)
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml up -d --build --wait

# Shutdown (preserves staging volumes)
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml down

# Full staging teardown (removes staging volumes only; never touches local dev PostgreSQL)
PARIKSHA_STAGING_ENV_FILE="$HOME/.config/pariksha/.env.staging" \
PARIKSHA_STAGING_TLS_DIR="$HOME/.config/pariksha/staging-tls" \
docker compose -p pariksha-staging --env-file "$HOME/.config/pariksha/.env.staging" \
  -f docker-compose.staging.yml down -v
```

- **Important**: Never run `db:seed:demo`, `dev:bootstrap-admin`, or `dev:reset-password` in production — all development scripts reject `NODE_ENV=production`.
- **HTTPS & Browser Compatibility**: Configure your edge reverse proxy (Caddy/NGINX/ALB) with TLS 1.2+, WebSocket proxying, and HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains`). `Permissions-Policy` on both [security.ts](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/apps/api/src/middleware/security.ts) and [nginx default.conf](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/docker/nginx/default.conf) preserves `camera=(self), display-capture=(self), fullscreen=(self)`.
