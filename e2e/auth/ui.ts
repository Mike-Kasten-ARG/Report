import type { BrowserContext, Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BYPASS_COOKIE_NAME, VERCEL_PREVIEW_JWT_COOKIE, readBaseUrl, readCredentials, type E2eUserKey } from "../env";
import { REPO_ROOT } from "../paths";

export function storageStatePath(user: E2eUserKey): string {
  return join(REPO_ROOT, "e2e/.auth", user + ".json");
}

export function stripSecretCookies<T extends { name: string }>(cookies: T[]): T[] {
  const list = Array.isArray(cookies) ? cookies : [];
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    const name = String(list[i].name || "");
    if (name === BYPASS_COOKIE_NAME) continue;
    if (name === VERCEL_PREVIEW_JWT_COOKIE) continue;
    if (/bypass|secret|password|token/i.test(name) && name.indexOf("authjs") < 0 && name.indexOf("next-auth") < 0) {
      continue;
    }
    out.push(list[i]);
  }
  return out;
}

export async function saveStorageState(context: BrowserContext, dest: string): Promise<void> {
  const state = await context.storageState();
  state.cookies = stripSecretCookies(state.cookies);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, JSON.stringify(state));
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
