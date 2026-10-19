#!/usr/bin/env node
/**
 * Wrapper so `npm run test:e2e` skips cleanly (exit 0) when live env is
 * absent — no Playwright browser download required for the skip path.
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function present(name) {
  const v = process.env[name];
  return !!(v && String(v).trim());
}

function skipReason() {
  if (String(process.env.E2E_SKIP || "").trim() === "1") return "E2E_SKIP=1";
  if (!present("E2E_BASE_URL")) return "E2E_BASE_URL is not set";
  const hasUser =
    present("E2E_USER_MT_CPG_BF_USERNAME") || present("E2E_USERNAME");
  const hasPass =
    present("E2E_USER_MT_CPG_BF_PASSWORD") || present("E2E_PASSWORD");
  if (!hasUser || !hasPass) {
    return "E2E_USER_MT_CPG_BF_USERNAME / E2E_USER_MT_CPG_BF_PASSWORD (or E2E_USERNAME / E2E_PASSWORD) are not set";
  }
  return "";
}

const reason = skipReason();
if (reason) {
  console.log("playwright skip: " + reason);
  process.exit(0);
}

const extra = process.argv.slice(2);
const result = spawnSync(
  "npx",
  ["playwright", "test", "--config", "e2e/playwright.config.ts"].concat(extra),
  { stdio: "inherit", cwd: root, env: process.env }
);
process.exit(result.status == null ? 1 : result.status);
