import type { Browser, BrowserContext, Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  hasCredentials,
  readBaseUrl,
  readCredentials,
  type E2eUserKey,
} from "../env";
import { REPO_ROOT } from "../paths";

export function storageStatePath(user: E2eUserKey): string {
  return join(REPO_ROOT, "e2e/.auth", user + ".json");
}

export async function loginWithCredentials(page: Page, user: E2eUserKey): Promise<void> {
  const creds = readCredentials(user);
  if (!creds) throw new Error("missing credentials env for " + user);
  const baseUrl = readBaseUrl();
  await page.goto(baseUrl + "/login", { waitUntil: "domcontentloaded" });
  await page.locator("#login-username").fill(creds.username);
  await page.locator("#login-password").fill(creds.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(
    function (url) {
      const path = url.pathname;
      return path !== "/login" && path.indexOf("/login/") !== 0;
    },
    { timeout: 60000 }
  );
}

export async function contextForUser(browser: Browser, user: E2eUserKey): Promise<BrowserContext> {
  if (!hasCredentials(user)) {
    throw new Error("missing credentials env for " + user);
  }
  const context = await browser.newContext({
    baseURL: readBaseUrl(),
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  await loginWithCredentials(page, user);
  await page.close();
  const dest = storageStatePath(user);
  mkdirSync(dirname(dest), { recursive: true });
  await context.storageState({ path: dest });
  return context;
}

export function pageUrl(path: string, tenant: string): string {
  if (!tenant) return path;
  const join = path.indexOf("?") >= 0 ? "&" : "?";
  return path + join + "tenant=" + encodeURIComponent(tenant);
}
