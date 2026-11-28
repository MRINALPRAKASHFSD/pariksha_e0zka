import "../src/config/env.js";
import crypto from "node:crypto";
import path from "node:path";
import readline from "node:readline";
import { pathToFileURL } from "node:url";
import {
  AuditAction,
  DEFAULT_PROCTORING_POLICY,
  loginSchema,
  strongPasswordSchema,
} from "@pariksha/shared";
import { getEnv } from "../src/config/env.js";
import { writeAuditLog } from "../src/lib/audit.js";
import { hashPassword } from "../src/lib/crypto.js";
import { disconnectPrisma, getPrismaClient } from "../src/lib/prisma.js";

type CliCommand = "list" | "reset-password" | "bootstrap-admin";

interface ParsedCliOptions {
  command: CliCommand;
  email?: string;
  fullName?: string;
  provisionOnly: boolean;
}

const FORBIDDEN_SECRET_FLAGS = new Set([
  "--password",
  "-p",
  "--pass",
  "--new-password",
  "--secret",
]);

export function assertNoSecretCliArgs(argv: readonly string[]): void {
  for (const arg of argv) {
    const flagName = arg.split("=")[0]?.trim().toLowerCase() ?? "";
    if (FORBIDDEN_SECRET_FLAGS.has(flagName)) {
      throw new Error(
        "Security policy violation: never pass passwords on the command line (arguments are saved in shell history and visible in process listings). Run the command without password flags and type the password at the hidden prompt.",
      );
    }
  }
}

export function assertDevelopmentEnvironment(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to run development account CLI when NODE_ENV=production.",
    );
  }
  const env = getEnv();
  if (env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to run development account CLI when NODE_ENV=production.",
    );
  }
  const parsedDb = new URL(env.DATABASE_URL);
  const dbName = parsedDb.pathname.replace(/^\//, "");
  if (/prod/i.test(dbName)) {
    throw new Error(
      `Refusing to run development account CLI against production-named database "${dbName}".`,
    );
  }
  const host = parsedDb.hostname.toLowerCase();
  const isLocalHost = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (!isLocalHost && process.env.PARIKSHA_ALLOW_REMOTE_DEV_DB !== "true") {
    throw new Error(
      `Refusing to run development account CLI against remote database host "${host}".`,
    );
  }
}

export function parseCliArgs(argv: readonly string[]): ParsedCliOptions {
  assertNoSecretCliArgs(argv);

  const rawCommand = argv[0]?.trim();
  if (
    rawCommand !== "list" &&
    rawCommand !== "reset-password" &&
    rawCommand !== "bootstrap-admin"
  ) {
    throw new Error(
      'Usage: dev-account-cli <list | reset-password | bootstrap-admin> [--email <email>] [--name "<Full Name>"]',
    );
  }

  let email: string | undefined;
  let fullName: string | undefined;
  let provisionOnly = false;

  for (let i = 1; i < argv.length; i += 1) {
    const token = argv[i]!;
    if (token === "--email") {
      email = argv[i + 1];
      i += 1;
    } else if (token.startsWith("--email=")) {
      email = token.slice("--email=".length);
    } else if (token === "--name") {
      fullName = argv[i + 1];
      i += 1;
    } else if (token.startsWith("--name=")) {
      fullName = token.slice("--name=".length);
    } else if (token === "--provision-only") {
      provisionOnly = true;
    } else if (!token.startsWith("-") && !email && token.includes("@")) {
      email = token;
    } else {
      throw new Error(`Unknown option: ${token}`);
    }
  }

  return {
    command: rawCommand,
    email: email?.trim(),
    fullName: fullName?.trim(),
    provisionOnly,
  };
}

let nonInteractiveLines: string[] | null = null;

async function readNextPipedLine(): Promise<string> {
  if (nonInteractiveLines === null) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    const raw = Buffer.concat(chunks).toString("utf8").replace(/\r\n/g, "\n");
    nonInteractiveLines = raw.split("\n");
    if (nonInteractiveLines.at(-1) === "") {
      nonInteractiveLines.pop();
    }
  }
  const next = nonInteractiveLines.shift();
  if (next === undefined) {
    throw new Error("Expected additional input line on stdin.");
  }
  return next;
}

