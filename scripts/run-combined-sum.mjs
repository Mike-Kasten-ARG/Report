#!/usr/bin/env node
/**
 * Live combined=sum runner. Uses the same tsx pin as scripts/run-tests.mjs.
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TSX_PIN } from "./run-tests.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const result = spawnSync("npx", ["--yes", TSX_PIN, join(root, "e2e/api/run.ts")], {
  stdio: "inherit",
  cwd: root,
  env: process.env,
});
process.exit(result.status == null ? 1 : result.status);
