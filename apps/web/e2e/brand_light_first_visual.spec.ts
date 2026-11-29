/**
 * Automated Verification for Official Pariksha by EOZKA Brand Integration & Light-First Experience.
 *
 * Captures Light & Dark multi-viewport visual screenshots cleanly under
 * gitignored apps/web/test-results/brand-visual/.
 */
import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SHOT_DIR = path.resolve(process.cwd(), "test-results/brand-visual");

async function expectZeroWcag(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const issues = results.violations.map(
    (v) =>
      `[${label}] ${v.id} (${v.impact}): ${v.help} -> ${v.nodes
        .slice(0, 2)
        .map((n) => n.html)
        .join(" | ")}`,
  );
  expect(issues).toEqual([]);
}

async function assertAllImagesLoadedAndLocal(page: Page, label: string) {
  const imgs = await page.evaluate(() =>
    Array.from(document.querySelectorAll("img")).map((img) => ({
      src: img.getAttribute("src") ?? "",
      loading: img.getAttribute("loading") ?? "",
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      rect: img.getBoundingClientRect(),
    })),
  );
  expect(imgs.length).toBeGreaterThan(0);
  for (const img of imgs) {
    expect(img.src, `${label}: image must be local`).toMatch(/^\/(brand|photography)\//);
    if (img.loading === "lazy") {
      // Below-the-fold lazy images decode once scrolled into the viewport
      continue;
    }
    expect(img.complete, `${label}: ${img.src} did not complete loading`).toBe(true);
    expect(img.naturalWidth, `${label}: ${img.src} naturalWidth <= 0`).toBeGreaterThan(0);
  }
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${label}: unexpected horizontal overflow`).toBeLessThanOrEqual(2);
}

test.describe("Pariksha by EOZKA Brand Identity & Light-First Default", () => {
  test("defaults to Light Mode even under OS dark preference, supports Dark/System toggles, loads local assets, and passes multi-viewport WCAG checks", async (
    { browser },
    testInfo,
  ) => {
    const project = testInfo.project.name;
    test.setTimeout(120_000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });

    // Create isolated context with OS dark preference enabled
    const context = await browser.newContext({
      colorScheme: "dark",
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedAssetResponses: string[] = [];
    const externalRequests: string[] = [];

    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        // Public unauthenticated /auth/me check legitimately returns HTTP 401
        if (!text.includes("401 (Unauthorized)")) {
          consoleErrors.push(text);
        }
      }
    });
    page.on("response", (res) => {
      const url = res.url();
      if (
        (url.includes("/brand/") || url.includes("/photography/") || url.includes("/theme-init.js")) &&
        res.status() >= 400
      ) {
        failedAssetResponses.push(`${res.status()} ${url}`);
      }
    });
    page.on("request", (req) => {
      const url = req.url();
      if (
        !url.startsWith("http://127.0.0.1") &&
        !url.startsWith("http://localhost") &&
        !url.startsWith("data:") &&
        !url.startsWith("blob:")
      ) {
        externalRequests.push(url);
      }
    });

    // 1. First-time visit with dark OS preference -> strictly Light Mode
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).toBe("rgb(246, 244, 238)"); // Warm Ivory #F6F4EE
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);
    await expect(page.getByText(/Pariksha by EOZKA/i).first()).toBeVisible();
    await expect(page.locator('img[src="/brand/pariksha-logo-light.svg"]').first()).toBeVisible();
    await expect(page.locator('img[src="/brand/eozka-logo-light.svg"]').first()).toBeVisible();

    // Verify interactive Role-Preview Dock switches cleanly without mutating browser storage
    await page.getByRole("button", { name: "Faculty Authoring" }).click();
    await expect(page.getByText("Three-Pane Examination Studio")).toBeVisible();
    await page.getByRole("button", { name: "Admin Approval" }).click();
    await expect(page.getByText("Institutional Governance Console")).toBeVisible();
    await page.getByRole("button", { name: "Candidate Focus Mode" }).click();
    await expect(page.getByText("Distraction-Free Examination Room")).toBeVisible();

    await assertAllImagesLoadedAndLocal(page, "Landing Light 1440");
    await assertNoHorizontalOverflow(page, "Landing Light 1440");
    await expectZeroWcag(page, "Landing Light 1440");
    await page.screenshot({
      path: path.join(SHOT_DIR, `01-landing-light-1440-${project}.png`),
    });

    // Verify all official favicon / brand endpoints serve 200
    for (const assetPath of [
      "/theme-init.js",
      "/brand/favicon.svg",
      "/brand/favicon-16x16.png",
      "/brand/favicon-32x32.png",
      "/brand/apple-touch-icon.png",
      "/brand/pariksha-logo-monochrome.svg",
      "/brand/pariksha-monogram.png",
    ]) {
      const resp = await page.request.get(assetPath);
      expect(resp.status(), `${assetPath} HTTP status`).toBe(200);
    }

    // 2. Corrupt localStorage preference falls back safely to Light Mode
    await page.evaluate(() => {
      window.localStorage.setItem("pariksha.ui.preferences", "{invalid-json");
    });
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    await page.evaluate(() => {
      window.localStorage.setItem("pariksha.ui.preferences", JSON.stringify({ themeMode: "invalid" }));
    });
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    // 3. Explicit Dark Mode toggle persists across reload and swaps dark logo variants
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator('img[src="/brand/pariksha-logo-dark.svg"]').first()).toBeVisible();
    await page.waitForTimeout(250);
    await expectZeroWcag(page, "Landing Dark 1440");
    await page.screenshot({
      path: path.join(SHOT_DIR, `02-landing-dark-1440-${project}.png`),
    });

    // Reload with Dark saved -> remains dark immediately without flash to light
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.waitForTimeout(250);

    // 4. Login page Light & Dark multi-viewport captures
    await page.goto("/login");
    await assertAllImagesLoadedAndLocal(page, "Login Light 1440");
    await expectZeroWcag(page, "Login Light 1440");
    await page.screenshot({
      path: path.join(SHOT_DIR, `03-login-light-1440-${project}.png`),
    });

    // Tablet 768px & Mobile 375px Light Mode
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/");
    await assertNoHorizontalOverflow(page, "Landing Light 768");
    await page.screenshot({
      path: path.join(SHOT_DIR, `04-landing-light-768-${project}.png`),
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page, "Landing Light 375");
    await page.screenshot({
      path: path.join(SHOT_DIR, `05-landing-light-375-${project}.png`),
    });

    // 5. Authenticated Admin sidebar expanded & collapsed branding + 1280px capture
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/login");
    await page.getByLabel("Institutional Email").fill("admin@pariksha.test");
    await page.getByLabel("Password", { exact: true }).fill("E2ETestPass!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await expect(page.locator('aside img[src="/brand/pariksha-logo-light.svg"]')).toBeVisible();
    await assertNoHorizontalOverflow(page, "Admin Light 1280");
    await expectZeroWcag(page, "Admin Light 1280");
    await page.screenshot({
      path: path.join(SHOT_DIR, `06-admin-sidebar-expanded-light-1280-${project}.png`),
    });

    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    const collapsedLogo = page.locator('aside img[src="/brand/pariksha-monogram-compact.svg"]');
    await expect(collapsedLogo).toBeVisible();
    await page.waitForTimeout(250);
    await expect(page.locator("aside")).toHaveCSS("width", "72px");
    await assertAllImagesLoadedAndLocal(page, "Admin Collapsed Light 1280");
    await page.screenshot({
      path: path.join(SHOT_DIR, `07-admin-sidebar-collapsed-light-1280-${project}.png`),
    });

    // Restore expanded sidebar and capture Dark Mode portal branding
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await page.getByRole("button", { name: /Appearance preferences/i }).click();
    await page.getByRole("button", { name: /^Dark$/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.keyboard.press("Escape");
    await expect(page.locator('aside img[src="/brand/pariksha-logo-dark.svg"]')).toBeVisible();
    await page.waitForTimeout(250);
    await assertAllImagesLoadedAndLocal(page, "Admin Dark 1280");
    await expectZeroWcag(page, "Admin Dark 1280");
    await page.screenshot({
      path: path.join(SHOT_DIR, `08-admin-sidebar-expanded-dark-1280-${project}.png`),
    });
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    expect(failedAssetResponses).toEqual([]);
    expect(externalRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    await context.close();
  });
});
