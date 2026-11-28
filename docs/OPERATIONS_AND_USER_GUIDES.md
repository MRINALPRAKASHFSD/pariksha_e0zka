# Grading, Retakes, User Portals & Operations Guide

## 1. Grading Engine & Result Selection Policies

### Automatic Objective Grading
When an examination attempt reaches a terminal state (`SUBMITTED`, `AUTO_SUBMITTED`, or `EXPIRED`), `gradeAttemptObjectiveQuestions` evaluates all objective responses against the **frozen answer key snapshot** captured on the `ExamAttempt` row at start time (`answerKeySnapshotJson`):

- **`MULTIPLE_CHOICE` & `TRUE_FALSE`**: Exact option match awards full question marks; incorrect responses apply `negativeMarkingRate` when configured on the exam; unanswered items score `0`.
- **`MULTIPLE_SELECT`**: Supports full-mark exact matching or proportional `partialCreditEnabled` scoring based on correctly selected options minus incorrectly selected options (clamped cleanly according to policy).
- **Attempt Row Locking & Publication Isolation**: Automatic submission recalculates the student's `Result` record using `allowUpdatePublished: false` inside a transaction (`SELECT ... FOR UPDATE`). Subsequent retake auto-submissions cannot silently mutate an already-published `Result`, and newly finalized post-publication attempts do not auto-publish (`isPublished: false`).

### Teacher Subjective Evaluation & Revision History
- Instructors evaluate `SUBJECTIVE_SHORT` and `SUBJECTIVE_LONG` items via the Grading Workspace (`ExamGradingWorkspace`), assigning numeric marks (`0..maxMarks`) and optional qualitative feedback.
- Every subjective or manual override mutation acquires an attempt `FOR UPDATE` row lock, records `gradedById`, and appends an immutable `GradeRevision` audit row preserving previous marks, new marks, actor role, timestamp, and reason.
- **Academic & Proctoring Separation**: Integrity violation counts (`violationCount`, `IntegrityEvent`) are displayed separately for administrative review and never automatically alter academic `Grade` scores.

### Official Result Selection Across Multiple Attempts
When multiple finalized attempts exist for a student on an exam, `recalculateStudentExamResultInsideTx` computes the official `Result` strictly from policy (`Exam.resultSelectionPolicy`):
- `HIGHEST_SCORE`: Selects the finalized attempt with the maximum total score.
- `LATEST_ATTEMPT`: Selects the most recently submitted finalized attempt.
- `FIRST_ATTEMPT`: Selects the earliest finalized attempt.
- `AVERAGE_SCORE`: Computes the mean total score across all eligible finalized attempts while preserving every individual `ExamAttempt`, `ExamSubmission`, and `Grade` row untouched.

### Result Publication Safeguards
- Un-graded subjective questions block `POST .../results/publish` with HTTP `409 INCOMPLETE_SUBJECTIVE_GRADING`. Ordinary final publication requires all subjective items to be graded.
- Provisional release (`allowIncomplete: true`) is strictly restricted to institutional `ADMIN` accounts, requires a mandatory `provisionalReason` (minimum 8 characters), stamps `[PROVISIONAL RELEASE: ...]` into result remarks, and writes an explicit `RESULTS_PROVISIONALLY_PUBLISHED` audit log entry.
- Students see exam outcomes, scorecards, and marksheets on `/student/results` **only** when `Result.isPublished = true`. When `Exam.allowReview` is `false`, correct-answer keys remain omitted from student scorecard responses.

### Historical Grading Backfill Maintenance
When upgrading an environment that contains finalized attempts created prior to the Phase 6 grading engine, run the idempotent historical grading backfill maintenance command:
1. **Dry-run audit first (no database writes):**
   ```bash
   npm run db:backfill:grading -- --dry-run
   ```
   Review `inspectedAttempts`, `objectiveGradesCreated`, `resultsCreated`, `pendingSubjectiveItemsDetected`, and any `flaggedAttempts` (e.g., attempts missing frozen snapshots).
2. **Execute idempotent backfill once:**
   ```bash
   npm run db:backfill:grading
   ```
   - Evaluates missing objective grades strictly against frozen `answerKeySnapshotJson` and immutable `ExamSubmission.snapshotAnswersJson`.
   - Never overwrites existing grades, submission receipts, integrity logs, or published results, and never fabricates subjective marks.
   - Creates unpublished `Result` records (`isPublished: false`) with accurate `pendingSubjectiveCount` values and records a `HISTORICAL_GRADING_BACKFILL_RUN` audit event.
