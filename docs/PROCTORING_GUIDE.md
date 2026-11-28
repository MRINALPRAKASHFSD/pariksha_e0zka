# Proctoring guide and verification checklist

## How proctoring works in Pariksha

1. **Policy inheritance and snapshotting**: `ProctoringPolicy` has a single institutional default row (`isInstitutionalDefault = true`, `examId = null`) and optional exam-level overrides. Editing a policy bumps its integer `version` and writes an `AuditLog` entry. Starting an attempt copies the resolved policy JSON, version, and `violationThreshold` onto the `ExamAttempt` row so rule changes mid-exam never affect students already taking the test.
2. **Single-use preflight handshakes**: Unless `allowUnproctoredDev` is enabled in a non-production environment, `POST /api/v1/student/exams/:examId/start` requires a `preflightToken` minted by `POST /api/v1/student/exams/:examId/preflight`. The token is stored as an HMAC-SHA256 hash using `CSRF_SECRET`, expires after 5 minutes, and is bound to `(studentId, examId, sessionId, policyVersion)`. Replaying a consumed token returns `409 PREFLIGHT_REPLAYED`.
3. **Client media and lockdown hooks**:
   - `useProctoringMedia` (`apps/web/src/hooks/useProctoringMedia.ts`) requests webcam and screen-share video tracks (`audio: false`), checks `displaySurface` against `allowedScreenSurface`, deduplicates `ended` events per stream ID, hands live streams in memory from the preflight screen to the attempt view, and stops all tracks on submit or unmount.
   - `useExamLockdown` (`apps/web/src/hooks/useExamLockdown.ts`) attaches and cleans up listeners safely under React StrictMode. It blocks copy, cut, paste, right-click, prompt text selection, and outside-input select-all according to policy while leaving normal typing inside subjective `<textarea>` fields untouched.
4. **Row-locked strike counter**: `processIntegrityEvent` (`apps/api/src/services/proctoringEngine.ts`) locks the attempt row with `SELECT ... FOR UPDATE`, ignores duplicate `clientEventId` retries, expires overdue attempts first (`TIMER_EXPIRED`), checks whether the rule is active, collapses overlapping signals within `dedupWindowSeconds`, and either logs a warning or calls `finalizeExamAttempt(..., VIOLATION_THRESHOLD)` when strikes hit `strikeThreshold`.
5. **Heartbeats and media pause recovery**: The exam page posts monotonic sequence numbers to `/heartbeat`. A background worker (`sweepMissingHeartbeats`) claims overdue active attempts with `FOR UPDATE OF a SKIP LOCKED` and records a single `HEARTBEAT_MISSED` event per outage. If webcam or screen sharing stops when `pauseOnMediaLoss` is enabled, the attempt enters `PAUSED`, answer autosaves return `409 ATTEMPT_PAUSED`, and the student must re-enable the missing stream and call `/resume` while the original `expiresAt` clock keeps running.

## Proctoring API endpoints (`/api/v1`)

### Admin proctoring (`ADMIN`)
- `GET /admin/proctoring/policies`
- `GET /admin/proctoring/default-policy`
- `PATCH /admin/proctoring/default-policy`
- `POST /admin/proctoring/default-policy/restore`
- `GET /admin/proctoring/exams/:examId/policy` and `GET /admin/exams/:examId/proctoring-policy`
- `PATCH /admin/proctoring/exams/:examId/policy` and `PATCH /admin/exams/:examId/proctoring-policy`
- `POST /admin/proctoring/exams/:examId/policy/reset` and `POST /admin/exams/:examId/proctoring-policy/reset`
- `GET /admin/proctoring/attempts`
- `GET /admin/proctoring/attempts/:attemptId/events`
- `GET /admin/proctoring/events`
- `GET /admin/proctoring/events/export`
- `POST /admin/exams/:examId/attempts/:attemptId/terminate`

### Teacher integrity review (`TEACHER`, assigned courses only)
- `GET /teacher/exams/:examId/integrity-events`
- `GET /teacher/exams/:examId/attempts/:attemptId/events`

