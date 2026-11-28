import crypto from "node:crypto";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { NextFunction, Request, Response } from "express";
import { getEnv } from "../config/env.js";
import { logger } from "../lib/logger.js";

export function parseAllowedCorsOrigins(): string[] {
  const env = getEnv();
  const extra = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set([env.CLIENT_ORIGIN, ...extra]));
}

export function requestIdMiddleware(_req: Request, res: Response, next: NextFunction): void {
  const requestId = crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}

export function permissionsPolicyMiddleware() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    // Preserve explicit same-origin access for required browser proctoring APIs
    res.setHeader(
      "Permissions-Policy",
      "camera=(self), display-capture=(self), fullscreen=(self), microphone=()",
    );
    next();
  };
}

export function httpRequestLoggerMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const start = performance.now();
    res.on("finish", () => {
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      const cleanPath = req.originalUrl.split("?")[0] ?? req.path;
      logger.info("http_request", {
        requestId: res.locals.requestId as string | undefined,
        method: req.method,
        path: cleanPath,
        status: res.statusCode,
        durationMs,
      });
    });
    next();
  };
}

export function createHelmetMiddleware() {
  const env = getEnv();
  const origins = parseAllowedCorsOrigins();
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'", ...origins],
        mediaSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: env.NODE_ENV === "production",
  });
}

export function createCorsMiddleware() {
  const origins = parseAllowedCorsOrigins();
  return cors({
    origin: origins.length === 1 ? origins[0] : origins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token", "X-Request-Id"],
  });
}

export function createApiRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests, please try again later.",
      },
    },
  });
}

export function createAuthRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    max: env.AUTH_RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many authentication attempts. Please wait before trying again.",
      },
    },
  });
}

export function createUploadRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.UPLOAD_RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "UPLOAD_RATE_LIMIT_EXCEEDED",
        message: "Too many file upload requests. Please wait before uploading again.",
      },
    },
  });
}
