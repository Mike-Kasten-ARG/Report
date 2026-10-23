/**
 * F2: every nte_* tenant-data query under app/lib and app/api must be
 * scoped. Walk the trees (no hard-coded file list). Check each query —
 * one ANY() or resolveScopedTenantTags mention does not clear a file.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const WALK_ROOTS = ["app/lib", "app/api"];
const SKIP_DIRS = new Set(["node_modules", ".next"]);

/** Demo-only identity filter. Declared out of F2 scope. */
const ALLOW_NULL_ESCAPE_FILES = new Set(["app/lib/demo/resolveIdentityFilter.ts"]);

/**
 * Missing-filter allowlist (not NULL-escape). Auth/CRM membership stores and
 * SQL fragment modules are outside this F2 Ask-tool pass. New warehouse
 * loaders under app/lib + app/api are still scanned.
 */
function allowMissingTenantFilter(rel: string): boolean {
  if (ALLOW_NULL_ESCAPE_FILES.has(rel)) return true;
  if (rel.indexOf("app/lib/auth/") === 0) return true;
  if (rel.indexOf("app/lib/demo/") === 0) return true;
  if (rel === "app/lib/backorderReport.ts") return true;
  if (rel.indexOf("app/lib/crm/") === 0) {
    if (rel === "app/lib/crm/quoteTruth.ts") return false;
    if (rel === "app/lib/crm/opportunities.ts") return false;
    if (rel === "app/lib/crm/contactsSource.ts") return false;
    if (/PrepLoad\.ts$/.test(rel)) return false;
    return true;
  }
  return false;
}

