/**
 * Combined-coverage e2e env. Credentials are read only from process.env.
 * Never log, print, or serialize password values.
 */

import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { E2E_DIR, resolveRepoPath } from "./paths";

export const E2E_USER_KEYS = [
  "mt_cpg_bf",
  "st_cpg",
  "sales_code",
  "sales_none",
  "temp_master",
] as const;

export type E2eUserKey = (typeof E2E_USER_KEYS)[number];

export type E2eEnvName = "prev" | "prod";

export type E2eViewId =
  | "combined"
  | "single-cpg"
  | "single-bf"
  | "single-sup"
  | "st-cpg"
  | "rep"
  | "none"
  | "master"
  | "gateoff"
  | "3t";

const SECRET_ENV_RE = /(PASSWORD|PASSWD|SECRET|TOKEN|CREDENTIAL)/i;
const PROD_HOSTS: Record<string, boolean> = {
  "askmike.tools": true,
  "www.askmike.tools": true,
};

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function env(name: string): string {
  return str(process.env[name]);
}

export function userEnvPrefix(user: E2eUserKey): string {
  return "E2E_USER_" + user.toUpperCase().replace(/-/g, "_");
}

export function usernameEnvName(user: E2eUserKey): string {
  return userEnvPrefix(user) + "_USERNAME";
}

export function passwordEnvName(user: E2eUserKey): string {
  return userEnvPrefix(user) + "_PASSWORD";
}

export function readBaseUrl(): string {
  return env("E2E_BASE_URL").replace(/\/+$/, "");
}

export function parseE2eEnv(raw: string): E2eEnvName | null {
  const value = str(raw).toLowerCase();
  if (value === "prod") return "prod";
  if (value === "prev") return "prev";
  return null;
}

/** Requires E2E_ENV=prev|prod. No silent default. */
export function readE2eEnv(): E2eEnvName {
  const parsed = parseE2eEnv(env("E2E_ENV"));
  if (!parsed) {
    throw new Error("E2E_ENV must be set explicitly to prev or prod");
  }
  return parsed;
}

