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
const DYNAMIC_FROM =
  /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:\$\{([A-Za-z_][\w]*)\}|(?:["']\s*\+\s*([A-Za-z_][\w]*))|(?:quoteRelation\s*\(\s*([A-Za-z_][\w.]*)))/i;
const INFO_SCHEMA = /information_schema/i;
const TENANT_ANY =
  /=\s*ANY\(\s*(?:\$\{[^}]+\}|\$[0-9]+|ARRAY\s*\[)/i;
/** Helpers that always emit a tenant_id predicate. Loose fragments are not proof. */
const TENANT_HELPER =
  /\b(?:tenantAnd|nteTenantFrag|nteScopeFrag|nteTenantInSql|headerFilters|purchasingTenantTags|tenantIn|resolveScopedTenantTags|requireTenantScope|scopedSql|tenantPred)\s*\(/;
const FILT_SQL = /\bfilt\.sql\b/;
const INDIRECT_WHERE =
  /\$\{where\b|\+\s*where\s*\+|\b[A-Za-z_][\w]*\.join\(\s*["'] AND ["']\s*\)/;
const STRING_TENANT = /\+\s*tenant\s*\+/;
const TENANT_COL = /tenant_id/i;
const TENANT_CORRELATED = /tenant_id[\s\S]{0,80}tenant_id/i;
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
  const start = Math.max(0, index - lookback) + startInBefore;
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
    /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:\$\{([A-Za-z_][\w]*)\}|(?:["']\s*\+\s*([A-Za-z_][\w]*))|(?:quoteRelation\s*\(\s*([A-Za-z_][\w.]*)))/gi;
  let dyn: RegExpExecArray | null;
  while ((dyn = dynRe.exec(body))) {
    const name = dyn[1] || dyn[2] || dyn[3] || "";
    const leaf = name.split(".").pop() || name;
    if (!vars.has(leaf) && !vars.has(name)) continue;
    const already = covered.some(function (span) {
      return dyn!.index >= span.start && dyn!.index < span.end;
    });
    if (already) continue;
    covered.push({ start: dyn.index, end: dyn.index + dyn[0].length });
    out.push({ file: rel, snippet: isolateSqlStatement(body, dyn.index), index: dyn.index });
  }
  return out;
}

function nearbyScopedConstruction(src: string, index: number): boolean {
  const body = stripComments(src);
  const region = body.slice(Math.max(0, index - 2500), index + 200);
  if (TENANT_HELPER.test(region)) return true;
  if (FILT_SQL.test(region) && /\b(?:headerFilters|tenantPred)\s*\(/.test(region)) return true;
  if (/tenant_id/i.test(region) && /\.push\s*\(/.test(region)) return true;
  return false;
}

function queryScoped(snippet: string, src?: string, index?: number): { ok: boolean; reason: string } {
  if (hasNullEscape(snippet)) {
    return { ok: false, reason: "IS NULL OR tenant_id" };
  }
  if (TENANT_ANY.test(snippet) && TENANT_COL.test(snippet)) {
    return { ok: true, reason: "ANY(tenant)" };
  }
  if (TENANT_CORRELATED.test(snippet) && !hasNullEscape(snippet)) {
    return { ok: true, reason: "correlated tenant_id" };
  }
  if (TENANT_HELPER.test(snippet)) {
    return { ok: true, reason: "tenant helper" };
  }
  if (FILT_SQL.test(snippet) && src && nearbyScopedConstruction(src, index || 0)) {
    return { ok: true, reason: "filt.sql from headerFilters" };
  }
  if (FILT_SQL.test(snippet) && /\bheaderFilters\s*\(/.test(snippet)) {
    return { ok: true, reason: "filt.sql from headerFilters" };
  }
  if (INDIRECT_WHERE.test(snippet) || STRING_TENANT.test(snippet)) {
    if (src && nearbyScopedConstruction(src, index || 0)) {
      return { ok: true, reason: "constructed tenant where" };
    }
    return { ok: false, reason: "where/tenant fragment is not tenant-scoped" };
  }
  const dynVar = dynamicFromVar(snippet);
  if (dynVar && !TENANT_COL.test(snippet)) {
    if (src && nearbyScopedConstruction(src, index || 0)) {
      return { ok: true, reason: "dynamic table with tenant helper" };
    }
    return { ok: false, reason: "dynamic nte table has no tenant filter" };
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

test("F2 lint rejects an unscoped query next to a scoped one", function () {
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
    "unscoped query within 960 chars of a scoped one must still fail"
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
