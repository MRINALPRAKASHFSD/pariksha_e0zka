import "../config/env.js";
import fs from "node:fs";
import readline from "node:readline";
import { AuditAction, DEFAULT_PROCTORING_POLICY } from "@pariksha/shared";
import { writeAuditLog } from "../lib/audit.js";
import { hashPassword } from "../lib/crypto.js";
import { disconnectPrisma, getPrismaClient } from "../lib/prisma.js";

export function validateProductionAdminPassword(password: string): void {
  if (password.length < 12) {
    throw new Error("Production administrator password must be at least 12 characters long.");
  }
  if (!/[A-Z]/.test(password)) {
    throw new Error("Production administrator password must contain at least one uppercase letter.");
  }
  if (!/[a-z]/.test(password)) {
    throw new Error("Production administrator password must contain at least one lowercase letter.");
  }
  if (!/\d/.test(password)) {
    throw new Error("Production administrator password must contain at least one digit.");
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    throw new Error("Production administrator password must contain at least one symbol.");
  }
}

async function promptHiddenPassword(label: string): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error(
      "Interactive password entry requires a TTY, or supply BOOTSTRAP_ADMIN_PASSWORD_FILE / BOOTSTRAP_ADMIN_PASSWORD.",
    );
  }
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    const mutable = rl as unknown as {
      stdoutMuted?: boolean;
      _writeToOutput?: (str: string) => void;
    };
    mutable.stdoutMuted = true;
    mutable._writeToOutput = (stringToWrite: string) => {
      if (!mutable.stdoutMuted) {
        process.stdout.write(stringToWrite);
      }
    };
    process.stdout.write(label);
    rl.question("", (answer) => {
      process.stdout.write("\n");
      rl.close();
      resolve(answer);
    });
    rl.on("SIGINT", () => {
      process.stdout.write("\n");
      rl.close();
      reject(new Error("Password prompt cancelled."));
    });
  });
}

export function parseBootstrapCliArgs(argv: string[]) {
  let email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim() ?? "";
  let name = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || "Pariksha Institutional Administrator";
  let passwordFile = process.env.BOOTSTRAP_ADMIN_PASSWORD_FILE?.trim() ?? "";
  let allowAdditional = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--email" && argv[i + 1]) {
      email = argv[++i]!.trim();
    } else if (arg === "--name" && argv[i + 1]) {
      name = argv[++i]!.trim();
    } else if (arg === "--password-file" && argv[i + 1]) {
      passwordFile = argv[++i]!.trim();
    } else if (arg === "--allow-additional") {
      allowAdditional = true;
    }
  }

  return { email, name, passwordFile, allowAdditional };
}

export async function bootstrapProductionAdmin(options: {
  email: string;
  fullName: string;
  password?: string;
  allowAdditional?: boolean;
}) {
  const normalizedEmail = options.email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("A valid administrator email address is required (--email or BOOTSTRAP_ADMIN_EMAIL).");
  }

  const prisma = getPrismaClient();

  const existingByEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existingByEmail) {
    if (existingByEmail.role !== "ADMIN") {
      throw new Error(
        `Account ${normalizedEmail} already exists with role ${existingByEmail.role}; refusing to overwrite or promote.`,
      );
    }
    return {
      status: "ALREADY_EXISTS" as const,
      email: existingByEmail.email,
      userId: existingByEmail.id,
    };
  }

  const existingAdminCount = await prisma.user.count({ where: { role: "ADMIN" } });
  if (existingAdminCount > 0 && !options.allowAdditional) {
    throw new Error(
      `An institutional administrator already exists (${existingAdminCount}). Pass --allow-additional only when intentionally adding another administrator.`,
    );
  }

  const rawPassword = options.password ?? (await promptHiddenPassword("Enter production administrator password: "));
  validateProductionAdminPassword(rawPassword);

  const passwordHash = await hashPassword(rawPassword);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: normalizedEmail,
        fullName: options.fullName.trim() || "Pariksha Institutional Administrator",
        passwordHash,
        role: "ADMIN",
        status: "ACTIVE",
        mustChangePassword: false,
      },
    });

    const existingPolicy = await tx.proctoringPolicy.findFirst({
      where: { isInstitutionalDefault: true, examId: null },
    });
    if (!existingPolicy) {
      await tx.proctoringPolicy.create({
        data: {
          isInstitutionalDefault: true,
          updatedById: user.id,
          ...DEFAULT_PROCTORING_POLICY,
        },
      });
    }

    await writeAuditLog(
      {
        actorId: user.id,
        actorRole: "ADMIN",
        action: AuditAction.USER_CREATED,
        entityType: "User",
        entityId: user.id,
        metadata: {
          bootstrap: true,
          environment: process.env.NODE_ENV ?? "unknown",
          role: "ADMIN",
        },
      },
      tx,
    );

    return user;
  });

  return {
    status: "CREATED" as const,
    email: created.email,
    userId: created.id,
  };
}

export async function runBootstrapProductionAdminCli(argv: string[]): Promise<void> {
  const args = parseBootstrapCliArgs(argv);
  let password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (args.passwordFile) {
    password = fs.readFileSync(args.passwordFile, "utf8").trimEnd();
  }

  try {
    const res = await bootstrapProductionAdmin({
      email: args.email,
      fullName: args.name,
      password,
      allowAdditional: args.allowAdditional,
    });
    if (res.status === "ALREADY_EXISTS") {
      console.log(`[pariksha] Administrator ${res.email} already exists; no credentials changed.`);
    } else {
      console.log(`[pariksha] Production administrator provisioned (${res.email}).`);
    }
  } catch (err) {
    console.error("[pariksha] Production bootstrap failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await disconnectPrisma();
  }
}

const isEntrypoint = process.argv[1]?.includes("bootstrapProdAdmin");
if (isEntrypoint) {
  void runBootstrapProductionAdminCli(process.argv.slice(2));
}
