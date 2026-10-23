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
    return rel !== "app/lib/crm/quoteTruth.ts" && !/PrepLoad\.ts$/.test(rel);
  }
  return false;
}

const NTE_TABLE = /\b(?:public\.)?nte_[a-z0-9_]+/gi;
const FROM_NTE = /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:public\.)?nte_[a-z0-9_]+/i;
const INFO_SCHEMA = /information_schema/i;
const TENANT_ANY =
  /=\s*ANY\(\s*(?:\$\{[^}]+\}|\$[0-9]+|ARRAY\s*\[)/i;
const TENANT_HELPER =
  /\b(?:tenantAnd|nteTenantFrag|nteScopeFrag|nteTenantInSql|headerFilters|purchasingTenantTags|tenantIn)\s*\(|\bfilt\.sql\b|\+\s*tenant\s*\+|\+\s*where\s*\+|\$\{where\b|\bparts\.join\(\s*["'] AND ["']\s*\)/;
const TENANT_COL = /tenant_id/i;
const SQL_TEMPLATE = /(?:sql|run)`([\s\S]*?)`/g;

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

function nteQueriesIn(rel: string, src: string): NteQuery[] {
  const body = stripComments(src);
  const out: NteQuery[] = [];
  const covered: { start: number; end: number }[] = [];
  SQL_TEMPLATE.lastIndex = 0;
  let tagged: RegExpExecArray | null;
  while ((tagged = SQL_TEMPLATE.exec(body))) {
    const snippet = tagged[1] || "";
    if (!NTE_TABLE.test(snippet)) continue;
    NTE_TABLE.lastIndex = 0;
    if (INFO_SCHEMA.test(snippet) && !FROM_NTE.test(snippet)) continue;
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
    const start = Math.max(0, match.index - 240);
    const end = Math.min(body.length, match.index + 960);
    const snippet = body.slice(start, end);
    if (INFO_SCHEMA.test(snippet) && !FROM_NTE.test(snippet)) continue;
    out.push({ file: rel, snippet: snippet, index: match.index });
  }
  return out;
}

function queryScoped(snippet: string): { ok: boolean; reason: string } {
  if (hasNullEscape(snippet)) {
    return { ok: false, reason: "IS NULL OR tenant_id" };
  }
  if (TENANT_ANY.test(snippet) && TENANT_COL.test(snippet)) {
    return { ok: true, reason: "ANY(tenant)" };
  }
  if (TENANT_HELPER.test(snippet)) {
    return { ok: true, reason: "tenant helper" };
  }
  if (!FROM_NTE.test(snippet)) {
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
      const verdict = queryScoped(queries[q].snippet);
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
    return queryScoped(q.snippet);
  });
  assert.ok(verdicts.some(function (v) { return v.ok; }), "scoped query should pass");
  assert.ok(verdicts.some(function (v) { return !v.ok; }), "unscoped sibling must still fail");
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
});