3. **Instructor grading & publication workflow:** Teachers open the finalized examination (`/teacher/exams/:id` -> **Grading & Results**), evaluate remaining pending subjective responses, and publish results so students can inspect scorecards and download `%PDF-1.4` marksheets on `/student/results`.

---

## 2. Retake Governance & Attempt History

- **Exam Defaults**: Each exam stores `maxAttempts`, `retakeCooldownMinutes`, and `practiceAfterExhaustion`.
- **Student Overrides**: Administrators authorize extra attempts or cooldown waivers on `/admin/exams/:id` through audited `StudentExamRetakeGrant` records.
- **Immutable History**: Every completed or terminated attempt generates a permanent `ExamSubmission` receipt (`PRK-YYYYMMDD-XXXXXXXX`) visible under `/student/exams/:examId/history`. Neither retakes nor result recalculation ever overwrite historical submissions or per-attempt grades.

---

## 3. Portal User Guides

### Administrator Portal (`/admin`)
- **System Overview & Operations (`/admin`, `/admin/users`, `/admin/audit-logs`, `/admin/system-health`)**: Monitor aggregate counts, create/deactivate accounts, reset passwords with forced rotation, inspect searchable institutional audit logs, and review authorized database/mailer/upload/worker diagnostics at `/admin/system-health`.
- **Courses & Enrollments (`/admin/courses`)**: Create courses, assign instructors, enroll individual students, or bulk-import rosters via CSV.
- **Examination Governance (`/admin/exams`)**: Review teacher drafts, approve or reject submissions, schedule active windows, configure retake policies and result selection rules, pause/cancel active exams, terminate active attempts, and grade or publish results when required.
- **Proctoring Control Center (`/admin/proctoring`)**: Manage institutional default and per-exam proctoring rules, monitor active attempts in real time via Socket.IO, inspect event timelines, and export formula-sanitized CSV logs.
- **Institutional Analytics (`/admin/analytics`)**: View completion rates, pass/fail ratios, average scores, and export multi-page `%PDF-1.4` summary reports and formula-safe CSV gradebooks.

### Teacher Portal (`/teacher`)
- **Courses & Assignments (`/teacher/courses`, `/teacher/assignments`)**: Review enrolled students, publish timed assignments with validated file-type policies, review uploaded student deliverables securely through `GET /api/v1/files/:fileId`, and publish assignment feedback.
- **Authoring Examinations (`/teacher/exams`, `/teacher/exams/:id`)**: Draft exams across 5 question types, reorder questions, bulk-import CSV/JSON templates, preview exams, and submit drafts for administrator approval.
- **Grading & Exam Analytics (`/teacher/exams/:id`)**: Evaluate finalized attempts inside **Grading & Results**, inspect per-question `GradeRevision` histories, publish official results once grading is complete, export gradebooks, and inspect question difficulty & score distribution charts.

### Student Portal (`/student`)
- **Coursework (`/student/courses`, `/student/assignments`)**: Browse enrolled courses, view assignments segmented into Overdue, Upcoming, Submitted, and Graded buckets, and upload verified deliverables.
- **Taking Proctored Examinations (`/student/exams`)**: Review remaining attempts and retake rules, complete the 7-step hardware/permission/fullscreen preflight check (`/student/exams/:examId/preflight`), answer questions with live server autosave, respond cleanly to media/fullscreen recovery modals, and retain permanent submission receipts (`/student/exams/:examId/history`).
- **Results & Marksheets (`/student/results`, `/student/results/:examId`)**: View published exam scores, track longitudinal performance trends, inspect question-level feedback (when review is permitted), and download `%PDF-1.4` official institutional marksheets.

---

## 4. Production Readiness Configuration Checklist

Before deploying outside local development (`NODE_ENV=production`):
1. Set cryptographically random 32+ byte values for `SESSION_SECRET` and `CSRF_SECRET` — the API rejects all `dev-only-*` defaults at startup in production.
2. Set `COOKIE_SECURE=true` behind HTTPS reverse proxy — `env.ts` blocks `COOKIE_SECURE=false` when `NODE_ENV=production`.
3. Configure `UPLOAD_DIR` outside web roots and set `MALWARE_SCAN_COMMAND` + `MALWARE_SCAN_REQUIRED=true` (fail-closed `503 MALWARE_SCANNER_UNAVAILABLE` if scanner binary is missing).
4. Ensure `allowUnproctoredDev` is disabled (`false`) on every exam; production runtime rejects unproctored approval and launch with `403 UNPROCTORED_FORBIDDEN_IN_PRODUCTION`.
5. Keep real `.env` secrets out of source control and cloud-synced directories (e.g., use OS secret manager or `/etc/pariksha/.env`).