async function promptVisibleLine(promptText: string, defaultValue?: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const line = (await readNextPipedLine()).trim();
    return line || defaultValue || "";
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stderr,
    terminal: true,
  });

  try {
    const suffix = defaultValue ? ` [${defaultValue}]` : "";
    const answer = await new Promise<string>((resolve) => {
      rl.question(`${promptText}${suffix}: `, (val) => resolve(val.trim()));
    });
    return answer || defaultValue || "";
  } finally {
    rl.close();
  }
}

/**
 * Reads a password from an interactive TTY with raw mode enabled so zero
 * characters or length-revealing placeholders are echoed to the terminal.
 * Falls back to buffered stdin lines when invoked via local pipe in automated tests.
 */
async function promptHiddenPassword(promptText: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return readNextPipedLine();
  }

  process.stderr.write(`${promptText}: `);
  const wasRaw = Boolean(process.stdin.isRaw);
  process.stdin.setRawMode(true);
  process.stdin.resume();

  return new Promise<string>((resolve, reject) => {
    let value = "";

    const cleanup = () => {
      process.stdin.removeListener("data", onData);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(wasRaw);
      }
      process.stdin.pause();
    };

    const onData = (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      for (const ch of text) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stderr.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003" || ch === "\u0004") {
          cleanup();
          process.stderr.write("\n");
          reject(new Error("Password prompt cancelled by user."));
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (ch >= " ") {
          value += ch;
        }
      }
    };

    process.stdin.on("data", onData);
  });
}

async function promptConfirmedStrongPassword(label: string): Promise<string> {
  const first = await promptHiddenPassword(label);
  const validated = strongPasswordSchema.safeParse(first);
  if (!validated.success) {
    const reason = validated.error.issues.map((i) => i.message).join("; ");
    throw new Error(`Password rejected: ${reason}`);
  }

  const confirm = await promptHiddenPassword(`Confirm ${label.toLowerCase()}`);
  if (first !== confirm) {
    throw new Error("Passwords did not match. No changes were made.");
  }

  return validated.data;
}

function normalizeAndValidateEmail(rawEmail: string): string {
  const emailCheck = loginSchema.shape.email.safeParse(rawEmail);
  if (!emailCheck.success) {
    throw new Error(`Invalid email address: "${rawEmail}"`);
  }
  return emailCheck.data;
}

async function runListUsers(): Promise<void> {
  const prisma = getPrismaClient();
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      status: true,
      mustChangePassword: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: [{ role: "asc" }, { email: "asc" }],
  });

  if (users.length === 0) {
    console.log("No User records found in development database.");
    return;
  }

  console.table(
    users.map((u) => ({
      email: u.email,
      role: u.role,
      status: u.status,
      mustChangePassword: u.mustChangePassword,
      fullName: u.fullName,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : "never",
    })),
  );
}

async function runResetPassword(opts: ParsedCliOptions): Promise<void> {
  const prisma = getPrismaClient();
  const rawEmail = opts.email ?? (await promptVisibleLine("Account email to reset"));
  const email = normalizeAndValidateEmail(rawEmail);

  const existing = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      status: true,
    },
  });

  if (!existing) {
    throw new Error(
      `No account found for "${email}". Run "npm run dev:users" to inspect existing accounts or "npm run dev:bootstrap-admin" to register an administrator.`,
    );
  }

  console.error(
    `Resetting password for ${existing.email} (${existing.role}, status=${existing.status}). Input is hidden and not saved to shell history.`,
  );

  const newPassword = await promptConfirmedStrongPassword("New password");
  const passwordHash = await hashPassword(newPassword);
  const now = new Date();

  const revokedCount = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existing.id },
      data: {
        passwordHash,
        status: "ACTIVE",
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
        temporaryPasswordUsedAt: null,
      },
    });

    const revoked = await tx.session.updateMany({
      where: { userId: existing.id, revokedAt: null },
      data: { revokedAt: now },
    });

    await writeAuditLog(
      {
        actorId: existing.id,
        actorRole: existing.role,
        action: AuditAction.USER_PASSWORD_RESET,
        entityType: "User",
        entityId: existing.id,
        metadata: {
          source: "dev-account-cli",
          sessionsRevoked: revoked.count,
          mustChangePasswordCleared: true,
        },
      },
      tx,
    );

    return revoked.count;
  });

  console.log(
    `Password updated for ${existing.email} (role=${existing.role}, status=ACTIVE, revokedSessions=${revokedCount}).`,
  );
}

