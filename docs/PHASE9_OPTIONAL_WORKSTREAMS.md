# Optional backend workstreams for notifications and preferences

Phase 9 keeps the existing backend API contracts, RBAC guards, and 9 PostgreSQL migrations unchanged so UI and accessibility work does not alter verified server behavior.

## Current in-app notification design

`apps/web/src/components/NotificationCenter.tsx` builds role-scoped notifications directly from existing authenticated endpoints:

- Administrators query `GET /api/v1/admin/exams?status=PENDING_APPROVAL` and `GET /api/v1/admin/proctoring/events?severity=CRITICAL`.
- Teachers query `GET /api/v1/teacher/dashboard`, `GET /api/v1/teacher/exams/analytics` (pending subjective grading counts), and `GET /api/v1/teacher/exams` (approved or returned drafts).
- Students query `GET /api/v1/student/exams` (open exam windows and `RETAKE_AUTHORIZED` grants), `GET /api/v1/student/dashboard` (unsubmitted upcoming deadlines), and `GET /api/v1/student/results` (published scorecards).

Read and unread state lives only in React session memory (`Set<string>`, cleared on sign-out or user change). No academic IDs, counts, or titles are written to `localStorage` or `sessionStorage`, and the notification bell is unmounted on active or paused examination routes.

## Future cross-device notification persistence

If a deployment needs read/unread state synced across browsers or devices, ship that in a dedicated backend pull request:

1. Add a `UserNotificationReceipt` model in Prisma with `id` (`UUID`), `userId` (`UUID` foreign key to `User.id` with `ON DELETE CASCADE`), `notificationKey` (`VARCHAR(160)`), `readAt` (`TIMESTAMPTZ`), and a unique index on `(userId, notificationKey)`.
2. Expose `GET /api/v1/notifications` to return role-filtered items joined with `UserNotificationReceipt`, plus a CSRF-protected `POST /api/v1/notifications/read` route to record `readAt` for owned keys.
3. Enforce strict user ownership (`req.auth.user.id`), suppress Socket.IO notification events for sockets currently joined to an active exam attempt room, and exclude unpublished grades or unauthorized courses.

## Future server-synced appearance preferences

Visual preferences (`themeMode`, `density`, `reducedMotion`, `sidebarCollapsed`, and `dismissedGuides`) currently persist locally under `pariksha.ui.preferences` when explicitly changed outside an exam. To sync those settings across workstations without browser storage, add a nullable `uiPreferencesJson` column validated by Zod on `PATCH /api/v1/users/me/preferences` behind `requireAuth` and `requireCsrf`.
