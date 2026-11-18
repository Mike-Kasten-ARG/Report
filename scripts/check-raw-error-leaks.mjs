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
  "app/api/admin/ar/balance/audit/route.ts",
  "app/api/admin/ar/balance/route.ts",
  "app/api/admin/ar/invoices/[id]/mark-paid/route.ts",
  "app/api/admin/ar/invoices/[id]/pdf/route.ts",
  "app/api/admin/ar/invoices/[id]/send/route.ts",
  "app/api/admin/ar/invoices/[id]/undo-paid/route.ts",
  "app/api/admin/ar/invoices/[id]/void/route.ts",
  "app/api/admin/ar/invoices/route.ts",
  "app/api/admin/ar/ledger/route.ts",
  "app/api/admin/ar/payables/[id]/void/route.ts",
  "app/api/admin/ar/payables/route.ts",
  "app/api/admin/ar/run/route.ts",
  "app/api/admin/ar/summary/route.ts",
  "app/api/admin/ar/templates/[id]/route.ts",
  "app/api/admin/ar/templates/route.ts",
  "app/api/admin/ar/tenants/route.ts",
  "app/api/open-orders/backorders/route.ts",
  "app/api/open-orders/route.ts",
  "app/api/quotes/customers/route.ts",
  "app/api/quotes/route.ts",
]);

export const PREFIX_ALLOWLIST = [];

const SAFE_STATUS = /\bstatus:\s*(?:400|401|403|404|409|422|503)\b/;
const SAFE_TERNARY = /\?\s*(?:400|401|403|404|409|422|503)\s*:\s*(?:400|401|403|404|409|422|503)\b/;
const TENANT_AUTH_STATUS = /\bstatus:\s*(?:e|err|error)\.status\b/;
const HELPER_STATUS =
  /\bstatus:\s*(?:collectionsSetupHttpStatus|crmRouteStatus|crmFollowUpHttpStatus|crmFollowUpCompleteHttpStatus)\(/;
const GATED_VAR_STATUS = /\b(?:__status|status)\s*===\s*503\s*\|\|\s*(?:__status|status)\s*<\s*500\b/;

const JSON_LEAK_VALUE =
  /error:\s*(?:(?:e|err|error)\.message|String\(\s*(?:e|err|error)(?:\.message)?\s*\)|(?:e|err|error)\s*&&\s*(?:e|err|error)\.message)/;

const JSON_MSG_VALUE = /error:\s*(?:msg|message|humanCollectorError\(msg\))\b/;
const JSON_LOADER_VALUE = /error:\s*(?:fail|loaded|data|summary)\.error\b/;

const TSX_RENDER_LEAK =
  /\{(?:String\(\s*(?:error|e|err)\s*\)|(?:error|err|e)\.message|msg)\}/;

const SANITIZING_BOX =
  /(?:AskMikeAdminErrorState|UiError|CrmUiError|CardError|BuilderError|Mikes360Error|Mikes360Retry|PickOneOrFallback)\b/;

function posix(file) {
  return file.split("\\").join("/");
}

function allowed(rel) {
  return FILE_ALLOWLIST.has(rel);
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

function lastCallStart(text, index) {
  const jsonAt = text.lastIndexOf("NextResponse.json", index);
  const demoAt = text.lastIndexOf("demoJson(", index);
  return Math.max(jsonAt, demoAt);
}

function extractParenCall(text, keywordIndex) {
  if (keywordIndex < 0) return "";
  const open = text.indexOf("(", keywordIndex);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return text.slice(keywordIndex, i + 1);
    }
  }
  return text.slice(keywordIndex, Math.min(text.length, keywordIndex + 400));
}

function jsonCallSafe(callSrc, preamble) {
  if (!callSrc) return false;
  if (SAFE_STATUS.test(callSrc)) return true;
  if (SAFE_TERNARY.test(callSrc)) return true;
  if (TENANT_AUTH_STATUS.test(callSrc)) return true;
  if (HELPER_STATUS.test(callSrc)) return true;
  if (/\bstatus:\s*(?:__status|status)\b/.test(callSrc) && GATED_VAR_STATUS.test(String(preamble || "") + callSrc)) {
    return true;
  }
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
      const callStart = lastCallStart(text, m.index);
      if (callStart < 0) continue;
      const callSrc = extractParenCall(text, callStart);
      if (m.index < callStart || m.index > callStart + callSrc.length) continue;
      const preamble = text.slice(Math.max(0, callStart - 220), callStart);
      if (jsonCallSafe(callSrc, preamble)) continue;
      hits.push({ rel: rel, kind: "route-json", snippet: m[0] });
    }
    const msgRe = new RegExp(JSON_MSG_VALUE.source, "g");
    while ((m = msgRe.exec(text))) {
      const callStart = lastCallStart(text, m.index);
      if (callStart < 0) continue;
      const callSrc = extractParenCall(text, callStart);
      if (m.index < callStart || m.index > callStart + callSrc.length) continue;
      const preamble = text.slice(Math.max(0, callStart - 220), callStart);
      if (jsonCallSafe(callSrc, preamble)) continue;
      hits.push({ rel: rel, kind: "route-json-msg", snippet: m[0] });
    }
    const loadedRe = new RegExp(JSON_LOADER_VALUE.source, "g");
    while ((m = loadedRe.exec(text))) {
      const callStart = lastCallStart(text, m.index);
      if (callStart < 0) continue;
      const callSrc = extractParenCall(text, callStart);
      if (m.index < callStart || m.index > callStart + callSrc.length) continue;
      const preamble = text.slice(Math.max(0, callStart - 220), callStart);
      if (jsonCallSafe(callSrc, preamble)) continue;
      hits.push({ rel: rel, kind: "route-json-loaded", snippet: m[0] });
    }
  }

  if (/\.tsx$/.test(rel)) {
    const re = new RegExp(TSX_RENDER_LEAK.source, "g");
    let m;
    while ((m = re.exec(text))) {
      const snippet = text.slice(Math.max(0, m.index - 180), Math.min(text.length, m.index + 80));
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
