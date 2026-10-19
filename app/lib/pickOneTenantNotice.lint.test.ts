import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next"]);
const RAW_BOX_OWNERS = [
  "app/components/UiStates.tsx",
];
/** Coder 4 owns these paths (#419). Do not fail the B4 lint on them. */
const EXCLUDED_PREFIXES = [
  "app/open-order-dash/",
  "app/api/open-orders",
  "app/api/quotes",
  "app/api/ar/paid/route.ts",
  "app/lib/tenant-scope.ts",
  "app/lib/help/",
];

function walk(dir: string, out: string[]) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (let i = 0; i < entries.length; i++) {
    if (SKIP_DIRS.has(entries[i])) continue;
    const full = join(dir, entries[i]);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (st.isFile() && /\.(ts|tsx|js|mjs)$/.test(entries[i])) {
      out.push(full);
    }
  }
  return out;
}

function relPath(full: string) {
  return relative(ROOT, full).split("\\").join("/");
}

function excluded(rel: string) {
  for (let i = 0; i < EXCLUDED_PREFIXES.length; i++) {
    if (rel.indexOf(EXCLUDED_PREFIXES[i]) === 0) return true;
  }
  return false;
}

function stripComments(src: string) {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function hasPickOneHandler(src: string) {
  return (
    /\bPickOneOrFallback\b/.test(src) ||
    /\bPickOneTenantNotice\b/.test(src) ||
    /\bisPickOneTenantError\b/.test(src) ||
    /\bUiError\b/.test(src) ||
    /\bCardError\b/.test(src) ||
    /\bBuilderError\b/.test(src) ||
    /\bMikes360Error\b/.test(src) ||
    /\bMikes360PickOneTenant\b/.test(src)
  );
}

test("shared page error helpers map Pick one tenant to the friendly notice", function () {
  const ui = readFileSync(join(ROOT, "app/components/UiStates.tsx"), "utf8");
  const notice = readFileSync(join(ROOT, "app/components/PickOneTenantNotice.tsx"), "utf8");
  const card = readFileSync(join(ROOT, "app/components/chrome/CardError.tsx"), "utf8");
  const builder = readFileSync(join(ROOT, "app/components/builder/chrome.tsx"), "utf8");
  const constants = readFileSync(join(ROOT, "app/lib/tenantScopeConstants.ts"), "utf8");
  assert.match(notice, /PickOneOrFallback/);
  assert.match(notice, /isPickOneTenantError/);
  assert.match(ui, /PickOneOrFallback/);
  assert.doesNotMatch(ui, /isPickOneTenantError\(error\)[\s\S]{0,80}API Error/);
  assert.match(card, /isPickOneTenantError/);
  assert.match(builder, /isPickOneTenantError/);
  assert.match(builder, /PickOneTenantNotice/);
  assert.match(constants, /PICK_ONE_TENANT_CODE/);
  assert.match(constants, /pickOneTenantResponseBody/);
});

test("pages do not render a raw API Error box for Pick one tenant", function () {
  const files: string[] = [];
  walk(join(ROOT, "app"), files);
  const offenders: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = relPath(files[i]);
    if (excluded(rel)) continue;
    if (rel.endsWith(".test.ts") || rel.endsWith(".test.tsx")) continue;
    if (RAW_BOX_OWNERS.indexOf(rel) >= 0) continue;
    const src = readFileSync(files[i], "utf8");
    const rawHeading = /font-medium["']?[^>]*>API Error</.test(src) || />API Error<\/p>/.test(src);
    const rawBox = /bg-red-900\/20[\s\S]{0,240}\{[^}]*error[^}]*\}/i.test(src);
    if ((rawHeading || rawBox) && !hasPickOneHandler(src)) {
      offenders.push(rel);
    } else if (rawHeading && !hasPickOneHandler(src)) {
      offenders.push(rel);
    }
  }
  assert.deepEqual(offenders, [], "raw API Error boxes must go through UiError / PickOneOrFallback:\n" + offenders.join("\n"));
});

test("APIs that say Pick one tenant must use the standard PICK_ONE_TENANT code", function () {
  const files: string[] = [];
  walk(join(ROOT, "app"), files);
  const offenders: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = relPath(files[i]);
    if (excluded(rel)) continue;
    if (rel.endsWith(".test.ts") || rel.endsWith(".test.tsx")) continue;
    if (rel === "app/lib/tenantScopeConstants.ts") continue;
    const src = stripComments(readFileSync(files[i], "utf8"));
    const hasLiteral = /["']Pick one tenant["']/.test(src);
    if (!hasLiteral) continue;
    const usesCode = /\bPICK_ONE_TENANT\b/.test(src) || /\bPICK_ONE_TENANT_CODE\b/.test(src);
    if (!usesCode) offenders.push(rel);
  }
  assert.deepEqual(
    offenders,
    [],
    "Pick one tenant message must use PICK_ONE_TENANT / PICK_ONE_TENANT_CODE:\n" + offenders.join("\n")
  );
});
