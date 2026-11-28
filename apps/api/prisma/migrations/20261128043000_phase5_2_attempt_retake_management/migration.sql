-- Phase 5.2: Examination Attempt Management, Retake Restrictions and Submission History
-- Additive schema changes preserving all existing attempts, answers, receipts, integrity logs, and policies.

ALTER TABLE "Exam"
  ADD COLUMN "isPracticeExam" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "allowRetakeAfterManualSubmit" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "allowRetakeAfterExpiration" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "allowRetakeAfterViolation" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "allowRetakeAfterTermination" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "requireAdminRetakeAuthorization" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "retakeCooldownMinutes" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Exam"
  ADD CONSTRAINT "Exam_retakeCooldownMinutes_check"
  CHECK ("retakeCooldownMinutes" >= 0 AND "retakeCooldownMinutes" <= 10080);

-- Preserve intentional multi-attempt behavior on pre-existing multi-attempt exams without
-- enabling retakes after violation-based automatic submission on strict proctored exams.
UPDATE "Exam"
SET
  "allowRetakeAfterManualSubmit" = true,
  "allowRetakeAfterExpiration" = true,
  "isPracticeExam" = CASE
    WHEN "allowUnproctoredDev" = true OR "title" ILIKE '%[DEV REGRESSION]%' OR "title" ILIKE '%Practice%' THEN true
    ELSE false
  END,
  "allowRetakeAfterViolation" = CASE
    WHEN "title" ILIKE '%[DEV REGRESSION]%' THEN true
    ELSE false
  END
WHERE "maxAttempts" > 1;

CREATE TABLE "ExamRetakeAuthorization" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "examId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "authorizedById" UUID NOT NULL,
  "revokedById" UUID,
  "reason" TEXT NOT NULL,
  "revokeReason" TEXT,
  "permittedAttempts" INTEGER NOT NULL DEFAULT 1,
  "consumedAttempts" INTEGER NOT NULL DEFAULT 0,
  "bypassCooldown" BOOLEAN NOT NULL DEFAULT true,
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "lastConsumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ExamRetakeAuthorization_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExamRetakeAuthorization_permittedAttempts_check"
    CHECK ("permittedAttempts" >= 1 AND "permittedAttempts" <= 10),
  CONSTRAINT "ExamRetakeAuthorization_consumedAttempts_check"
    CHECK ("consumedAttempts" >= 0 AND "consumedAttempts" <= "permittedAttempts")
);

CREATE TABLE "ExamRetakeReviewRequest" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "examId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "requestedById" UUID NOT NULL,
  "resolvedById" UUID,
  "reason" TEXT NOT NULL,
  "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  "resolutionNote" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ExamRetakeReviewRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExamRetakeReviewRequest_status_check"
    CHECK ("status" IN ('PENDING', 'APPROVED', 'DISMISSED'))
);

ALTER TABLE "ExamAttempt"
  ADD COLUMN "retakeAuthorizationId" UUID;

CREATE INDEX "ExamRetakeAuthorization_examId_studentId_revokedAt_expiresA_idx"
  ON "ExamRetakeAuthorization"("examId", "studentId", "revokedAt", "expiresAt");

CREATE INDEX "ExamRetakeAuthorization_studentId_createdAt_idx"
  ON "ExamRetakeAuthorization"("studentId", "createdAt");

CREATE INDEX "ExamRetakeAuthorization_authorizedById_createdAt_idx"
  ON "ExamRetakeAuthorization"("authorizedById", "createdAt");

CREATE INDEX "ExamRetakeReviewRequest_examId_status_createdAt_idx"
  ON "ExamRetakeReviewRequest"("examId", "status", "createdAt");

CREATE INDEX "ExamRetakeReviewRequest_examId_studentId_idx"
  ON "ExamRetakeReviewRequest"("examId", "studentId");

ALTER TABLE "ExamRetakeAuthorization"
  ADD CONSTRAINT "ExamRetakeAuthorization_examId_fkey"
  FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExamRetakeAuthorization"
  ADD CONSTRAINT "ExamRetakeAuthorization_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExamRetakeAuthorization"
  ADD CONSTRAINT "ExamRetakeAuthorization_authorizedById_fkey"
  FOREIGN KEY ("authorizedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ExamRetakeAuthorization"
  ADD CONSTRAINT "ExamRetakeAuthorization_revokedById_fkey"
  FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ExamRetakeReviewRequest"
  ADD CONSTRAINT "ExamRetakeReviewRequest_examId_fkey"
  FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExamRetakeReviewRequest"
  ADD CONSTRAINT "ExamRetakeReviewRequest_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExamRetakeReviewRequest"
  ADD CONSTRAINT "ExamRetakeReviewRequest_requestedById_fkey"
  FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ExamRetakeReviewRequest"
  ADD CONSTRAINT "ExamRetakeReviewRequest_resolvedById_fkey"
  FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ExamAttempt"
  ADD CONSTRAINT "ExamAttempt_retakeAuthorizationId_fkey"
  FOREIGN KEY ("retakeAuthorizationId") REFERENCES "ExamRetakeAuthorization"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
