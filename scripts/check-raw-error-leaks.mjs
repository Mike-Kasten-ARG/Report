#!/usr/bin/env node
/**
 * Fail if API routes put raw throw text in JSON 500s, or TSX renders
 * error.message / String(error) / similar. Explicit allowlist only.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const SKIP_DIRS = new Set(["node_modules", ".next", "e2e"]);

/** Whole files the scanner must not fail. Keep this list short and named. */
export const FILE_ALLOWLIST = new Set([
  "app/api/me/email/route.ts",
  "app/api/filters/route.ts",
  "app/lib/mcubedAr/http.ts",
  "app/lib/openOrderCombinedFilters.ts",
  "app/lib/auth/masterNoTenantApi.ts",
  "app/components/admin/AskMikeAdminErrorState.tsx",
  "scripts/check-raw-error-leaks.mjs",
  "scripts/check-raw-error-leaks.test.ts",
]);

export const PREFIX_ALLOWLIST = [
  "app/api/admin/ar/",
  "app/api/open-orders/",
  "app/api/quotes/",
];

const SAFE_STATUS = /\bstatus:\s*(?:400|401|403|404|409|422|503)\b/;
const TENANT_AUTH_STATUS = /\bstatus:\s*(?:e|err|error)\.status\b/;
const GATED_VAR_STATUS = /\b(?:__status|status)\s*===\s*503\s*\|\|\s*(?:__status|status)\s*<\s*500\b/;
const SETUP_503 = /(?:collectionsSetupHttpStatus|clientErrorStatus|crmRouteStatus|crmFollowUpHttpStatus|crmFollowUpCompleteHttpStatus)\([^)]*\)\s*===\s*503/;
const CURATED_400 = /(?:collectionsSetupHttpStatus|clientErrorStatus)\([^)]*\)\s*===\s*400/;

const JSON_LEAK_VALUE =
  /error:\s*(?:(?:e|err|error)\.message|String\(\s*(?:e|err|error)(?:\.message)?\s*\)|(?:e|err|error)\s*&&\s*(?:e|err|error)\.message)/;

const JSON_MSG_VALUE = /error:\s*(?:msg|message|humanCollectorError\(msg\))\b/;
const JSON_LOADED_500 = /error:\s*(?:loaded|data|summary|result)\.error\b/;

const TSX_RENDER_LEAK =
  /\{(?:String\(\s*(?:error|e|err)\s*\)|(?:error|err|e)\.message|msg)\}/;

const SANITIZING_BOX =
  /(?:AskMikeAdminErrorState|UiError|CrmUiError|CardError|BuilderError|Mikes360Error|Mikes360Retry|PickOneOrFallback)\b/;

function posix(file) {
  return file.split("\\").join("/");
}

function allowed(rel) {
  if (FILE_ALLOWLIST.has(rel)) return true;
  for (let i = 0; i < PREFIX_ALLOWLIST.length; i++) {
    if (rel.indexOf(PREFIX_ALLOWLIST[i]) === 0) return true;
  }
  return false;
}

function walk(dir, out) {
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
    if (st.isFile() && /\.(ts|tsx|js|mjs)$/.test(entries[i])) out.push(full);
  }
  return out;
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function windowAround(src, index, before, after) {
  return src.slice(Math.max(0, index - before), Math.min(src.length, index + after));
}

function jsonCallSafe(snippet) {
  if (SAFE_STATUS.test(snippet)) return true;
  if (TENANT_AUTH_STATUS.test(snippet)) return true;
  if (GATED_VAR_STATUS.test(snippet)) return true;
  if (SETUP_503.test(snippet)) return true;
  if (CURATED_400.test(snippet)) return true;
  if (/\bstatus:\s*(?:__status|status)\b/.test(snippet) && GATED_VAR_STATUS.test(snippet)) return true;
  return false;
}

export function scanSource(rel, src) {
  const hits = [];
  if (allowed(rel)) return hits;
  const text = stripComments(src);

  if (rel.indexOf("app/api/") === 0 && /\/route\.ts$/.test(rel)) {
    const re = new RegExp(JSON_LEAK_VALUE.source, "g");
    let m;
    while ((m = re.exec(text))) {
      const before = windowAround(text, m.index, 280, 0);
      const snippet = windowAround(text, m.index, 280, 220);
      if (before.lastIndexOf("NextResponse.json") < 0 && before.lastIndexOf("demoJson(") < 0) continue;
      if (jsonCallSafe(snippet)) continue;
      hits.push({ rel: rel, kind: "route-json", snippet: m[0] });
    }
    const msgRe = new RegExp(JSON_MSG_VALUE.source, "g");
    while ((m = msgRe.exec(text))) {
      const before = windowAround(text, m.index, 280, 0);
      const snippet = windowAround(text, m.index, 280, 240);
      if (before.lastIndexOf("NextResponse.json") < 0) continue;
      if (jsonCallSafe(snippet)) continue;
      if (/\bstatus:\s*500\b/.test(snippet) || !/\bstatus:\s*/.test(snippet)) {
        hits.push({ rel: rel, kind: "route-json-msg", snippet: m[0] });
      }
    }
    const loadedRe = new RegExp(JSON_LOADED_500.source, "g");
    while ((m = loadedRe.exec(text))) {
      const snippet = windowAround(text, m.index, 200, 160);
      if (!/NextResponse\.json/.test(snippet)) continue;
      if (!/\bstatus:\s*500\b/.test(snippet)) continue;
      hits.push({ rel: rel, kind: "route-json-loaded", snippet: m[0] });
    }
  }

  if (/\.tsx$/.test(rel)) {
    const re = new RegExp(TSX_RENDER_LEAK.source, "g");
    let m;
    while ((m = re.exec(text))) {
      const snippet = windowAround(text, m.index, 180, 80);
      if (SANITIZING_BOX.test(snippet)) continue;
      hits.push({ rel: rel, kind: "tsx-render", snippet: m[0] });
    }
  }
  return hits;
}

export function checkRawErrorLeaks(cwd) {
  const base = cwd || root;
  const files = [];
  walk(join(base, "app"), files);
  const hits = [];
  for (let i = 0; i < files.length; i++) {
    const rel = posix(relative(base, files[i]));
    let src;
    try {
      src = readFileSync(files[i], "utf8");
    } catch {
      continue;
    }
    const found = scanSource(rel, src);
    for (let j = 0; j < found.length; j++) hits.push(found[j]);
  }
  return hits;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const hits = checkRawErrorLeaks();
  if (hits.length) {
    console.error("raw error leak lint failed (" + hits.length + "):");
    for (let i = 0; i < hits.length; i++) {
      console.error("  " + hits[i].rel + "  [" + hits[i].kind + "]  " + hits[i].snippet);
    }
    process.exit(1);
  }
  console.log("raw error leak lint ok");
}
