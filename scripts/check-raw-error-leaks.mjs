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
  "app/lib/auth/masterNoTenantApi.ts",
  "app/lib/http/internalError.ts",
  "app/components/admin/AskMikeAdminErrorState.tsx",
  "scripts/check-raw-error-leaks.mjs",
  "scripts/check-raw-error-leaks.test.ts",
]);

/** Function bodies that already sanitize (typed 4xx / generic 500). */
export const SYMBOL_ALLOWLIST = new Set([
  "arErrorResponse",
  "filtersFailedResponse",
  "tenantScopeFailedResponse",
  "tenantAuthErrorResponse",
  "crmMasterClientErrorResponse",
  "managedTenantErrorResponse",
]);

export const PREFIX_ALLOWLIST = [];

const SAFE_TERNARY = /\?\s*(?:400|401|403|404|409|422)\s*:\s*(?:400|401|403|404|409|422)\b/;

const JSON_LEAK_VALUE =
  /error:\s*(?:(?:e|err|error|overlayErr)\.message|String\(\s*(?:e|err|error)(?:\.message)?\s*\)|(?:e|err|error)\s*&&\s*(?:e|err|error)\.message)/;

const JSON_MSG_VALUE = /error:\s*(?:msg|message|humanCollectorError\(msg\))\b/;
const JSON_LOADER_VALUE = /error:\s*(?:fail|loaded|data|summary)\.error(?:\.message)?\b/;
const JSON_DBERROR_VALUE =
  /(?:[A-Za-z_]*Error|skipReason):\s*(?:msg\b|message\b|errText\b|errMsg\b|(?:raw|stored)\b(?!\s*\()|(?:e|err|error)\.message|String\(\s*(?:e|err|error)|(?:e|err|error)\s*&&|\w*DbSetupError\s*\()/;
const JSON_SETUP_FN_VALUE = /error:\s*\w*DbSetupError\s*\(/;
const FIELD_LEAK_VALUE =
  /(?:[A-Za-z_]*Error|skipReason|detail|warnings):\s*(?:msg\b|message\b|errText\b|errMsg\b|(?:raw|stored|text)\b(?!\s*\()|(?:e|err|error)\.message|String\(\s*(?:e|err|error)|(?:e|err|error)\s*&&)/;
const TODO_RAW_CONCAT =
  /\+\s*\(msg\s*\?\s*" "\s*\+\s*msg|\+\s*\(msg\s*\|\|\s*["']table is missing["']\)|\+\s*msg\s*[;)]|\+\s*msg\s*$|\+\s*orig\s*[;)]|\+\s*String\(\s*(?:e|err|error)(?:\.message)?\s*\)|TODO\(backend\)[^;\n`]{0,200}\$\{\s*(?:msg|orig|message|e\.message|String\(\s*e)|TODO\(backend\)[^;\n]{0,80}\+\s*(?:msg|orig|message|e\.message|String\(\s*(?:e|err|error))/m;

const TODO_JOIN =
  /\[\s*[^\]]*(?:TODO|todoSetup)[^\]]*,\s*(?:msg|orig|message|(?:e|err|error)\.message)[^\]]*\]\.join/;
const LIB_ERROR_LEAK =
  /error:\s*(?:msg\b|message\b|(?:e|err|error)\.message|String\(\s*(?:e|err|error)(?:\.message)?\s*\)|data\.error\.message)/;

const WARNINGS_CONCAT =
  /warnings:\s*\[[^\]]*(?:\+|concat\()[^\]]*(?:e|err|error)\.message/;

const DETAIL_HINT_CAUSE =
  /(?:error|detail|hint|notes|summary):\s*(?:e|err|error)\.(?:detail|hint|cause)\b/;

const NOTES_FROM_ERR =
  /(?:notes|summary):\s*(?:[^\n;]{0,80}(?:e|err|error)\.message|[^\n;]{0,80}String\(\s*(?:e|err|error)|["'`][^"'`\n]{0,80}["'`]\s*\+\s*(?:msg|message|orig)\b)/;

const PAGE_ERROR_ASSIGN = /\berror\s*=\s*(?:e|err|error)\.message\b/;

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

function enclosingFunctionName(text, index) {
  const before = String(text || "").slice(0, index);
  const re =
    /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(|(?:export\s+)?(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s*)?(?:function\b|\()/g;
  let last = null;
  let m;
  while ((m = re.exec(before))) last = m[1] || m[2];
  return last;
}

function nearbyTypedAuth(text, index) {
  const before = String(text || "").slice(0, index);
  const re =
    /if\s*\(\s*(?:(?:e|err|error|overlayErr)\s+instanceof\s+TenantAuthError|isUserEmailError\s*\()/g;
  let last = null;
  let m;
  while ((m = re.exec(before))) last = m;
  if (!last) return false;
  const openParen = before.indexOf("(", last.index);
  let depth = 0;
  let condEnd = -1;
  for (let i = openParen; i < before.length; i++) {
    if (before[i] === "(") depth += 1;
    else if (before[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        condEnd = i;
        break;
      }
    }
  }
  if (condEnd < 0) return false;
  const cond = before.slice(openParen, condEnd + 1);
  if (cond.indexOf("||") >= 0) return false;
  let i = condEnd + 1;
  while (i < before.length && /\s/.test(before[i])) i += 1;
  if (i >= before.length) return false;
  if (before[i] !== "{") {
    return false;
  }
  let braces = 0;
  let parens = 0;
  for (let j = i; j < before.length; j++) {
    const ch = before[j];
    if (ch === "(") parens += 1;
    else if (ch === ")") parens -= 1;
    else if (parens === 0) {
      if (ch === "{") braces += 1;
      else if (ch === "}") braces -= 1;
    }
  }
  return braces > 0;
}

function jsonCallSafe(callSrc, text, index) {
  if (!callSrc) return false;
  if (SAFE_TERNARY.test(callSrc)) return true;
  if (nearbyTypedAuth(text, index)) return true;
  return false;
}

function scanJsonPattern(rel, text, pattern, kind, hits, opts) {
  const re = new RegExp(pattern.source, "g");
  let m;
  while ((m = re.exec(text))) {
    const callStart = lastCallStart(text, m.index);
    if (callStart < 0) continue;
    const callSrc = extractParenCall(text, callStart);
    if (m.index < callStart || m.index > callStart + callSrc.length) continue;
    if (SYMBOL_ALLOWLIST.has(enclosingFunctionName(text, m.index))) continue;
    if (!opts || !opts.ignoreSafeStatus) {
      if (jsonCallSafe(callSrc, text, m.index)) continue;
    }
    hits.push({ rel: rel, kind: kind, snippet: m[0] });
  }
}

function clientErrorSecondArgOk(arg) {
  const trimmed = String(arg || "").trim();
  if (!trimmed) return false;
  if (/^["'`]/.test(trimmed)) return true;
  const ident = trimmed.split(/[\s,]/)[0];
  return /^[A-Z][A-Z0-9_.]*$/.test(ident);
}

function scanCrmClientErrorLiterals(rel, text, hits) {
  const re = /\bclientError\s*\(/g;
  let m;
  while ((m = re.exec(text))) {
    const call = extractParenCall(text, m.index);
    const open = call.indexOf("(");
    if (open < 0) continue;
    const inner = call.slice(open + 1, call.length - 1);
    let depth = 0;
    let comma = -1;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
      else if (ch === "," && depth === 0) {
        comma = i;
        break;
      }
    }
    if (comma < 0) continue;
    const second = inner.slice(comma + 1).trim();
    if (clientErrorSecondArgOk(second)) continue;
    hits.push({ rel: rel, kind: "crm-client-error-dynamic", snippet: call.slice(0, 80) });
  }
}

export function scanSource(rel, src) {
  const hits = [];
  if (allowed(rel)) return hits;
  const text = stripComments(src);

  if (rel.indexOf("app/api/") === 0 && /\/route\.ts$/.test(rel)) {
    scanJsonPattern(rel, text, JSON_LEAK_VALUE, "route-json", hits);
    scanJsonPattern(rel, text, JSON_MSG_VALUE, "route-json-msg", hits);
    scanJsonPattern(rel, text, JSON_LOADER_VALUE, "route-json-loaded", hits);
    scanJsonPattern(rel, text, JSON_DBERROR_VALUE, "route-json-dberror", hits, { ignoreSafeStatus: true });
    scanJsonPattern(rel, text, JSON_SETUP_FN_VALUE, "route-json-setupfn", hits, { ignoreSafeStatus: true });
  }

  if (/\.(ts|tsx)$/.test(rel) && !/\.test\.(ts|tsx)$/.test(rel)) {
    const fieldRe = new RegExp(FIELD_LEAK_VALUE.source, "g");
    let fieldMatch;
    while ((fieldMatch = fieldRe.exec(text))) {
      hits.push({ rel: rel, kind: "field-error", snippet: fieldMatch[0] });
    }
  }

  if (
    (rel.indexOf("app/lib/crm/") === 0 || rel.indexOf("app/api/crm/") === 0) &&
    /\.(ts|tsx)$/.test(rel) &&
    !/\.test\.(ts|tsx)$/.test(rel)
  ) {
    scanCrmClientErrorLiterals(rel, text, hits);
  }

  if (rel.indexOf("app/lib/") === 0 && /\.ts$/.test(rel) && !/\.test\.ts$/.test(rel)) {
    const concatRe = new RegExp(TODO_RAW_CONCAT.source, "g");
    let concatMatch;
    while ((concatMatch = concatRe.exec(text))) {
      hits.push({ rel: rel, kind: "todo-concat", snippet: concatMatch[0].slice(0, 80) });
    }
    const libErrRe = new RegExp(LIB_ERROR_LEAK.source, "g");
    let libErrMatch;
    while ((libErrMatch = libErrRe.exec(text))) {
      if (SYMBOL_ALLOWLIST.has(enclosingFunctionName(text, libErrMatch.index))) continue;
      if (nearbyTypedAuth(text, libErrMatch.index)) continue;
      hits.push({ rel: rel, kind: "lib-error-message", snippet: libErrMatch[0] });
    }
    const extra = [
      { re: TODO_JOIN, kind: "todo-concat" },
      { re: WARNINGS_CONCAT, kind: "warnings-concat" },
      { re: DETAIL_HINT_CAUSE, kind: "detail-hint-cause" },
      { re: NOTES_FROM_ERR, kind: "notes-from-error" },
    ];
    for (let p = 0; p < extra.length; p++) {
      const extraRe = new RegExp(extra[p].re.source, "g");
      let extraMatch;
      while ((extraMatch = extraRe.exec(text))) {
        if (SYMBOL_ALLOWLIST.has(enclosingFunctionName(text, extraMatch.index))) continue;
        if (nearbyTypedAuth(text, extraMatch.index)) continue;
        hits.push({ rel: rel, kind: extra[p].kind, snippet: extraMatch[0].slice(0, 80) });
      }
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
    if (!/\.test\.tsx$/.test(rel)) {
      const assignRe = new RegExp(PAGE_ERROR_ASSIGN.source, "g");
      let assignMatch;
      while ((assignMatch = assignRe.exec(text))) {
        hits.push({ rel: rel, kind: "page-error-assign", snippet: assignMatch[0] });
      }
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