### Student proctoring lifecycle (`STUDENT`, own attempts only)
- `GET /student/exams/:examId/preflight`
- `POST /student/exams/:examId/preflight`
- `POST /student/exams/:examId/start`
- `POST /student/attempts/:attemptId/integrity-events` (also `/student/exams/:examId/attempts/:attemptId/integrity-events`)
- `POST /student/attempts/:attemptId/heartbeat` (also `/student/exams/:examId/attempts/:attemptId/heartbeat`)
- `POST /student/attempts/:attemptId/resume` (also `/student/exams/:examId/attempts/:attemptId/resume`)

### Socket.IO events
- Client -> Server: `proctoring:join-attempt` (`{ attemptId }`), `proctoring:join-admin-monitor`
- Server -> Client (emitted after DB transaction commit): `proctoring:event`, `proctoring:warning`, `proctoring:attempt-paused`, `exam:attempt-finalized`

## Manual macOS Safari & Chrome physical verification checklist

Automated Playwright tests (`apps/web/e2e/phase5.spec.ts`, `phase5_1.spec.ts`, `phase5_2.spec.ts`) exercise permission denial, retry, surface validation, camera track interruption, pause/resume, and two-strike auto-submission using synthetic `HTMLCanvasElement.captureStream` and fullscreen mocks. Synthetic browser media tests are **not equivalent** to real hardware/OS permission prompts and compositor behavior.

Use the dedicated active regression exam **`CS405 [PHYSICAL VERIFICATION] Safari & Chrome Hardware Proctoring Suite`** (`maxAttempts: 6`, `violationThreshold: 2`, `allowedScreenSurface: MONITOR`, `allowUnproctoredDev: false`) on physical macOS **Safari** and **Chrome** to complete sign-off:

| # | Physical Check | Expected Behavior (Safari & Chrome) |
|---|---|---|
| 1 | **Camera & Screen Preflight** | OS prompts for real Camera & Screen Recording; selecting a single tab/window instead of full screen is rejected immediately when `MONITOR` is required. Network DevTools shows zero video/image blobs uploaded. |
| 2 | **Camera Interruption** | Revoking or physically disconnecting camera pauses the attempt (`PAUSED`), blocks answer autosave (`409 ATTEMPT_PAUSED`), and shows the recovery dialog without extending `expiresAt`. |
| 3 | **Screen Sharing Interruption** | Clicking the browser's native **Stop sharing** control pauses the attempt (`PAUSED`), increments strike count by 1 (within dedup rules), and blocks autosave until re-shared. |
| 4 | **Media Recovery** | Re-enabling the stopped camera/screen stream and clicking **Resume Examination** restores active status cleanly without resetting strikes or extending the deadline. |
| 5 | **Tab Switching & Fullscreen Exit** | Switching tabs (`Cmd+Tab` / new tab) or pressing `Esc` exits fullscreen, logs Strike 1 of 2 (`INTEGRITY WARNING`), pauses with fullscreen recovery modal; a second distinct violation past the 3s deduplication window triggers `AUTO_SUBMITTED` (`VIOLATION_THRESHOLD`). |
| 6 | **Clipboard Restriction** | Copy, cut, paste, right-click, and prompt selection are blocked outside answer inputs while normal typing inside the subjective `<textarea>` remains responsive. |
| 7 | **Automatic Submission & Receipt** | On Strike 2/2, previously autosaved answers are preserved intact and an immutable receipt (`PRK-YYYYMMDD-XXXXXXXX`) is shown and listed in attempt history. |
| 8 | **Camera & Screen Capture Cleanup** | Immediately after manual or automatic submission (or navigation away), all active `MediaStreamTrack`s stop and the green macOS menu-bar camera/screen-sharing indicators turn off. |

### Extension Detection Limitations & False-Positive Risks
Standard web browsers provide no API to enumerate installed extensions. Pariksha's DOM/script-URL heuristics (`chrome-extension://`, `moz-extension://`, injected overlays) can trigger false positives from accessibility readers, password managers, or grammar tools — therefore extension heuristics default to `AUDIT_ONLY` with `HEURISTIC` confidence and never automatically deduct strikes. See [SECURITY_LIMITATIONS.md](file:///Users/mrinalprakash/Library/Mobile%20Documents/com~apple~CloudDocs/parishka_eOzka/docs/SECURITY_LIMITATIONS.md) for the full threat-model boundary.
