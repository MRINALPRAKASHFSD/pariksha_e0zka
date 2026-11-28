import { getEnv } from "../config/env.js";

const REDACT_KEY_RE = /(password|secret|token|cookie|authorization|csrf|session|hash|credential)/i;
const LEVEL_WEIGHT = { debug: 10, info: 20, warn: 30, error: 40 } as const;

type LogLevel = keyof typeof LEVEL_WEIGHT;

export function redactLogValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[MAX_DEPTH]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactLogValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = REDACT_KEY_RE.test(key) ? "[REDACTED]" : redactLogValue(val, depth + 1);
    }
    return out;
  }
  return String(value);
}

function shouldLog(level: LogLevel): boolean {
  let configured: LogLevel = "info";
  let isTest = process.env.NODE_ENV === "test";
  try {
    const env = getEnv();
    configured = env.LOG_LEVEL;
    isTest = env.NODE_ENV === "test";
  } catch {
    configured = "info";
  }
  if (isTest && level !== "error") {
    return false;
  }
  return LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[configured];
}

function emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (!shouldLog(level)) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: "pariksha-api",
    msg: message,
    ...(meta ? (redactLogValue(meta) as Record<string, unknown>) : {}),
  };
  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => emit("debug", message, meta),
  info: (message: string, meta?: Record<string, unknown>) => emit("info", message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => emit("warn", message, meta),
  error: (message: string, meta?: Record<string, unknown>) => emit("error", message, meta),
};
