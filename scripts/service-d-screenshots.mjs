/**
 * Stream D fixture screenshots. No real DB, no deployed sign-in.
 * Requires a local Next server at SERVICE_D_BASE (default http://127.0.0.1:3010).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { encode as encodeJwt } from "@auth/core/jwt";

const base = process.env.SERVICE_D_BASE || "http://127.0.0.1:3010";
const outDir = process.env.SERVICE_D_SHOT_DIR || "/opt/cursor/artifacts/service-d/screenshots";
mkdirSync(outDir, { recursive: true });

const scenes = [
  ["estimates-list", "estimates-list"],
  ["job-estimates", "job-estimates"],
  ["present", "present"],
  ["invoices-list", "invoices-list"],
  ["invoice-detail", "invoice-detail"],
  ["estimate-print", "estimate-print"],
  ["invoice-print", "invoice-print"],
];
const themes = ["light", "dark"];
const widths = [
  [1440, 900],
  [390, 844],
];

function chromePath() {
  return process.env.CHROME_PATH || "/usr/bin/google-chrome";
}

async function waitReady(page) {
  await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(function () {
    return null;
  });
  await page.waitForTimeout(600);
}

async function sessionCookie() {
  const secret = process.env.AUTH_SECRET || "dev-secret-not-for-production-use-32";
  const tenantId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const value = await encodeJwt({
    token: {
      userId: tenantId,
      username: "dana",
      name: "Dana",
      isMaster: true,
      tenantId: tenantId,
      tenantSelection: tenantId,
      tenantCompanyTag: "mg",
      tenantName: "Maple Grove Comfort",
      allowedTenantIds: [tenantId],
      allowedProducts: ["bi", "crm", "collections"],
      userType: "master",
      hasGlAccess: true,
    },
    secret: secret,
    salt: "authjs.session-token",
  });
  return { name: "authjs.session-token", value: value, url: base };
}

(async function () {
  const files = [];
  const cookie = await sessionCookie();
  for (const theme of themes) {
    const browser = await chromium.launch({
      executablePath: chromePath(),
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const context = await browser.newContext({
      colorScheme: theme === "light" ? "light" : "dark",
    });
    await context.addCookies([cookie]);
    await context.addInitScript(function (mode) {
      try {
        localStorage.setItem("askmike.theme", mode);
      } catch (e) {}
      document.documentElement.setAttribute("data-theme", mode);
      document.documentElement.style.colorScheme = mode;
    }, theme);
    const page = await context.newPage();
    for (const [file, scene] of scenes) {
      for (const [w, h] of widths) {
        await page.setViewportSize({ width: w, height: h });
        const url = base + "/service/preview?scene=" + encodeURIComponent(scene);
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.evaluate(function (mode) {
          document.documentElement.setAttribute("data-theme", mode);
          document.documentElement.style.colorScheme = mode;
        }, theme);
        await waitReady(page);
        const name = "d-" + file + "-" + theme + "-" + w + ".png";
        const dest = join(outDir, name);
        await page.screenshot({ path: dest, fullPage: true });
        files.push(name);
        console.log(name);
      }
    }
    await browser.close();
  }
  console.log("wrote " + files.length + " screenshots to " + outDir);
})().catch(function (err) {
  console.error(err);
  process.exit(1);
});
