import type { BrowserContext, Page } from "@playwright/test";
import { join } from "node:path";
import {
  readBaseUrl,
  readCredentials,
  vercelBypassCookie,
  vercelBypassHeaders,
  type E2eUserKey,
} from "../env";
import { REPO_ROOT } from "../paths";

export function storageStatePath(user: E2eUserKey): string {
  return join(REPO_ROOT, "e2e/.auth", user + ".json");
}

export function playwrightExtraHeaders(): Record<string, string> {
  return vercelBypassHeaders();
}

export function playwrightBypassCookies(): { name: string; value: string }[] {
  const cookie = vercelBypassCookie();
  return cookie ? [cookie] : [];
}

export async function applyVercelBypass(context: BrowserContext, baseURL: string): Promise<void> {
  const cookie = vercelBypassCookie();
  if (!cookie || !baseURL) return;
  let url: URL;
  try {
    url = new URL(baseURL);
  } catch {
    return;
  }
  await context.addCookies([
    {
      name: cookie.name,
      value: cookie.value,
      domain: url.hostname,
      path: "/",
      httpOnly: false,
      secure: url.protocol === "https:",
      sameSite: "None",
    },
  ]);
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

export function pageUrl(path: string, tenant: string): string {
  if (!tenant) return path;
  const joinChar = path.indexOf("?") >= 0 ? "&" : "?";
  return path + joinChar + "tenant=" + encodeURIComponent(tenant);
}
