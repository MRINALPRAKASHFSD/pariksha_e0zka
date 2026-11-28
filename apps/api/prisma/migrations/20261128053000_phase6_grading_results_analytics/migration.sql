-- Phase 6: Examination Grading, Result Calculation, Publication & Analytics
-- Additive schema changes preserving all existing attempts, submissions, answers, policies, and audit logs.

ALTER TABLE "Exam"
  ADD COLUMN "resultSelectionPolicy" VARCHAR(24) NOT NULL DEFAULT 'HIGHEST_SCORE',
  ADD COLUMN "partialCreditEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "negativeMarkingEnabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Exam"
  ADD CONSTRAINT "Exam_resultSelectionPolicy_check"
  CHECK ("resultSelectionPolicy" IN ('HIGHEST_SCORE', 'LATEST_ATTEMPT', 'FIRST_ATTEMPT', 'AVERAGE_SCORE'));

ALTER TABLE "Result"
  ADD COLUMN "selectionPolicy" VARCHAR(24) NOT NULL DEFAULT 'HIGHEST_SCORE',
  ADD COLUMN "autoGradedMarks" DECIMAL(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN "manualGradedMarks" DECIMAL(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN "pendingSubjectiveCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE "GradeRevision" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "gradeId" UUID NOT NULL,
  "attemptId" UUID NOT NULL,
  "questionId" UUID NOT NULL,
  "editorId" UUID,
  "previousMarks" DECIMAL(6,2),
  "newMarks" DECIMAL(6,2) NOT NULL,
  "previousFeedback" TEXT,
  "newFeedback" TEXT,
  "isAutoGraded" BOOLEAN NOT NULL DEFAULT false,
  "reason" VARCHAR(500) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GradeRevision_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GradeRevision_gradeId_createdAt_idx"
  ON "GradeRevision"("gradeId", "createdAt");

CREATE INDEX "GradeRevision_attemptId_questionId_createdAt_idx"
  ON "GradeRevision"("attemptId", "questionId", "createdAt");

ALTER TABLE "GradeRevision"
  ADD CONSTRAINT "GradeRevision_gradeId_fkey"
  FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GradeRevision"
  ADD CONSTRAINT "GradeRevision_editorId_fkey"
  FOREIGN KEY ("editorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
