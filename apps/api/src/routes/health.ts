import { Router, type Response } from "express";
import type { ApiSuccessResponse, HealthCheckStatus } from "@pariksha/shared";
import { checkDatabaseHealth } from "../lib/prisma.js";

export const healthRouter = Router();

healthRouter.get("/live", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    success: true,
    data: {
      status: "ok",
      service: "pariksha-api",
      timestamp: new Date().toISOString(),
    },
    requestId: res.locals.requestId as string | undefined,
  });
});

async function handleReadinessProbe(res: Response) {
  res.setHeader("Cache-Control", "no-store");
  const database = await checkDatabaseHealth();
  const status: HealthCheckStatus = {
    status: database.connected ? "ok" : "degraded",
    service: "pariksha-api",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database,
  };

  const payload: ApiSuccessResponse<HealthCheckStatus> = {
    success: true,
    data: status,
    requestId: res.locals.requestId as string | undefined,
  };

  res.status(database.connected ? 200 : 503).json(payload);
}

healthRouter.get("/ready", async (_req, res) => {
  await handleReadinessProbe(res);
});

healthRouter.get("/", async (_req, res) => {
  await handleReadinessProbe(res);
});