export function hostnameFromBaseUrl(baseUrl: string): string {
  const raw = str(baseUrl);
  if (!raw) return "";
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function originOf(url: string): string {
  const raw = str(url);
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
}

export function isSameOrigin(url: string, baseUrl: string): boolean {
  const a = originOf(url);
  const b = originOf(baseUrl);
  return !!a && !!b && a === b;
}

export const BYPASS_COOKIE_NAME = "x-vercel-protection-bypass";
export const VERCEL_PREVIEW_JWT_COOKIE = "_vercel_jwt";
export const WORKSPACE_ROOT = "/workspace";
export const ASKMIKE_REVIEW_DIR = join(WORKSPACE_ROOT, "askmike-review");
export const E2E_ARTIFACTS_DIR = join(E2E_DIR, "artifacts");

/** Defaults for every Playwright browser context. */
export function browserContextDefaults(): {
  serviceWorkers: "block";
  ignoreHTTPSErrors: false;
} {
  return { serviceWorkers: "block", ignoreHTTPSErrors: false };
}

function isInsideDir(child: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  if (!rel) return true;
  if (isAbsolute(rel)) return false;
  if (rel === "..") return false;
  if (rel.startsWith(".." + sep)) return false;
  return true;
}

export function isAllowedScreenshotDir(dir: string): boolean {
  const real = resolve(dir);
  return isInsideDir(real, E2E_ARTIFACTS_DIR) || isInsideDir(real, ASKMIKE_REVIEW_DIR);
}

export function isProdHost(hostname: string): boolean {
  return !!PROD_HOSTS[str(hostname).toLowerCase()];
}

/**
 * askmike.tools requires E2E_ENV=prod; any other host must not be prod.
 * Returns an error message, or "" if the pair agrees.
 */
export function envHostMismatch(baseUrl: string, e2eEnv: E2eEnvName): string {
  const host = hostnameFromBaseUrl(baseUrl);
  if (!host) return "E2E_BASE_URL host is missing or not a URL";
  const prodHost = isProdHost(host);
  if (prodHost && e2eEnv !== "prod") {
    return "host " + host + " requires E2E_ENV=prod (got " + e2eEnv + ")";
  }
  if (!prodHost && e2eEnv === "prod") {
    return "host " + host + " must not use E2E_ENV=prod";
  }
  return "";
}

export function readBatch(): string {
  return env("E2E_BATCH") || "B14";
}

export function readScreenshotDir(): string {
  const resolved = resolve(resolveRepoPath(env("E2E_SCREENSHOT_DIR") || "e2e/artifacts/cc"));
  if (!isAllowedScreenshotDir(resolved)) {
    throw new Error("E2E_SCREENSHOT_DIR must be a folder under e2e/artifacts or /workspace/askmike-review");
  }
  return resolved;
}

export function allowPendingNotices(): boolean {
  return env("E2E_ALLOW_PENDING") === "1";
}

export function readViewports(): number[] {
  const raw = env("E2E_VIEWPORTS") || "1440,400";
  const out: number[] = [];
  const parts = raw.split(",");
  for (let i = 0; i < parts.length; i++) {
    const n = Number(parts[i].trim());
    if (n > 0) out.push(Math.round(n));
  }
  return out.length ? out : [1440, 400];
}

export function readViews(): E2eViewId[] {
  const raw = env("E2E_VIEWS") || "combined,single-cpg,st-cpg,rep";
  const allowed: Record<string, E2eViewId> = {
    combined: "combined",
    "single-cpg": "single-cpg",
    "single-bf": "single-bf",
    "single-sup": "single-sup",
    "st-cpg": "st-cpg",
    st_cpg: "st-cpg",
    rep: "rep",
    none: "none",
    master: "master",
    gateoff: "gateoff",
    "3t": "3t",
    single: "single-cpg",
    restricted: "rep",
  };
  const out: E2eViewId[] = [];
  const parts = raw.split(",");
  for (let i = 0; i < parts.length; i++) {
    const id = allowed[parts[i].trim().toLowerCase()];
    if (id && out.indexOf(id) < 0) out.push(id);
  }
  return out.length ? out : ["combined"];
}

export function readTenants(): string[] {
  const raw = env("E2E_TENANTS") || "cpg,bf";
  const out: string[] = [];
  const parts = raw.split(",");
  for (let i = 0; i < parts.length; i++) {
    const tag = parts[i].trim().toLowerCase();
    if (tag && out.indexOf(tag) < 0) out.push(tag);
  }
  return out.length ? out : ["cpg", "bf"];
}

export type E2eCredentials = {
  user: E2eUserKey;
  username: string;
  password: string;
};

function fallbackUsername(user: E2eUserKey): string {
  if (user === "mt_cpg_bf") return env("E2E_USERNAME");
  return "";
}

function fallbackPassword(user: E2eUserKey): string {
  if (user === "mt_cpg_bf") return env("E2E_PASSWORD");
  return "";
}

export function readCredentials(user: E2eUserKey): E2eCredentials | null {
  const username = env(usernameEnvName(user)) || fallbackUsername(user);
  const password = env(passwordEnvName(user)) || fallbackPassword(user);
  if (!username || !password) return null;
  return { user: user, username: username, password: password };
}

export function hasCredentials(user: E2eUserKey): boolean {
  return !!readCredentials(user);
}

export function readVercelBypassSecret(): string {
  return env("VERCEL_AUTOMATION_BYPASS_SECRET");
}

/** Header/cookie pair. Never log the returned values. */
export function vercelBypassHeaders(): Record<string, string> {
  const secret = readVercelBypassSecret();
  if (!secret) return {};
  return {
    "x-vercel-protection-bypass": secret,
    "x-vercel-set-bypass-cookie": "true",
  };
}

export function vercelBypassCookie(): { name: string; value: string } | null {
  const secret = readVercelBypassSecret();
  if (!secret) return null;
  return { name: "x-vercel-protection-bypass", value: secret };
}

export type LiveConfigIssue = {
  fatal: boolean;
  reason: string;
};

/**
 * Live runs require E2E_LIVE=1. Prod also needs E2E_ALLOW_PROD_READ=1.
 * Host / E2E_ENV disagreement is fatal (refuse to start), not a skip.
 */
export function liveConfigIssue(): LiveConfigIssue | null {
  if (env("E2E_SKIP") === "1") {
    return { fatal: false, reason: "E2E_SKIP=1" };
  }
  if (env("E2E_LIVE") !== "1") {
    return { fatal: false, reason: "E2E_LIVE is not 1" };
  }
  const parsed = parseE2eEnv(env("E2E_ENV"));
  if (!parsed) {
    return { fatal: true, reason: "E2E_ENV must be set explicitly to prev or prod" };
  }
  const base = readBaseUrl();
  if (!base) {
    return { fatal: true, reason: "E2E_BASE_URL is not set" };
  }
  const mismatch = envHostMismatch(base, parsed);
  if (mismatch) {
    return { fatal: true, reason: mismatch };
  }
  if (parsed === "prod" && env("E2E_ALLOW_PROD_READ") !== "1") {
    return { fatal: true, reason: "prod live reads require E2E_ENV=prod and E2E_ALLOW_PROD_READ=1" };
  }
  if (!hasCredentials("mt_cpg_bf")) {
    return {
      fatal: false,
      reason:
        usernameEnvName("mt_cpg_bf") +
        " / " +
        passwordEnvName("mt_cpg_bf") +
        " (or E2E_USERNAME / E2E_PASSWORD) are not set",
    };
  }
  return null;
}

/** Throw when the operator asked for a live run but the guard refuses. */
export function assertLiveConfigIfRequested(): void {
  if (env("E2E_LIVE") !== "1") return;
  if (env("E2E_SKIP") === "1") return;
  const issue = liveConfigIssue();
  if (issue && issue.fatal) {
    throw new Error("e2e refuse to start: " + issue.reason);
  }
}

export function hasLiveE2eEnv(): boolean {
  return liveConfigIssue() == null;
}

export function liveE2eSkipReason(): string {
  const issue = liveConfigIssue();
  return issue ? issue.reason : "";
}

/** Which env keys are present — names only, never values. */
export function describeE2eEnvPresence(): Record<string, boolean> {
  const out: Record<string, boolean> = {
    E2E_BASE_URL: !!readBaseUrl(),
    E2E_ENV: !!env("E2E_ENV"),
    E2E_LIVE: env("E2E_LIVE") === "1",
    E2E_ALLOW_PROD_READ: env("E2E_ALLOW_PROD_READ") === "1",
    E2E_ALLOW_PENDING: env("E2E_ALLOW_PENDING") === "1",
    E2E_BATCH: !!env("E2E_BATCH"),
    E2E_SCREENSHOT_DIR: !!env("E2E_SCREENSHOT_DIR"),
    E2E_VIEWPORTS: !!env("E2E_VIEWPORTS"),
    E2E_VIEWS: !!env("E2E_VIEWS"),
    E2E_TENANTS: !!env("E2E_TENANTS"),
    E2E_USERNAME: !!env("E2E_USERNAME"),
    E2E_PASSWORD: !!env("E2E_PASSWORD"),
    VERCEL_AUTOMATION_BYPASS_SECRET: !!readVercelBypassSecret(),
  };
  for (let i = 0; i < E2E_USER_KEYS.length; i++) {
    const user = E2E_USER_KEYS[i];
    out[usernameEnvName(user)] = !!env(usernameEnvName(user));
    out[passwordEnvName(user)] = !!env(passwordEnvName(user));
  }
  return out;
}

export function redactSecrets(text: string): string {
  let out = String(text == null ? "" : text);
  for (let i = 0; i < E2E_USER_KEYS.length; i++) {
    const creds = readCredentials(E2E_USER_KEYS[i]);
    if (!creds) continue;
    if (creds.password) out = out.split(creds.password).join("[redacted]");
  }
  const extra = env("E2E_PASSWORD");
  if (extra) out = out.split(extra).join("[redacted]");
  const bypass = readVercelBypassSecret();
  if (bypass) out = out.split(bypass).join("[redacted]");
  return out;
}

export function assertSafeToLog(text: string): string {
  const value = redactSecrets(text);
  if (SECRET_ENV_RE.test(value) && /=\s*\S+/.test(value)) {
    return value.replace(/(PASSWORD|PASSWD|SECRET|TOKEN|CREDENTIAL)\s*[:=]\s*\S+/gi, "$1=[redacted]");
  }
  return value;
}

export function viewUser(view: E2eViewId): E2eUserKey {
  if (view === "rep") return "sales_code";
  if (view === "none") return "sales_none";
  if (view === "master") return "temp_master";
  if (view === "st-cpg") return "st_cpg";
  if (
    view === "combined" ||
    view === "single-cpg" ||
    view === "single-bf" ||
    view === "single-sup" ||
    view === "3t" ||
    view === "gateoff"
  ) {
    return "mt_cpg_bf";
  }
  return "mt_cpg_bf";
}

/** Combined-scope views send tenant=all explicitly (never omit). */
export function viewTenantQuery(view: E2eViewId): string {
  if (view === "single-cpg") return "cpg";
  if (view === "single-bf") return "bf";
  if (view === "single-sup") return "sup";
  if (view === "st-cpg") return "";
  if (view === "master") return "";
  if (view === "combined" || view === "3t" || view === "gateoff" || view === "rep" || view === "none") {
    return "all";
  }
  return "all";
}

export function isCombinedScopeView(view: E2eViewId): boolean {
  return view === "combined" || view === "3t" || view === "rep" || view === "none" || view === "gateoff";
}

export function isSingleOrMasterView(view: E2eViewId): boolean {
  return (
    view === "single-cpg" ||
    view === "single-bf" ||
    view === "single-sup" ||
    view === "st-cpg" ||
    view === "master"
  );
}