async function runBootstrapAdmin(opts: ParsedCliOptions): Promise<void> {
  const prisma = getPrismaClient();
  const rawEmail =
    opts.email ?? (await promptVisibleLine("Administrator email", "eozka.hq@gmail.com"));
  const email = normalizeAndValidateEmail(rawEmail);

  const existing = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      status: true,
    },
  });

  const defaultName = existing?.fullName ?? "EOZKA Administrator";
  const fullName =
    opts.fullName ??
    (opts.provisionOnly
      ? defaultName
      : await promptVisibleLine("Administrator full name", defaultName));

  if (fullName.trim().length < 2 || fullName.trim().length > 120) {
    throw new Error("Full name must be between 2 and 120 characters.");
  }

  let passwordHash: string | undefined;
  if (!opts.provisionOnly) {
    console.error(
      `Configuring administrator account ${email}. Password input is hidden and never saved in shell history.`,
    );
    const chosenPassword = await promptConfirmedStrongPassword("Administrator password");
    passwordHash = await hashPassword(chosenPassword);
  } else if (!existing) {
    // Unusable random cryptographic placeholder until the developer sets their chosen password interactively
    const randomEntropy = `${crypto.randomBytes(32).toString("base64url")}Aa1`;
    passwordHash = await hashPassword(randomEntropy);
  }

  const now = new Date();
  const outcome = await prisma.$transaction(async (tx) => {
    let adminId: string;
    let created = false;
    let revokedCount = 0;

    if (!existing) {
      const createdAdmin = await tx.user.create({
        data: {
          email,
          fullName: fullName.trim(),
          passwordHash: passwordHash!,
          role: "ADMIN",
          status: "ACTIVE",
          mustChangePassword: false,
        },
        select: { id: true },
      });
      adminId = createdAdmin.id;
      created = true;
    } else {
      await tx.user.update({
        where: { id: existing.id },
        data: {
          fullName: fullName.trim(),
          role: "ADMIN",
          status: "ACTIVE",
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
          temporaryPasswordUsedAt: null,
          ...(passwordHash ? { passwordHash } : {}),
        },
      });
      adminId = existing.id;
      if (passwordHash) {
        const revoked = await tx.session.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: now },
        });
        revokedCount = revoked.count;
      }
    }

    const defaultPolicy = await tx.proctoringPolicy.findFirst({
      where: { isInstitutionalDefault: true, examId: null },
      select: { id: true },
    });
    if (!defaultPolicy) {
      await tx.proctoringPolicy.create({
        data: {
          isInstitutionalDefault: true,
          updatedById: adminId,
          ...DEFAULT_PROCTORING_POLICY,
        },
      });
    }

    await writeAuditLog(
      {
        actorId: adminId,
        actorRole: "ADMIN",
        action: created ? AuditAction.USER_CREATED : AuditAction.USER_UPDATED,
        entityType: "User",
        entityId: adminId,
        metadata: {
          source: "dev-bootstrap-admin-cli",
          role: "ADMIN",
          provisionOnly: opts.provisionOnly,
          sessionsRevoked: revokedCount,
        },
      },
      tx,
    );

    return { created, revokedCount };
  });

  console.log(
    `Administrator ${outcome.created ? "registered" : "updated"}: ${email} (role=ADMIN, status=ACTIVE${opts.provisionOnly ? ", run npm run dev:reset-password to set your interactive password" : `, revokedSessions=${outcome.revokedCount}`}).`,
  );
}

async function main(): Promise<void> {
  assertDevelopmentEnvironment();
  const opts = parseCliArgs(process.argv.slice(2));

  if (opts.command === "list") {
    await runListUsers();
    return;
  }
  if (opts.command === "reset-password") {
    await runResetPassword(opts);
    return;
  }
  await runBootstrapAdmin(opts);
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1]!)).href === import.meta.url;

if (isDirectExecution) {
  main()
    .catch((err) => {
      console.error("[dev-account-cli]", err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectPrisma();
    });
}
