import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

describe("Phase 8.1 Release Acceptance & Container Hardening Guards", () => {
  it("keeps Prisma CLI devOptional advisories out of Dockerfile.api and configures ClamAV TCP client", () => {
    const dockerfileApi = fs.readFileSync(path.join(repoRoot, "Dockerfile.api"), "utf8");
    expect(dockerfileApi).toContain("--omit=dev --omit=optional");
    expect(dockerfileApi).toContain("--workspace=@pariksha/api");
    expect(dockerfileApi).not.toContain("/app/node_modules/@prisma ./node_modules/@prisma");
    expect(dockerfileApi).toContain("/app/node_modules/.prisma ./node_modules/.prisma");
    expect(dockerfileApi).toContain("docker/clamav/clamd-client.conf /etc/clamav/pariksha-clamd.conf");
    expect(dockerfileApi).toContain("CLAMD_CONFIG_FILE=/etc/clamav/pariksha-clamd.conf");

    const clamdClient = fs.readFileSync(path.join(repoRoot, "docker/clamav/clamd-client.conf"), "utf8");
    expect(clamdClient).toContain("TCPSocket 3310");
    expect(clamdClient).toContain("TCPAddr clamav");

    const scanScript = fs.readFileSync(path.join(repoRoot, "docker/clamav/scan-upload.sh"), "utf8");
    expect(scanScript).toContain('--config-file="$CONFIG_FILE"');
    expect(scanScript).toContain("--stream");
  });

  it("pre-warms Prisma engine binaries in Dockerfile.migrator before dropping to USER node", () => {
    const dockerfileMigrator = fs.readFileSync(path.join(repoRoot, "Dockerfile.migrator"), "utf8");
    const prewarmIndex = dockerfileMigrator.indexOf("prisma-cli.mjs --version");
    const chownIndex = dockerfileMigrator.indexOf("chown -R node:node /app");
    const userNodeIndex = dockerfileMigrator.indexOf("\nUSER node");
    expect(prewarmIndex).toBeGreaterThan(-1);
    expect(chownIndex).toBeGreaterThan(prewarmIndex);
    expect(userNodeIndex).toBeGreaterThan(chownIndex);
  });

  it("wires compiled Node production CLIs without tsx and isolates docker-compose.staging.yml", () => {
    const apiPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "apps/api/package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(apiPkg.scripts["prod:bootstrap-admin"]).toBe("node dist/cli/bootstrapProdAdmin.js");
    expect(apiPkg.scripts["prod:backfill-grading"]).toBe("node dist/cli/backfillHistoricalGrading.js");

    const stagingCompose = fs.readFileSync(path.join(repoRoot, "docker-compose.staging.yml"), "utf8");
    expect(stagingCompose).toContain("pariksha_staging_pgdata");
    expect(stagingCompose).toContain("pariksha_staging_uploads");
    expect(stagingCompose).toContain("pariksha_staging_clamdb");
    expect(stagingCompose).toContain("127.0.0.1:8443:8443");
    expect(stagingCompose).toContain("./docker/nginx/staging-tls.conf:/etc/nginx/conf.d/default.conf:ro");
    expect(stagingCompose).toContain('MALWARE_SCAN_REQUIRED: "true"');

    const stagingTlsConf = fs.readFileSync(path.join(repoRoot, "docker/nginx/staging-tls.conf"), "utf8");
    expect(stagingTlsConf).toContain("listen 8443 ssl;");
    expect(stagingTlsConf).toContain("proxy_set_header X-Forwarded-Proto https;");
  });

  it("exposes no public registration endpoint for administrator or user self-signup", async () => {
    const app = createApp();
    const res = await request(app).post("/api/v1/auth/register").send({
      email: "rogue-admin@pariksha.test",
      password: "StrongPassword!123",
      role: "ADMIN",
    });
    expect(res.status).toBe(404);
  });
});
