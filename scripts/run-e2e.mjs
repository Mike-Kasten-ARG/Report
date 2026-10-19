#!/usr/bin/env node
/**
 * Wrapper so `npm run test:e2e` skips cleanly (exit 0) when live env is
 * absent — no Playwright browser download required for the skip path.
 * Live runs require E2E_LIVE=1. Host / E2E_ENV disagreement exits 1.
 */
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function present(name) {
  const v = process.env[name];
  return !!(v && String(v).trim());
}

function env(name) {
  return String(process.env[name] || "").trim();
}

function hostnameOf(base) {
  try {
    return new URL(base).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function isProdHost(host) {
  return host === "askmike.tools" || host === "www.askmike.tools";
}

function skipOrFatal() {
  if (env("E2E_SKIP") === "1") return { skip: "E2E_SKIP=1" };
  if (env("E2E_LIVE") !== "1") return { skip: "E2E_LIVE is not 1" };
  const e2eEnv = env("E2E_ENV").toLowerCase();
  if (e2eEnv !== "prev" && e2eEnv !== "prod") {
    return { fatal: "E2E_ENV must be set explicitly to prev or prod" };
  }
  if (!present("E2E_BASE_URL")) return { fatal: "E2E_BASE_URL is not set" };
  const host = hostnameOf(env("E2E_BASE_URL"));
  if (isProdHost(host) && e2eEnv !== "prod") {
    return { fatal: "host " + host + " requires E2E_ENV=prod (got " + e2eEnv + ")" };
  }
  if (!isProdHost(host) && e2eEnv === "prod") {
    return { fatal: "host " + host + " must not use E2E_ENV=prod" };
  }
  if (e2eEnv === "prod" && env("E2E_ALLOW_PROD_READ") !== "1") {
    return { fatal: "prod live reads require E2E_ENV=prod and E2E_ALLOW_PROD_READ=1" };
  }
  const hasUser =
    present("E2E_USER_MT_CPG_BF_USERNAME") || present("E2E_USERNAME");
  const hasPass =
    present("E2E_USER_MT_CPG_BF_PASSWORD") || present("E2E_PASSWORD");
  if (!hasUser || !hasPass) {
    return {
      skip: "E2E_USER_MT_CPG_BF_USERNAME / E2E_USER_MT_CPG_BF_PASSWORD (or E2E_USERNAME / E2E_PASSWORD) are not set",
    };
  }
  return {};
}

function deleteAuthDir() {
  rmSync(join(root, "e2e/.auth"), { recursive: true, force: true });
}

const gate = skipOrFatal();
if (gate.fatal) {
  console.error("e2e refuse to start: " + gate.fatal);
  process.exit(1);
}
if (gate.skip) {
  console.log("playwright skip: " + gate.skip);
  process.exit(0);
}

const extra = process.argv.slice(2);
const result = spawnSync(
  "npx",
  ["playwright", "test", "--config", "e2e/playwright.config.ts"].concat(extra),
  { stdio: "inherit", cwd: root, env: process.env }
);
deleteAuthDir();
process.exit(result.status == null ? 1 : result.status);