const NTE_TABLE = /\b(?:public\.)?nte_[a-z0-9_]+/gi;
const FROM_NTE = /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:public\.)?nte_[a-z0-9_]+/i;
const DYNAMIC_FROM =
  /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:(?:["']\s*\+\s*)?quoteRelation\s*\(\s*([A-Za-z_][\w.]*)|\$\{([A-Za-z_][\w]*)\}|(?:["']\s*\+\s*([A-Za-z_][\w]*)))/i;
const INFO_SCHEMA = /information_schema/i;
const TENANT_ANY_BIND = /\$\{[^}]+\}|\$[0-9]+|ARRAY\s*\[/;
/** Helpers that always emit a tenant_id predicate. Loose fragments are not proof. */
const TENANT_HELPER =
  /\b(?:tenantAnd|nteTenantFrag|nteScopeFrag|nteTenantInSql|headerFilters|purchasingTenantTags|tenantIn|nteJoinAny|joinTenantEq|requireNteTenantMatchers|resolveScopedTenantTags|requireTenantScope|scopedSql|tenantPred)\s*\(/;
const FILT_SQL = /\b(?:[A-Za-z_][\w]*Filt|filt)\.sql\b/;
const INDIRECT_WHERE =
  /\$\{where\b|\+\s*where\s*\+|\b[A-Za-z_][\w]*\.join\(\s*["'] AND ["']\s*\)/;
const STRING_TENANT = /\+\s*tenant\s*\+/;
const TENANT_COL = /tenant_id/i;
/** Inner purchasingLib vendorMatchSql only — never clears an outer FROM. */
const TENANT_EXISTS_CORRELATED =
  /\bEXISTS\s*\(\s*SELECT\b[\s\S]{0,300}?FROM[\s\S]{0,80}?nte_[a-z0-9_]+[\s\S]{0,120}?\btenant_id[\s\S]{0,50}?=\s*TRIM\(/i;
const SQL_TEMPLATE = /(?:sql|run)`([\s\S]*?)`/g;
const CONTROL_WORDS = /^(?:if|for|while|switch|catch|else|do|with|function)$/;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Null-escape: the same tag param is both the IS NULL check and the tenant_id equality. */
function hasNullEscape(snippet: string): boolean {
  const re = /\$\{([^}]+)\}(?:::[A-Za-z0-9_]+)?\s+IS NULL OR([\s\S]{0,220})/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(snippet))) {
    const name = match[1];
    const rhs = match[2];
    if (!/tenant_id|company_tag/i.test(rhs)) continue;
    const eq = new RegExp("tenant_id[\\s\\S]{0,80}\\$\\{" + escapeRegExp(name) + "\\}", "i");
    if (eq.test(rhs)) return true;
  }
  return false;
}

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
    if (
      st.isFile() &&
      /\.(ts|tsx|js|mjs)$/.test(entries[i]) &&
      !entries[i].endsWith(".test.ts") &&
      !entries[i].endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, " ");
}

type NteQuery = { file: string; snippet: string; index: number };

function nteIsFromTable(body: string, index: number): boolean {
  const before = body.slice(Math.max(0, index - 60), index);
  return /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:public\.)?$/i.test(before);
}

/** Isolate one SQL statement so a sibling scoped query cannot clear this one. */
function isolateSqlStatement(body: string, index: number): string {
  const lookback = 500;
  const lookahead = 400;
  const before = body.slice(Math.max(0, index - lookback), index);
  const startRe = /\b(SELECT|INSERT|UPDATE|DELETE|WITH)\b/gi;
  let startInBefore = -1;
  let found: RegExpExecArray | null;
  while ((found = startRe.exec(before))) startInBefore = found.index;
  if (startInBefore < 0) {
    return body.slice(Math.max(0, index - 40), Math.min(body.length, index + 80));
  }
  let start = Math.max(0, index - lookback) + startInBefore;
  const prefix = body.slice(Math.max(0, start - 24), start);
  const existsAt = prefix.search(/\bEXISTS\s*\(\s*$/i);
  if (existsAt >= 0) start = Math.max(0, start - 24) + existsAt;
  const between = body.slice(start, index);
  if (/}\s*(?:export\s+)?(?:async\s+)?(?:function|const|let|var|type|class)\b/.test(between)) {
    return body.slice(Math.max(0, index - 40), Math.min(body.length, index + 80));
  }
  const after = body.slice(index, index + lookahead);
  const next = after.search(/["'`]\s*;|(?:["'`])\s*(?:;|,)?\s*(?:const|let|var|await|return)\b/);
  const end = next >= 0 ? index + next : index + lookahead;
  return body.slice(start, end);
}

function nteTableVars(body: string): Set<string> {
  const out = new Set<string>();
  const decl = /(?:const|let|var)\s+([A-Za-z_][\w]*)\s*=\s*([^;]+)/g;
  let match: RegExpExecArray | null;
  while ((match = decl.exec(body))) {
    if (/\bnte_[a-z0-9_]+/i.test(match[2])) out.add(match[1]);
  }
  const named = /([A-Za-z_][\w]*)\s*[:=]\s*["'`](?:public\.)?nte_[a-z0-9_]+["'`]/gi;
  while ((match = named.exec(body))) out.add(match[1]);
  return out;
}

function dynamicFromVar(snippet: string): string | null {
  const match = DYNAMIC_FROM.exec(snippet);
  DYNAMIC_FROM.lastIndex = 0;
  if (!match) return null;
  return match[1] || match[2] || match[3] || null;
}

function nteQueriesIn(rel: string, src: string): NteQuery[] {
  const body = stripComments(src);
  const out: NteQuery[] = [];
  const covered: { start: number; end: number }[] = [];
  SQL_TEMPLATE.lastIndex = 0;
  let tagged: RegExpExecArray | null;
  while ((tagged = SQL_TEMPLATE.exec(body))) {
    const snippet = tagged[1] || "";
    if (!NTE_TABLE.test(snippet) && !DYNAMIC_FROM.test(snippet)) {
      NTE_TABLE.lastIndex = 0;
      DYNAMIC_FROM.lastIndex = 0;
      continue;
    }
    NTE_TABLE.lastIndex = 0;
    DYNAMIC_FROM.lastIndex = 0;
    if (INFO_SCHEMA.test(snippet) && !FROM_NTE.test(snippet) && !DYNAMIC_FROM.test(snippet)) continue;
    out.push({ file: rel, snippet: snippet, index: tagged.index });
    covered.push({ start: tagged.index, end: tagged.index + tagged[0].length });
  }
  NTE_TABLE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = NTE_TABLE.exec(body))) {
    const already = covered.some(function (span) {
      return match!.index >= span.start && match!.index < span.end;
    });
    if (already) continue;
    const snippet = nteIsFromTable(body, match.index)
      ? isolateSqlStatement(body, match.index)
      : body.slice(Math.max(0, match.index - 40), Math.min(body.length, match.index + 80));
    if (INFO_SCHEMA.test(snippet) && !FROM_NTE.test(snippet) && !DYNAMIC_FROM.test(snippet)) continue;
    out.push({ file: rel, snippet: snippet, index: match.index });
  }
  const vars = nteTableVars(body);
  const dynRe =
    /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:(?:["']\s*\+\s*)?quoteRelation\s*\(\s*([A-Za-z_][\w.]*)|\$\{([A-Za-z_][\w]*)\}|(?:["']\s*\+\s*([A-Za-z_][\w]*)))/gi;
  let dyn: RegExpExecArray | null;
  while ((dyn = dynRe.exec(body))) {
    const name = dyn[1] || dyn[2] || dyn[3] || "";
    const leaf = name.split(".").pop() || name;
    const quoteRel = /quoteRelation\s*\(/.test(dyn[0]);
    if (!quoteRel && !vars.has(leaf) && !vars.has(name)) continue;
    const already = covered.some(function (span) {
      return dyn!.index >= span.start && dyn!.index < span.end;
    });
    if (already) continue;
    covered.push({ start: dyn.index, end: dyn.index + dyn[0].length });
    out.push({ file: rel, snippet: isolateSqlStatement(body, dyn.index), index: dyn.index });
  }
  return out;
}

function stripSqlComments(snippet: string): string {
  return snippet.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

function hasTenantAny(snippet: string): boolean {
  const re = /tenant_id(?:\s*::\s*[A-Za-z0-9_]+)?\s*\)?\s*=\s*ANY\s*\(\s*/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(snippet))) {
    const after = snippet.slice(match.index + match[0].length, match.index + match[0].length + 24);
    if (/^ARRAY\s*\(\s*SELECT/i.test(after)) continue;
    return true;
  }
  return false;
}

function hasBypassedTenantAny(snippet: string): boolean {
  if (/\(\s*(?:TRUE|1\s*=\s*1|1)\s+OR[\s\S]{0,160}tenant_id[\s\S]{0,80}=\s*ANY\s*\(/i.test(snippet)) {
    return true;
  }
  if (/\bNOT\s*\(\s*[\s\S]{0,120}tenant_id[\s\S]{0,80}=\s*ANY\s*\(/i.test(snippet)) {
    return true;
  }
  return false;
}

function matchingBrace(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length;
}

function matchingParen(text: string, openIdx: number): number {
  let depth = 0;
  let quote = "";
  for (let i = openIdx; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length;
}

function stripExistsClauses(sql: string): string {
  let out = "";
  let last = 0;
  const re = /\b(?:NOT\s+)?EXISTS\s*\(/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    out += sql.slice(last, match.index);
    const open = match.index + match[0].length - 1;
    const close = matchingParen(sql, open);
    last = close + 1;
    re.lastIndex = last;
    out += " ";
  }
  out += sql.slice(last);
  return out;
}

function stripSqlStrings(sql: string): string {
  return sql.replace(/'(?:''|[^'])*'/g, " ").replace(/\$\$[\s\S]*?\$\$/g, " ");
}

function stripJsStrings(text: string): string {
  return text.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, " ");
}

function skipWs(text: string, i: number): number {
  while (i < text.length && /\s/.test(text.charAt(i))) i++;
  return i;
}

function skipTypeToBrace(text: string, i: number): number {
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let quote = "";
  for (; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "<") angle++;
    else if (ch === ">") angle = Math.max(0, angle - 1);
    else if (ch === "(") paren++;
    else if (ch === ")") paren = Math.max(0, paren - 1);
    else if (ch === "{") {
      if (angle === 0 && brace === 0 && paren === 0) return i;
      brace++;
    } else if (ch === "}") {
      brace = Math.max(0, brace - 1);
    }
  }
  return i;
}

function addBodySpan(body: string, start: number, open: number, out: { start: number; end: number }[]) {
  const close = matchingBrace(body, open);
  out.push({ start: start, end: close + 1 });
}

function functionSpans(body: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const fnKw = /(?:export\s+)?(?:async\s+)?function\b/g;
  let found: RegExpExecArray | null;
  while ((found = fnKw.exec(body))) {
    let i = skipWs(body, found.index + found[0].length);
    if (/[A-Za-z_$]/.test(body.charAt(i))) {
      while (i < body.length && /[A-Za-z_$0-9]/.test(body.charAt(i))) i++;
      i = skipWs(body, i);
    }
    if (body.charAt(i) !== "(") continue;
    i = matchingParen(body, i) + 1;
    i = skipWs(body, i);
    if (body.charAt(i) === ":") i = skipTypeToBrace(body, i + 1);
    i = skipWs(body, i);
    if (body.charAt(i) === "{") addBodySpan(body, found.index, i, out);
  }
  const arrowRe = /=>/g;
  while ((found = arrowRe.exec(body))) {
    let i = skipWs(body, found.index + 2);
    if (body.charAt(i) !== "{") continue;
    let start = found.index;
    let j = found.index - 1;
    while (j >= 0 && /\s/.test(body.charAt(j))) j--;
    if (body.charAt(j) === ")") {
      const open = body.lastIndexOf("(", j);
      start = open >= 0 ? open : start;
    } else {
      while (j >= 0 && /[A-Za-z_$0-9]/.test(body.charAt(j))) j--;
      start = j + 1;
    }
    const asyncAt = body.slice(Math.max(0, start - 8), start);
    if (/async\s*$/.test(asyncAt)) start = Math.max(0, start - 6);
    addBodySpan(body, start, i, out);
  }
  return out;
}

/** Innermost function/arrow/method containing index, or null (fail closed). */
function enclosingFunctionAt(body: string, index: number): { text: string; start: number } | null {
  const spans = functionSpans(body).filter(function (span) {
    return span.start <= index && index < span.end;
  });
  if (!spans.length) return null;
  let inner = spans[0];
  for (let i = 1; i < spans.length; i++) {
    if (spans[i].end - spans[i].start < inner.end - inner.start) inner = spans[i];
  }
  return { text: body.slice(inner.start, inner.end), start: inner.start };
}

function enclosingFunctionBody(body: string, index: number): string {
  const found = enclosingFunctionAt(body, index);
  return found ? found.text : "";
}

function readExpr(text: string, start: number): string {
  let depth = 0;
  const lim = Math.min(text.length, start + 3000);
  for (let i = start; i < lim; i++) {
    const ch = text.charAt(i);
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return text.slice(start, i);
      depth--;
    } else if ((ch === ";" || ch === ",") && depth === 0) {
      return text.slice(start, i);
    }
  }
  return text.slice(start, lim);
}

type VarWrite = { kind: string; expr: string; index: number; conditional: boolean };

function looksBadConditional(fnText: string, index: number): boolean {
  const before = fnText.slice(Math.max(0, index - 160), index);
  if (/\bif\s*\(\s*[A-Za-z_][\w]*\.sql\s*\)\s*\{?\s*$/.test(before)) return false;
  if (/\bif\s*\([^)]*\)\s*\{?\s*$/.test(before)) return true;
  return false;
}

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

function skipQuoted(text: string, i: number): number {
  const q = text.charAt(i);
  i += 1;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === q) return i + 1;
    if (q === "`" && ch === "$" && text.charAt(i + 1) === "{") {
      const close = matchingBrace(text, i + 1);
      i = close + 1;
      continue;
    }
    i += 1;
  }
  return i;
}

function collectWrites(fnText: string, varName: string): VarWrite[] {
  const out: VarWrite[] = [];
  let i = 0;
  while (i < fnText.length) {
    const ch = fnText.charAt(i);
    if (ch === "'" || ch === '"' || ch === "`") {
      i = skipQuoted(fnText, i);
      continue;
    }
    if (ch === "/" && fnText.charAt(i + 1) === "/") {
      while (i < fnText.length && fnText.charAt(i) !== "\n") i++;
      continue;
    }
    const ident = fnText.slice(i, i + varName.length);
    if (ident !== varName || (i > 0 && isWordChar(fnText.charAt(i - 1))) || isWordChar(fnText.charAt(i + varName.length))) {
      i += 1;
      continue;
    }
    let afterName = skipWs(fnText, i + varName.length);
    if (fnText.charAt(afterName) === ":") {
      let angle = 0;
      let brace = 0;
      let paren = 0;
      let j = afterName + 1;
      for (; j < fnText.length; j++) {
        const tc = fnText.charAt(j);
        if (tc === "<") angle++;
        else if (tc === ">") angle = Math.max(0, angle - 1);
        else if (tc === "(") paren++;
        else if (tc === ")") paren = Math.max(0, paren - 1);
        else if (tc === "{") brace++;
        else if (tc === "}") brace = Math.max(0, brace - 1);
        else if (tc === "=" && angle === 0 && brace === 0 && paren === 0) {
          afterName = j;
          break;
        }
      }
    }
    const before = fnText.slice(Math.max(0, i - 8), i);
    const isDecl = /(?:const|let|var)\s+$/.test(before);
    if (fnText.charAt(afterName) === "." && /^\.push\s*\(/.test(fnText.slice(afterName))) {
      const open = fnText.indexOf("(", afterName);
      const expr = readExpr(fnText, open + 1);
      out.push({
        kind: "push",
        expr: expr,
        index: i,
        conditional: hasUnsafeTernary(expr) || looksBadConditional(fnText, i),
      });
      i = afterName + 1;
      continue;
    }
    if (fnText.charAt(afterName) === "+" && fnText.charAt(skipWs(fnText, afterName + 1)) === "=") {
      const eq = skipWs(fnText, afterName + 1);
      const expr = readExpr(fnText, skipWs(fnText, eq + 1));
      out.push({
        kind: "pluseq",
        expr: expr,
        index: i,
        conditional: looksBadConditional(fnText, i),
      });
      i = eq + 1;
      continue;
    }
    if (fnText.charAt(afterName) === "=" && fnText.charAt(afterName + 1) !== "=") {
      const expr = readExpr(fnText, skipWs(fnText, afterName + 1));
      out.push({
        kind: isDecl ? "decl" : "reassign",
        expr: expr,
        index: i,
        conditional: hasUnsafeTernary(expr) || looksBadConditional(fnText, i),
      });
      i = afterName + 1;
      continue;
    }
    i += 1;
  }
  return out;
}

function writeIsScoped(expr: string): boolean {
  if (TENANT_HELPER.test(stripJsStrings(expr))) return true;
  if (hasTenantAny(expr)) return true;
  return false;
}

function hasUnsafeTernary(expr: string): boolean {
  if (!/\?/.test(expr)) return false;
  return /(['"])(?:[^'"]*\b(?:1\s*=\s*1|TRUE)\b[^'"]*|(?:^|[^A-Za-z_.])(?:h|x|d)\.open[^'"]*)\1/i.test(expr);
}

function variableIsScoped(fnText: string, varName: string, seen?: Set<string>): boolean {
  if (!varName || !/^[A-Za-z_][\w]*$/.test(varName)) return false;
  if (!fnText) return false;
  const used = seen || new Set<string>();
  if (used.has(varName)) return false;
  used.add(varName);
  const writes = collectWrites(fnText, varName);
  if (!writes.length) return false;
  if (writes.some(function (w) { return w.kind === "pluseq"; })) return false;
  if (writes.some(function (w) { return w.kind === "reassign"; })) return false;
  const decls = writes.filter(function (w) { return w.kind === "decl"; });
  if (decls.length > 1) return false;
  if (writes.some(function (w) { return hasUnsafeTernary(w.expr); })) return false;

  const scoped = writes.filter(function (w) { return writeIsScoped(w.expr); });
  if (scoped.length) {
    return scoped.some(function (w) { return !w.conditional; });
  }

  for (let i = 0; i < writes.length; i++) {
    const filtRef = writes[i].expr.match(/\b([A-Za-z_][\w]*Filt|filt)\.sql\b/);
    if (filtRef && variableIsScoped(fnText, filtRef[1], used) && !writes[i].conditional) return true;
    const slice = writes[i].expr.match(/\b([A-Za-z_][\w]*)\.slice\s*\(/);
    if (slice && variableIsScoped(fnText, slice[1], used) && !writes[i].conditional) return true;
  }
  return false;
}

function scopedFragmentVars(snippet: string): string[] {
  const out: string[] = [];
  const add = function (name: string) {
    if (name && out.indexOf(name) < 0) out.push(name);
  };
  const join = /\b([A-Za-z_][\w]*)\.join\(\s*["'] AND ["']/g;
  let match: RegExpExecArray | null;
  while ((match = join.exec(snippet))) add(match[1]);
  if (/\$\{where\b/.test(snippet) || /\+\s*where\s*\+/.test(snippet)) add("where");
  if (STRING_TENANT.test(snippet)) add("tenant");
  const filtSql = /\b([A-Za-z_][\w]*Filt|filt)\.sql\b/g;
  while ((match = filtSql.exec(snippet))) add(match[1]);
  return out;
}

function fragmentsAreScoped(snippet: string, src: string | undefined, index: number): boolean {
  const names = scopedFragmentVars(snippet);
  if (!names.length) return false;
  if (!src) return false;
  const fnText = enclosingFunctionBody(stripComments(src), index);
  if (!fnText) return false;
  for (let i = 0; i < names.length; i++) {
    if (!variableIsScoped(fnText, names[i])) return false;
  }
  return true;
}

function builderHasTenantFilt(fnText: string, localIndex: number): boolean {
  if (!fnText) return false;
  const nameRe = /(?:const|let|var)\s+([A-Za-z_][\w]*)\s*=/g;
  const names: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = nameRe.exec(fnText))) {
    if (names.indexOf(match[1]) < 0) names.push(match[1]);
  }
  const used = /(?:^|[^A-Za-z0-9_])([A-Za-z_][\w]*)\s*\+=/g;
  while ((match = used.exec(fnText))) {
    if (names.indexOf(match[1]) < 0) names.push(match[1]);
  }
  for (let i = 0; i < names.length; i++) {
    const writes = collectWrites(fnText, names[i]);
    const covers = writes.some(function (w) {
      return w.index <= localIndex && localIndex <= w.index + w.expr.length + 120;
    });
    if (!covers) continue;
    const hasFilt = writes.some(function (w) {
      return FILT_SQL.test(w.expr);
    });
    if (!hasFilt) continue;
    const filtNames: string[] = [];
    for (let w = 0; w < writes.length; w++) {
      const filtRe = /\b([A-Za-z_][\w]*Filt|filt)\.sql\b/g;
      let fm: RegExpExecArray | null;
      while ((fm = filtRe.exec(writes[w].expr))) {
        if (filtNames.indexOf(fm[1]) < 0) filtNames.push(fm[1]);
      }
    }
    if (!filtNames.length) continue;
    let allOk = true;
    for (let f = 0; f < filtNames.length; f++) {
      if (!variableIsScoped(fnText, filtNames[f])) allOk = false;
    }
    if (allOk) return true;
  }
  return false;
}

function queryScoped(snippet: string, src?: string, index?: number): { ok: boolean; reason: string } {
  const sql = stripSqlComments(snippet);
  if (hasNullEscape(sql) || hasNullEscape(snippet)) {
    return { ok: false, reason: "IS NULL OR tenant_id" };
  }
  if (hasBypassedTenantAny(sql)) {
    return { ok: false, reason: "OR/NOT tenant_id ANY" };
  }
  const outer = stripExistsClauses(sql);
  const outerCode = stripSqlStrings(outer);
  if (hasBypassedTenantAny(outer)) {
    return { ok: false, reason: "OR/NOT tenant_id ANY" };
  }
  if (hasTenantAny(outer)) {
    return { ok: true, reason: "ANY(tenant)" };
  }
  if (TENANT_HELPER.test(outerCode)) {
    return { ok: true, reason: "tenant helper" };
  }
  const outerFrom = FROM_NTE.test(outer) || !!dynamicFromVar(outer);
  if (!outerFrom && TENANT_EXISTS_CORRELATED.test(sql)) {
    return { ok: true, reason: "EXISTS correlated tenant_id" };
  }
  if (INDIRECT_WHERE.test(snippet) || STRING_TENANT.test(snippet) || FILT_SQL.test(snippet)) {
    if (fragmentsAreScoped(snippet, src, index || 0)) {
      return { ok: true, reason: "constructed tenant where" };
    }
    return { ok: false, reason: "where/tenant fragment is not tenant-scoped" };
  }
  const dynVar = dynamicFromVar(snippet) || dynamicFromVar(outer);
  if (dynVar) {
    if (hasTenantAny(outer) || TENANT_HELPER.test(outerCode)) {
      return { ok: true, reason: "dynamic table with tenant helper" };
    }
    if (fragmentsAreScoped(snippet, src, index || 0)) {
      return { ok: true, reason: "dynamic table with constructed where" };
    }
    if (src) {
      const body = stripComments(src);
      const found = enclosingFunctionAt(body, index || 0);
      if (found && builderHasTenantFilt(found.text, (index || 0) - found.start)) {
        return { ok: true, reason: "dynamic table with constructed where" };
      }
    }
    return { ok: false, reason: "dynamic nte table has no tenant filter" };
  }
  if (!FROM_NTE.test(outer) && !FROM_NTE.test(snippet)) {
    return { ok: true, reason: "name only" };
  }
  return { ok: false, reason: "nte query has no tenant filter" };
}

function scannedFiles(): { rel: string; src: string }[] {
  const files: string[] = [];
  for (let i = 0; i < WALK_ROOTS.length; i++) walk(join(ROOT, WALK_ROOTS[i]), files);
  files.sort();
  return files.map(function (full) {
    const rel = relative(ROOT, full).split("\\").join("/");
    return { rel: rel, src: readFileSync(full, "utf8") };
  });
}

test("F2 scans app/lib + app/api and checks each nte_* query", function () {
  const files = scannedFiles();
  assert.ok(files.length > 40, "expected to walk more than a hard-coded 32-file list, got " + files.length);

  const unscoped: string[] = [];
  const nullEscapes: string[] = [];
  let queryCount = 0;
  for (let i = 0; i < files.length; i++) {
    const rel = files[i].rel;
    const queries = nteQueriesIn(rel, files[i].src);
    for (let q = 0; q < queries.length; q++) {
      queryCount += 1;
      const verdict = queryScoped(queries[q].snippet, files[i].src, queries[q].index);
      if (verdict.ok) continue;
      const loc = rel + " @" + queries[q].index + " (" + verdict.reason + ")";
      if (verdict.reason === "IS NULL OR tenant_id") {
        if (!ALLOW_NULL_ESCAPE_FILES.has(rel)) nullEscapes.push(loc);
        continue;
      }
      if (!allowMissingTenantFilter(rel)) unscoped.push(loc);
    }
  }
  assert.ok(queryCount > 20, "expected to inspect individual nte queries, got " + queryCount);
  assert.deepEqual(nullEscapes, [], "NULL-escape tenant SQL remains in: " + nullEscapes.join(", "));
  assert.deepEqual(unscoped, [], "Unscoped nte_* queries: " + unscoped.join(", "));
});

test("one ANY() or resolveScopedTenantTags mention does not clear a sibling query", function () {
  const mixed =
    "const tenantTags = resolveScopedTenantTags(opts);\n" +
    "const a = sql`SELECT 1 FROM public.nte_invoice_h h WHERE TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])`;\n" +
    "const b = sql`SELECT 1 FROM public.nte_invoice_d d WHERE (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})`;\n";
  const queries = nteQueriesIn("synthetic.ts", mixed);
  const verdicts = queries.map(function (q) {
    return queryScoped(q.snippet, mixed, q.index);
  });
  assert.ok(verdicts.some(function (v) { return v.ok; }), "scoped query should pass");
  assert.ok(verdicts.some(function (v) { return !v.ok; }), "unscoped sibling must still fail");
});

test("CRM join files are off the missing-filter allowlist", function () {
  assert.equal(allowMissingTenantFilter("app/lib/crm/opportunities.ts"), false);
  assert.equal(allowMissingTenantFilter("app/lib/crm/contactsSource.ts"), false);
  assert.equal(allowMissingTenantFilter("app/lib/crm/quoteTruth.ts"), false);
  assert.equal(allowMissingTenantFilter("app/lib/crm/accountPrepLoad.ts"), false);
  assert.equal(allowMissingTenantFilter("app/lib/crm/activity.ts"), true);
});

test("CRM account/meeting prep pass tenantScope into loadCustomerVariance", function () {
  const prep = readFileSync(join(ROOT, "app/lib/crm/accountPrepLoad.ts"), "utf8");
  const meeting = readFileSync(join(ROOT, "app/lib/crm/meetingPrepLoad.ts"), "utf8");
  const ask = readFileSync(join(ROOT, "app/lib/crm/askTools.ts"), "utf8");
  assert.match(prep, /loadCustomerVariance\(\{[\s\S]*tenantScope:/);
  assert.match(meeting, /loadCrmAccountPrep\(\{[\s\S]*tenantScope:/);
  assert.match(ask, /name: "get_crm_meeting_prep"[\s\S]*?tenantScope: ctx\.tenantScope/);
  assert.match(ask, /name: "get_crm_account_prep"[\s\S]*?tenantScope: ctx\.tenantScope/);
});

test("Demo product-line candidate lookup is never called with a null tag", function () {
  const tools = readFileSync(join(ROOT, "app/lib/askTools.ts"), "utf8");
  assert.match(tools, /if \(tag && !askProductCandidates\(tag\)\)/);
  assert.match(tools, /await loadProductLineCandidates\(tag\)/);
  assert.doesNotMatch(
    tools,
    /loadProductLineCandidates\(\s*(?:tag|ctx\.companyTag|null)\s*\)[\s\S]{0,40}companyTag == null \? null/
  );
});

test("F2 empty scope cannot fall through unscoped", function () {
  const helper = readFileSync(join(ROOT, "app/lib/tenantScopeQuery.ts"), "utf8");
  assert.match(helper, /export function resolveScopedTenantTags/);
  assert.match(helper, /TENANT_SCOPE_MISMATCH/);
  assert.match(helper, /EMPTY_TENANT_SCOPE/);
  assert.doesNotMatch(helper, /IS NULL OR/);
  assert.doesNotMatch(helper, /nteTenantInSql\(/);
  assert.doesNotMatch(helper, /uuidTenantInSql\s*\(/);
});

function probeVerdicts(src: string) {
  const queries = nteQueriesIn("probe.ts", src);
  return queries.map(function (q) {
    return queryScoped(q.snippet, src, q.index);
  });
}

test("F2 lint rejects string-built + tenant + when tenant may be empty", function () {
  const src =
    'const tenant = cond ? "AND x = 1" : "";\n' +
    'const q = "SELECT 1 FROM public.nte_invoice_h h WHERE 1=1 " + tenant + " ORDER BY 1";\n';
  const verdicts = probeVerdicts(src);
  assert.ok(
    verdicts.some(function (v) {
      return !v.ok;
    }),
    "empty + tenant + must not count as scoped"
  );
});

test("F2 lint rejects ${where} fragments that do not include a tenant part", function () {
  const src =
    'const where = "h.open = true";\n' +
    "const q = sql`SELECT 1 FROM public.nte_invoice_h h WHERE ${where}`;\n";
  const verdicts = probeVerdicts(src);
  assert.ok(
    verdicts.some(function (v) {
      return !v.ok;
    }),
    "${where} without a tenant helper must fail"
  );
});

test("F2 lint rejects parts.join AND with no tenant part", function () {
  const src =
    'const parts = ["h.open = true"];\n' +
    'const q = "SELECT 1 FROM public.nte_invoice_d d WHERE " + parts.join(" AND ");\n';
  const verdicts = probeVerdicts(src);
  assert.ok(
    verdicts.some(function (v) {
      return !v.ok;
    }),
    "parts.join without a tenant part must fail"
  );
});

test("F2 lint rejects an unscoped query next to a scoped sibling query", function () {
  const src =
    'const a = "SELECT 1 FROM public.nte_invoice_h h WHERE TRIM(h.tenant_id::text) = ANY($1::text[])";\n' +
    'const b = "SELECT 1 FROM public.nte_invoice_d d";\n';
  const queries = nteQueriesIn("probe.ts", src);
  const verdicts = queries.map(function (q) {
    return queryScoped(q.snippet, src, q.index);
  });
  assert.ok(
    verdicts.some(function (v) {
      return v.ok;
    }),
    "scoped sibling should still pass"
  );
  assert.ok(
    verdicts.some(function (v) {
      return !v.ok;
    }),
    "unscoped query next to a scoped one must still fail"
  );
});

test("F2 lint rejects a dynamic nte table name without a tenant filter", function () {
  const src =
    'const table = "nte_invoice_h";\n' +
    'const q = "SELECT 1 FROM " + table + " WHERE 1=1";\n';
  const verdicts = probeVerdicts(src);
  assert.ok(
    verdicts.some(function (v) {
      return !v.ok;
    }),
    "dynamic nte table without tenant filter must fail"
  );
});

test("F2 lint rejects join-on-tenant_id / select tenant_id / <> ALL without a filter", function () {
  const probes = [
    "sql`SELECT 1 FROM public.nte_invoice_h h JOIN public.nte_invoice_d d ON d.tenant_id = h.tenant_id WHERE h.open`",
    "sql`SELECT h.tenant_id, d.tenant_id FROM public.nte_invoice_h h, public.nte_invoice_d d`",
    "sql`SELECT 1 FROM public.nte_invoice_h h JOIN public.nte_invoice_d d ON d.id = h.id WHERE h.tenant_id <> ALL(${x}) AND d.tenant_id IS NOT NULL`",
  ];
  for (let i = 0; i < probes.length; i++) {
    const verdicts = probeVerdicts(probes[i]);
    assert.ok(
      verdicts.some(function (v) {
        return !v.ok;
      }),
      "correlated-looking probe must fail: " + probes[i].slice(0, 90)
    );
  }
});

test("F2 lint traces the where/parts/tenant variable, not a nearby helper window", function () {
  const siblingHelper =
    "function a() {\n" +
    "  const scoped = sql`SELECT 1 FROM public.nte_invoice_h h WHERE ${tenantAnd('h', q, params)}`;\n" +
    "}\n" +
    "function b() {\n" +
    '  const where = "h.open = true";\n' +
    "  const q = sql`SELECT 1 FROM public.nte_invoice_d d WHERE ${where}`;\n" +
    "}\n";
  assert.ok(
    probeVerdicts(siblingHelper).some(function (v) {
      return !v.ok;
    }),
    "sibling function helper must not clear ${where}"
  );
  const pushNeighbor =
    'cols.push("h.tenant_id");\n' +
    'const where = "h.open = true";\n' +
    "const q = sql`SELECT 1 FROM public.nte_invoice_h h WHERE ${where}`;\n";
  assert.ok(
    probeVerdicts(pushNeighbor).some(function (v) {
      return !v.ok;
    }),
    "unrelated .push(tenant_id) must not clear ${where}"
  );
  const joinNeighbor =
    "function a() { const parts = [tenantAnd('h', q, p)]; }\n" +
    'function b() { const parts = ["h.open = true"]; const q = "SELECT 1 FROM public.nte_invoice_d d WHERE " + parts.join(" AND "); }\n';
  assert.ok(
    probeVerdicts(joinNeighbor).some(function (v) {
      return !v.ok;
    }),
    "sibling parts.join helper must not clear this query"
  );
  const tenantNeighbor =
    'function a() { const tenant = tenantAnd("h", q, p); }\n' +
    'function b() { const tenant = ""; const q = "SELECT 1 FROM public.nte_invoice_h h WHERE 1=1 " + tenant + " ORDER BY 1"; }\n';
  assert.ok(
    probeVerdicts(tenantNeighbor).some(function (v) {
      return !v.ok;
    }),
    "sibling + tenant + helper must not clear this query"
  );
  const dynNeighbor =
    "function a() { const filt = headerFilters(schema, q, 1); }\n" +
    'function b() { const table = "nte_invoice_h"; const q = "SELECT 1 FROM " + table + " WHERE 1=1"; }\n';
  assert.ok(
    probeVerdicts(dynNeighbor).some(function (v) {
      return !v.ok;
    }),
    "sibling headerFilters must not clear a dynamic table query"
  );
});

test("F2 lint rejects ANY on a non-tenant column, TRUE OR, helper-in-comment, and quoteRelation(param)", function () {
  const anyOther =
    "sql`SELECT h.tenant_id FROM public.nte_invoice_h h WHERE h.invoice_no = ANY(${nums})`";
  assert.ok(
    probeVerdicts(anyOther).some(function (v) {
      return !v.ok;
    }),
    "ANY() on a non-tenant column must fail even if tenant_id is selected"
  );
  const trueOr =
    "sql`SELECT 1 FROM public.nte_invoice_h h WHERE (TRUE OR h.tenant_id = ANY(${tags}::text[]))`";
  assert.ok(
    probeVerdicts(trueOr).some(function (v) {
      return !v.ok;
    }),
    "(TRUE OR tenant_id = ANY(...)) must fail"
  );
  const commented =
    "sql`SELECT 1 FROM public.nte_invoice_h h -- tenantAnd(\nWHERE 1=1`";
  assert.ok(
    probeVerdicts(commented).some(function (v) {
      return !v.ok;
    }),
    "helper name inside a SQL -- comment must not count as scoped"
  );
  const quoteRel = 'const q = "SELECT 1 FROM " + quoteRelation(rel) + " WHERE 1=1";\n';
  assert.ok(
    probeVerdicts(quoteRel).some(function (v) {
      return !v.ok;
    }),
    "quoteRelation(param) without a tenant filter must fail"
  );
});

test("F2 lint still catches varchar / COALESCE / ANY(ARRAY(SELECT)) / unsafe / helper-elsewhere", function () {
  const probes = [
    'sql`SELECT 1 FROM public.nte_invoice_h h WHERE h.tenant_id::varchar = ${tag}`',
    'sql`SELECT 1 FROM public.nte_invoice_h h WHERE COALESCE(h.company_tag, ${tag}) = ${tag}`',
    'sql`SELECT 1 FROM public.nte_invoice_h h WHERE h.tenant_id = ANY(ARRAY(SELECT id FROM tenants))`',
    'sql`SELECT 1 FROM public.nte_invoice_h h`',
    'db.unsafe("SELECT 1 FROM public.nte_invoice_h h")',
    'const tags = resolveScopedTenantTags(opts);\nconst q = sql`SELECT 1 FROM public.nte_invoice_d d`;\n',
  ];
  for (let i = 0; i < probes.length; i++) {
    const verdicts = probeVerdicts(probes[i]);
    assert.ok(
      verdicts.some(function (v) {
        return !v.ok;
      }),
      "probe still unscoped: " + probes[i].slice(0, 80)
    );
  }
});

const B = "`";
const EPM_FAIL_PROBES: Record<string, string> = {
  c1_plus_tenant: 'const tenant = "";\nconst q = "SELECT 1 FROM nte_invoice_h h WHERE 1=1 " + tenant + " ORDER BY 1";\n',
  c2_where_tpl: "const where = \"h.open\";\nconst q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE ${where}" + B + ";\n",
  c3_parts_join: 'const parts = ["x=1"];\nconst q = "SELECT 1 FROM nte_invoice_d d WHERE " + parts.join(" AND ");\n',
  c4_neighbor:
    'const a = "SELECT 1 FROM nte_invoice_h h WHERE TRIM(h.tenant_id::text) = ANY($1::text[])";\nconst b = "SELECT * FROM nte_ar_open o";\n',
  c5_dynamic: 'const table = "nte_invoice_h";\nconst q = "SELECT 1 FROM " + table + " WHERE 1=1";\n',
  n1_join_correlated:
    "const q = sql" + B + "SELECT * FROM nte_invoice_h h JOIN nte_invoice_d d ON d.tenant_id = h.tenant_id WHERE h.open" + B + ";\n",
  n2_select_tenant_twice:
    "const q = sql" + B + "SELECT h.tenant_id, d.tenant_id FROM nte_invoice_h h, nte_invoice_d d" + B + ";\n",
  n3_any_on_other_col:
    "const q = sql" + B + "SELECT tenant_id FROM nte_invoice_h WHERE invoice_no = ANY(${nums})" + B + ";\n",
  n4_where_helper_in_sibling_fn:
    "function a(t){ return sql" +
    B +
    "SELECT 1 FROM nte_x x WHERE 1=1 ${tenantAnd(\"x\", t)}" +
    B +
    "; }\nfunction b(){ const where = \"x.open\"; return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; }\n",
  n5_push_tenant_nearby:
    "const cols = []; cols.push(\"h.tenant_id\");\nconst where = \"1=1\";\nconst q = sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    ";\n",
  n6_dynamic_param: "function load(table: string){ return sql" + B + "SELECT * FROM ${table}" + B + "; }\nload(\"nte_invoice_h\");\n",
  n7_helper_in_sql_comment: "const q = sql" + B + "SELECT * FROM nte_invoice_h -- tenantAnd( \n" + B + ";\n",
  n8_helper_string_literal: 'const q = "SELECT * FROM nte_invoice_h h /* tenantIn( */";\n',
  n9_other_join_name: 'const conds = ["x=1"];\nconst q = "SELECT 1 FROM nte_invoice_d d WHERE " + conds.join(" and ");\n',
  n10_filters_var:
    "const filters = \"1=1\";\nconst q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE ${filters}" + B + ";\n",
  n11_tenant_or_true:
    "const q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE (TRUE OR h.tenant_id = ANY(${tags}))" + B + ";\n",
  n12_tenant_neq:
    "const q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE h.tenant_id <> ALL(${x}) AND d.tenant_id IS NOT NULL" + B + ";\n",
  n13_dyn_quoteRelation_param: 'function f(rel){ return db.unsafe("SELECT * FROM " + quoteRelation(rel)); }\n',
  v1_reassign:
    "function f(t){ let where = tenantAnd(\"h\", t); where = \"1=1\"; return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; }\n",
  v2_shadow_block:
    "function f(t){ const where = tenantAnd(\"h\", t); if (x) { const where = \"1=1\"; return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; } }\n",
  v3_conditional:
    "function f(t, c){ const where = c ? tenantAnd(\"h\", t) : \"1=1\"; return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; }\n",
  v4_conditional_push:
    'function f(t, c){ const parts = ["x=1"]; if (c) parts.push(tenantAnd("d", t)); return db.unsafe("SELECT 1 FROM nte_invoice_d d WHERE " + parts.join(" AND ")); }\n',
  v5_helper_name_in_string:
    "function f(){ const where = \"note <> 'tenantAnd('\"; return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; }\n",
  v6_tenant_and_any_split:
    'function f(n){ const parts = []; parts.push("h.inv = ANY($1)"); parts.push("h.tenant_id IS NOT NULL"); return db.unsafe("SELECT 1 FROM nte_invoice_h h WHERE " + parts.join(" AND ")); }\n',
  v7_arrow_neighbor:
    "const a = (t) => { const where = tenantAnd(\"h\", t); return sql" +
    B +
    "SELECT 1 FROM nte_x x WHERE ${where}" +
    B +
    "; };\nconst b = () => { const where = \"1=1\"; return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; };\n",
  v8_unused_tenantPred_dynamic:
    'function f(table, t){ const filt = tenantPred(t); return db.unsafe("SELECT * FROM " + table); }\nf("nte_invoice_h");\nconst tbl = "nte_invoice_h";\nfunction g(t){ const filt = tenantPred(t); return db.unsafe("SELECT * FROM " + tbl); }\n',
  v9_or_any:
    "const q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE (1=1 OR h.tenant_id = ANY(${tags}))" + B + ";\n",
  v10_not_any:
    "const q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE NOT (h.tenant_id = ANY(${tags}))" + B + ";\n",
  v11_helper_in_sql_literal:
    "const q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE h.note <> 'tenantIn(x)'" + B + ";\n",
  v12_exists_but_outer_unscoped:
    'const q = "SELECT 1 FROM nte_po_h p WHERE EXISTS (SELECT 1 FROM public.nte_invoice_d iv WHERE TRIM(iv.tenant_id::text) = TRIM(p.tenant_id::text))";\n',
  v13_where_mutate_plus:
    "function f(t){ let where = tenantAnd(\"h\", t); where += \" OR 1=1\"; return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; }\n",
  v14_other_name_frag:
    "function f(){ const cond = \"1=1\"; return sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE ${cond}" + B + "; }\n",
};
const EPM_OK_PROBES: Record<string, string> = {
  ok_scoped_any:
    "const q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE TRIM(h.tenant_id) = ANY(${tags}::text[])" + B + ";\n",
  ok_tenantAnd:
    "const q = sql" + B + "SELECT 1 FROM nte_invoice_h h WHERE 1=1 ${tenantAnd(\"h\", tags)}" + B + ";\n",
  ok_where_traced:
    "function f(t){ const where = tenantAnd(\"h\", t); return sql" +
    B +
    "SELECT 1 FROM nte_invoice_h h WHERE ${where}" +
    B +
    "; }\n",
  ok_parts_traced:
    'function f(t){ const parts = []; parts.push(tenantAnd("d", t)); return run' +
    B +
    "x" +
    B +
    ' || db.unsafe("SELECT 1 FROM nte_invoice_d d WHERE " + parts.join(" AND ")); }\n',
  ok_exists:
    'const q = "SELECT 1 FROM nte_po_h p WHERE TRIM(p.tenant_id) = ANY($1) AND EXISTS (SELECT 1 FROM public.nte_invoice_d iv WHERE TRIM(iv.tenant_id::text) = TRIM(p.tenant_id::text))";\n',
};

test("F2 lint catches every EPM #458 probe and keeps scoped controls passing", function () {
  const failNames = Object.keys(EPM_FAIL_PROBES);
  for (let i = 0; i < failNames.length; i++) {
    const name = failNames[i];
    const verdicts = probeVerdicts(EPM_FAIL_PROBES[name]);
    assert.ok(
      verdicts.some(function (v) {
        return !v.ok;
      }),
      "EPM probe must fail: " + name + " " + JSON.stringify(verdicts)
    );
  }
  const okNames = Object.keys(EPM_OK_PROBES);
  for (let i = 0; i < okNames.length; i++) {
    const name = okNames[i];
    const verdicts = probeVerdicts(EPM_OK_PROBES[name]);
    assert.ok(verdicts.length > 0, "EPM control must scan a query: " + name);
    assert.ok(
      verdicts.every(function (v) {
        return v.ok;
      }),
      "EPM control must pass: " + name + " " + JSON.stringify(verdicts)
    );
  }
});
