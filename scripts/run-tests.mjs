#!/usr/bin/env node
/**
 * Collect *.test.ts under app/, lib/, and scripts/ and run the same tsx
 * test runner used by CI. A glob in package.json is not portable across
 * npm's POSIX sh (no globstar) and Vercel/CI shells.
 *
 * Always uses process.execPath + the local tsx CLI. After the main suite,
 * re-runs TZ-sensitive tests with TZ=America/New_York.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const ROOTS = ["app", "lib", "scripts"];
const SKIP = new Set(["node_modules", ".next"]);
const NY = "America/New_York";
/** Shared pin — e2e live scripts must reuse this, not add another pin. */
export const TSX_PIN = "tsx@4.19.2";

export function tsxCli() {
  return require.resolve("tsx/cli");
}

function collect(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === "ENOENT") return out;
    throw err;
  }
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (SKIP.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collect(full, out);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      out.push(relative(root, full).split("\\").join("/"));
    }
  }
  return out;
}

export function collectTestFiles() {
  const files = [];
  for (let i = 0; i < ROOTS.length; i++) collect(join(root, ROOTS[i]), files);
  files.sort();
  return files;
}

function runTsx(args, env) {
  return spawnSync(process.execPath, [tsxCli()].concat(args), {
    stdio: "inherit",
    cwd: root,
    env: env || process.env,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const files = collectTestFiles();
  if (!files.length) {
    console.error("run-tests: no *.test.ts files under app/, lib/, or scripts/");
    process.exit(1);
  }
  const extra = process.argv.slice(2);
  const inject = join(root, "scripts/inject-live-session-tenant-for-tests.ts");
  const tsxArgs = ["--import", inject, "--test", "--experimental-test-module-mocks"].concat(files, extra);
  const result = runTsx(tsxArgs);
  const nyFiles = files.filter(function (file) {
    return file.endsWith("datetime.nytz.test.ts");
  });
  let nyStatus = 0;
  if (nyFiles.length) {
    const ny = runTsx(
      ["--import", inject, "--test", "--experimental-test-module-mocks"].concat(nyFiles),
      Object.assign({}, process.env, { TZ: NY })
    );
    nyStatus = ny.status == null ? 1 : ny.status;
  }
  const mainStatus = result.status == null ? 1 : result.status;
  process.exit(mainStatus || nyStatus);
}
