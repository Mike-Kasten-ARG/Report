/**
 * Combined-coverage e2e env. Credentials are read only from process.env.
 * Never log, print, or serialize password values.
 */

import { resolveRepoPath } from "./paths";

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
  | "rep"
  | "none"
  | "master"
  | "gateoff"
  | "3t";

const SECRET_ENV_RE = /(PASSWORD|PASSWD|SECRET|TOKEN|CREDENTIAL)/i;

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

export function readE2eEnv(): E2eEnvName {
  const raw = env("E2E_ENV").toLowerCase();
  return raw === "prod" ? "prod" : "prev";
}

export function readBatch(): string {
  return env("E2E_BATCH") || "B14";
}

export function readScreenshotDir(): string {
  return resolveRepoPath(env("E2E_SCREENSHOT_DIR") || "e2e/artifacts/cc");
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
  const raw = env("E2E_VIEWS") || "combined,single-cpg,rep";
  const allowed: Record<string, E2eViewId> = {
    combined: "combined",
    "single-cpg": "single-cpg",
    "single-bf": "single-bf",
    "single-sup": "single-sup",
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

export function hasLiveE2eEnv(): boolean {
  if (env("E2E_SKIP") === "1") return false;
  return !!readBaseUrl() && hasCredentials("mt_cpg_bf");
}

export function liveE2eSkipReason(): string {
  if (env("E2E_SKIP") === "1") return "E2E_SKIP=1";
  if (!readBaseUrl()) return "E2E_BASE_URL is not set";
  if (!hasCredentials("mt_cpg_bf")) {
    return usernameEnvName("mt_cpg_bf") + " / " + passwordEnvName("mt_cpg_bf") + " (or E2E_USERNAME / E2E_PASSWORD) are not set";
  }
  return "";
}

/** Which env keys are present — names only, never values. */
export function describeE2eEnvPresence(): Record<string, boolean> {
  const out: Record<string, boolean> = {
    E2E_BASE_URL: !!readBaseUrl(),
    E2E_ENV: !!env("E2E_ENV"),
    E2E_BATCH: !!env("E2E_BATCH"),
    E2E_SCREENSHOT_DIR: !!env("E2E_SCREENSHOT_DIR"),
    E2E_VIEWPORTS: !!env("E2E_VIEWPORTS"),
    E2E_VIEWS: !!env("E2E_VIEWS"),
    E2E_TENANTS: !!env("E2E_TENANTS"),
    E2E_USERNAME: !!env("E2E_USERNAME"),
    E2E_PASSWORD: !!env("E2E_PASSWORD"),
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
  if (view === "combined" || view === "single-cpg" || view === "single-bf" || view === "single-sup" || view === "3t" || view === "gateoff") {
    return "mt_cpg_bf";
  }
  return "mt_cpg_bf";
}

export function viewTenantQuery(view: E2eViewId): string {
  if (view === "single-cpg") return "cpg";
  if (view === "single-bf") return "bf";
  if (view === "single-sup") return "sup";
  return "";
}
