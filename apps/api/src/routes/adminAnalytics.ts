import { Router, type Response } from "express";
import {
  BROWSER_SECURITY_LIMITATIONS,
  DEFAULT_PROCTORING_POLICY,
  type AdminSystemHealthDto,
  type ApiSuccessResponse,
} from "@pariksha/shared";
import { getEnv } from "../config/env.js";
import { checkDatabaseHealth, getPrismaClient } from "../lib/prisma.js";
import { requireAuth, requireCsrf, requireRoles } from "../middleware/auth.js";
import { badRequest } from "../lib/errors.js";
import { isValidUuid } from "../services/examSerialization.js";
import {
  backfillHistoricalExamGrading,
  getAdminInstitutionalAnalytics,
} from "../services/examGrading.js";

function sendSuccess<T>(res: Response, data: T, status = 200): void {
  res.setHeader("Cache-Control", "no-store, private, must-revalidate");
  const payload: ApiSuccessResponse<T> = {
    success: true,
    data,
    requestId: res.locals.requestId as string | undefined,
  };
  res.status(status).json(payload);
}

export function createAdminAnalyticsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireRoles("ADMIN"));

  router.get("/", async (_req, res, next) => {
    try {
      const analytics = await getAdminInstitutionalAnalytics();
      sendSuccess(res, analytics);
    } catch (error) {
      next(error);
    }
  });

  router.get("/system-health", async (_req, res, next) => {
    try {
      const env = getEnv();
      const prisma = getPrismaClient();
      const now = new Date();
      const [database, activeSessionsCount, activeExamAttemptsCount] = await Promise.all([
        checkDatabaseHealth(),
        prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: now } } }),
        prisma.examAttempt.count({ where: { status: { in: ["IN_PROGRESS", "PAUSED"] } } }),
      ]);

      const dto: AdminSystemHealthDto = {
        status: database.connected ? "ok" : "degraded",
        service: "pariksha-api",
        timestamp: now.toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        nodeEnv: env.NODE_ENV,
        database,
        activeSessionsCount,
        activeExamAttemptsCount,
        malwareScannerConfigured: Boolean(env.MALWARE_SCAN_COMMAND?.trim()),
        malwareScannerRequired: env.MALWARE_SCAN_REQUIRED,
        cookieSecure: env.COOKIE_SECURE,
        defaultPolicy: DEFAULT_PROCTORING_POLICY,
        browserSecurityLimitations: BROWSER_SECURITY_LIMITATIONS,
      };
      sendSuccess(res, dto);
    } catch (error) {
      next(error);
    }
  });

  router.post("/backfill-grading", requireCsrf, async (req, res, next) => {
    try {
      const user = req.auth!.user;
      const body = (req.body ?? {}) as { dryRun?: unknown; examId?: unknown };
      const dryRun = body.dryRun === true;
      const examId = typeof body.examId === "string" && body.examId.trim() ? body.examId.trim() : undefined;
      if (examId && !isValidUuid(examId)) {
        throw badRequest("Invalid examination identifier", "INVALID_ID");
      }

      const report = await backfillHistoricalExamGrading({
        dryRun,
        examId,
        actorId: user.id,
        actorRole: user.role,
        ipAddress: req.ip,
        userAgent: req.get("user-agent") ?? null,
      });
      sendSuccess(res, report);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
