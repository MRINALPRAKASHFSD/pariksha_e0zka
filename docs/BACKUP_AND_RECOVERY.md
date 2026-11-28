# Backup, Recovery, Rollback & Incident Response Guide

## 1. Automated Backup Strategy

### PostgreSQL (`pariksha`)
- **Daily Encrypted Custom-Format Dump (`pg_dump -Fc`)** stored in off-host encrypted object storage (S3/GCS with KMS + Object Lock):
  ```bash
  umask 077
  pg_dump -Fc --no-owner --no-acl "$DATABASE_URL" -f "/var/backups/pariksha/pariksha-$(date -u +%Y%m%dT%H%M%SZ).dump"
  ```
- **Recommended RPO / RTO**: Enable continuous WAL archiving / cloud PITR (target **RPO <= 5 minutes**, **RTO <= 30 minutes**) before live institutional examinations.

### Persistent File Storage (`UPLOAD_DIR`)
- Mount `/var/lib/pariksha/uploads` (`pariksha_uploads` volume) on block storage with scheduled daily snapshots plus incremental sync to a private encrypted bucket (never public-read).
- File metadata (`storageKey`, `sha256`, `sizeBytes`) in PostgreSQL maps cleanly to UUID disk paths under `assignments/` and `submissions/`. Synchronize DB backup timing cleanly with storage snapshots so attachment rows and disk blobs remain consistent.

---

## 2. Recovery Verification Procedure

Never wait until an outage to validate backups. Verify every backup archive in an isolated staging database (`pariksha_restore_verify`):

```bash
# 1. Inspect archive table-of-contents
pg_restore --list pariksha-backup.dump | head -n 30

# 2. Restore cleanly into an isolated verification database
createdb pariksha_restore_verify
pg_restore --clean --if-exists --no-owner --no-acl -d pariksha_restore_verify pariksha-backup.dump

# 3. Confirm row counts and Prisma migration alignment
DATABASE_URL="postgresql://.../pariksha_restore_verify" npm run db:status -w @pariksha/api
```

### Measured Local Restoration Drill Evidence (Phase 8.1)
Executed end-to-end against isolated `pariksha_restore_verify` (never touching `pariksha` or `pariksha_test`):
- `pg_dump -Fc --no-owner --no-acl`: `315 ms` (`133,660 bytes`).
- `pg_restore --clean --if-exists --no-owner --no-acl`: `159 ms`.
- **100% Row, Constraint & Trigger Parity**: Users (`6`), Courses (`3`), Enrollments (`5`), Exams (`5`), ExamAttempts (`8`), ExamSubmissions (`8`), IntegrityEvents (`8`), Grades (`21`), Results (`5`, `0` published), AuditLogs (`104`), Constraints (`356`), Triggers (`8`).
- **Immutability Trigger Survival**: Direct `UPDATE "ExamSubmission"` against restored DB was rejected by `pariksha_prevent_submission_mutation()` (`ERROR: ExamSubmission records are immutable`).
- **Private Upload Storage Backup & Restore**: `tar -czf` / `tar -xzf` completed in `36 ms` with identical SHA-256 checksums across `assignments/` and `submissions/`.

---

## 3. Deployment Rollback Strategy

1. **Application Regression (No Schema Changes)**:
   - Re-deploy the previous immutable API and Web Docker image tags. Existing PostgreSQL rows, uploaded files, and active sessions remain intact.
2. **Failed or Problematic Prisma Migration**:
   - **Pre-migration rule**: Always snapshot PostgreSQL (`pg_dump -Fc`) immediately before executing `Dockerfile.migrator` in production.
   - **Never run destructive `prisma migrate reset`** on live databases. If a migration fails mid-deploy, inspect `_prisma_migrations`, roll back to the pre-deploy database snapshot or apply an explicit compensating SQL migration script, and verify with `prisma migrate status`.

---

## 4. Operational Monitoring & Incident Response Checklist

- **Liveness vs. Readiness**: Monitor `/api/v1/health/live` (process alive) separately from `/api/v1/health/ready` (PostgreSQL connectivity). Alert if `/health/ready` returns `503` for > 30s.
- **Disk & Scanner Health**: Alert when `/var/lib/pariksha/uploads` disk usage exceeds 80% or ClamAV `clamdscan --ping 1` fails (remember fail-closed uploads reject with HTTP `503 MALWARE_SCANNER_UNAVAILABLE` if ClamAV is down!).
- **Structured Logs & Redaction**: Forward JSON stdout logs from `pariksha-api` to centralized SIEM/log aggregation and configure external error reporting (e.g., Sentry DSN scoped strictly cleanly with `redactLogValue` scrubbing secrets/cookies/tokens).
- **Live Exam Disruption Response**:
  1. Check `/admin/system-health` (`ADMIN` only) for PostgreSQL latency, active session counts, and live exam attempts.
  2. Review `AuditLog` and `IntegrityEvent` logs — never manually edit finalized `ExamSubmission` or `ExamAnswer` rows (blocked by PostgreSQL triggers).
  3. Issue audited candidate retake grants (`POST /api/v1/admin/exams/:examId/retake-authorizations`) when verified institutional network or hardware outages affected an attempt.
