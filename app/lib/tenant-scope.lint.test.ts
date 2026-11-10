import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  assertSalesmanAliasNotDetail,
  buildTenantScope,
  isNteDetailAlias,
  nteSalesmanColumn,
  NTE_SALESMAN_COLUMN,
  salesmanPredicateSql,
} from "./tenant-scope";
import { nteScopeFrag, nteTenantFrag, salesmanFrag } from "./scope-sql";

/**
 * Wave 1: FAIL only for files listed here (Coder 1 appends as each report is converted).
 * Everything else is report-only so Waves 2/3 do not break CI. Unconverted files
 * are protected by the legacy fail-closed (400 Pick one tenant).
 */
export const CONVERTED_TENANT_SCOPE_FILES: string[] = [
  "app/api/ap/open/route.ts",
  "app/api/ap/paid/route.ts",
  "app/api/ar/open/route.ts",
  "app/api/ar/paid/route.ts",
  "app/lib/arPaidSlice.ts",
  "app/api/ask/route.ts",
  "app/api/collections/aging/[bucket]/route.ts",
  "app/api/collections/aging/buckets/[id]/customers/route.ts",
  "app/api/collections/aging/buckets/route.ts",
  "app/api/collections/aging/customers/route.ts",
  "app/api/collections/aging/invoices/route.ts",
  "app/api/collections/aging/route.ts",
  "app/api/collections/context/customers/route.ts",
  "app/api/collections/letters/invoices/route.ts",
  "app/api/collections/notes/route.ts",
  "app/api/collections/over-promise/route.ts",
  "app/api/collections/promises/route.ts",
  "app/api/collections/tasks/route.ts",
  "app/api/drilldown/export/route.ts",
  "app/api/drilldown/route.ts",
  "app/api/executive-overview/core/route.ts",
  "app/api/executive-overview/route.ts",
  "app/api/filters/route.ts",
  "app/api/invoice/freight/route.ts",
  "app/api/invoice/voided/route.ts",
  "app/lib/voidedInvoices.ts",
  "app/api/invoice/seasonal-no-show/route.ts",
  "app/lib/seasonalNoShow.ts",
  "app/api/invoice/margin-leak/route.ts",
  "app/api/invoice/margin/route.ts",
  "app/api/invoice/variance/breakdown/route.ts",
  "app/api/invoice/variance/route.ts",
  "app/api/kpis/route.ts",
  "app/api/monthly-revenue/route.ts",
  "app/api/open-orders/route.ts",
  "app/api/open-orders/backorders/route.ts",
  "app/api/quotes/customers/route.ts",
  "app/api/quotes/route.ts",
  "app/api/sales/route.ts",
  "app/api/top-customers/route.ts",
  "app/api/top-products/route.ts",
  "app/lib/collections/aging.ts",
  "app/lib/collections/agingApi.ts",
  "app/lib/collections/askTools.ts",
  "app/lib/collections/contextCustomers.ts",
  "app/lib/collections/eligibleInvoices.ts",
  "app/lib/collections/invoiceShape.ts",
  "app/lib/collections/invoices.ts",
  "app/lib/collections/letterAuth.ts",
  "app/lib/collections/loadAging.ts",
  "app/lib/collections/loadCollectors.ts",
  "app/lib/collections/loadEligibleInvoices.ts",
  "app/lib/collections/loadLetterInvoices.ts",
  "app/lib/collections/loadManagerStrip.ts",
  "app/lib/collections/loadOverPromise.ts",
  "app/lib/collections/loadTasks.ts",
  "app/lib/collections/overPromise.ts",
  "app/lib/collections/store.ts",
  "app/lib/collections/tasks.ts",
  "app/lib/executiveOverview.ts",
  "app/lib/executiveOverviewCore.ts",
  "app/lib/loadApDrilldown.ts",
  "app/lib/loadArDrilldown.ts",
  "app/lib/loadDrilldown.ts",
  "app/lib/loadInvoiceDrilldown.ts",
  "app/lib/loadOpenOrderDrilldown.ts",
  "app/lib/openArOverdue.ts",
  "app/lib/scope-sql.ts",
  "app/lib/tenantScopeQuery.ts",
  "app/lib/glCopy.ts",
  "app/lib/glScope.ts",
  "app/lib/glCoaAlign.ts",
  "app/lib/glLib.ts",
  "app/lib/glOverview.ts",
  "app/lib/glStatement.ts",
  "app/lib/glStatementLoad.ts",
  "app/lib/glStatement/periodAdapter.ts",
  "app/lib/glStatementPackageBudget.ts",
  "app/lib/glBudget/store.ts",
  "app/lib/glBudget/allocate.ts",
  "app/lib/financial-reporting/load.ts",
  "app/lib/glCashFlow.ts",
  "app/lib/glCashFlowMap.ts",
  "app/lib/glCashFlowCombined.ts",
  "app/api/gl/alignment/route.ts",
  "app/api/gl/overview/route.ts",
  "app/api/gl/ratios/route.ts",
  "app/api/gl/raw/route.ts",
  "app/api/gl/statements/route.ts",
  "app/api/gl/statements/activity/route.ts",
  "app/api/gl/statements/layout/route.ts",
  "app/api/gl/statements/mapping/route.ts",
  "app/api/gl/statements/variance/route.ts",
  "app/api/gl/statements/package/route.ts",
  "app/api/gl/cash-flow/route.ts",
  "app/api/gl/financial-reporting/route.ts",
  "app/api/gl/budgets/route.ts",
  "app/api/gl/budgets/[id]/route.ts",
  "app/api/gl/budgets/import/route.ts",
  "app/api/gl/budgets/template/route.ts",
  "app/api/mom/snapshots/route.ts",
  "app/api/mom/snapshots/preview/route.ts",
  "app/lib/momMerge.ts",
  "app/lib/glStatementLayoutCombined.ts",
  "app/lib/glStatementBudgetCombined.ts",
  "app/components/GlAlignBanner.tsx",
  "app/gl-dash/layout.tsx",
  "app/lib/askTools.ts",
  "app/lib/mikes360/salesman360.ts",
  "app/lib/mikes360/productLine360.ts",
  "app/lib/mikes360/customer360.ts",
  "app/lib/mikes360/vendor360.ts",
  "app/lib/mikes360/lists.ts",
  "app/lib/mikes360/loadCustomerVariance.ts",
  "app/lib/crm/accountPrepLoad.ts",
  "app/lib/crm/meetingPrepLoad.ts",
  "app/lib/crm/askTools.ts",
  "app/api/mikes-360/customers/[id]/variance/route.ts",
  "app/api/crm/accounts/[id]/variance/route.ts",
  "app/api/crm/accounts/[id]/meeting-prep/route.ts",
  "app/lib/returnsLib.ts",
  "app/lib/returnsOverviewCore.ts",
  "app/lib/inventoryLib.ts",
  "app/lib/inventoryOverviewCore.ts",
  "app/lib/inventoryUom.ts",
  "app/lib/inventoryQuery.ts",
  "app/lib/opsLib.ts",
  "app/lib/opsOverviewCore.ts",
  "app/lib/opsOverviewSlices.ts",
  "app/lib/opsWarehouseSlices.ts",
  "app/lib/opsWarehouseCore.ts",
  "app/lib/opsQuery.ts",
  "app/lib/purchasingLib.ts",
  "app/lib/purchasingQuery.ts",
  "app/lib/predictive/run.ts",
  "app/lib/predictive/sales.ts",
  "app/lib/predictive/cash.ts",
  "app/lib/predictive/purchasing.ts",
  "app/lib/predictive/types.ts",
  "app/lib/bi/whyDownLoad.ts",
  "app/lib/bi/whyDown.ts",
  "app/lib/invoiceSalesmanResolve.ts",
  "app/lib/dimensionFilters.ts",
  "app/api/sales-scorecard/route.ts",
  "app/api/salesperson-scorecard/route.ts",
  "app/api/customer-scorecard/route.ts",
  "app/api/vendor-scorecard/route.ts",
  "app/api/products/route.ts",
  "app/api/vendors/route.ts",
  "app/api/orders/route.ts",
  "app/api/trends/route.ts",
  "app/api/geography/route.ts",
  "app/api/shipvia/route.ts",
];

const ROOTS = ["app", "lib"];
const SKIP = new Set(["node_modules", ".next"]);
const TENANT_NULL_ESCAPE =
  /\(\s*\$\{[^}]+\}::text\s+IS NULL OR(?:(?!sql`)[\s\S]){0,160}(?:tenant_id|company_tag|companyTag)/gi;

function walk(dir: string, out: string[]) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (let i = 0; i < entries.length; i++) {
    if (SKIP.has(entries[i])) continue;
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
    if (st.isFile() && /\.(ts|tsx|js|mjs)$/.test(entries[i]) && !entries[i].endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function offendersIn(rel: string, src: string): number {
  const copy = src.replace(/\$\{qLike\}::text\s+IS NULL OR/g, "${qLike}::text SEARCH_FILTER");
  const hits = copy.match(TENANT_NULL_ESCAPE);
  return hits ? hits.length : 0;
}

test("tenant NULL-escape lint: fail converted allowlist only; report-only otherwise", function () {
  const root = process.cwd();
  const files: string[] = [];
  for (let i = 0; i < ROOTS.length; i++) walk(join(root, ROOTS[i]), files);
  const converted = new Set(
    CONVERTED_TENANT_SCOPE_FILES.map(function (p) {
      return p.split("\\").join("/");
    })
  );
  const report: { file: string; count: number }[] = [];
  const convertedHits: { file: string; count: number }[] = [];
  let total = 0;
  for (let i = 0; i < files.length; i++) {
    const rel = relative(root, files[i]).split("\\").join("/");
    const src = readFileSync(files[i], "utf8");
    const n = offendersIn(rel, src);
    if (!n) continue;
    total += n;
    report.push({ file: rel, count: n });
    if (converted.has(rel)) convertedHits.push({ file: rel, count: n });
  }
  console.log(
    "[tenant-scope.lint] NULL-escape tenant/company matches: " +
      total +
      " across " +
      report.length +
      " files (report-only unless in CONVERTED_TENANT_SCOPE_FILES)"
  );
  for (let i = 0; i < report.length; i++) {
    console.log("  " + report[i].file + " (" + report[i].count + ")");
  }
  assert.deepEqual(
    convertedHits,
    [],
    "Converted files still have NULL-escape tenant filters: " +
      convertedHits
        .map(function (row) {
          return row.file;
        })
        .join(", ")
  );
});

const SALES_SCOPE = buildTenantScope({
  tenants: [
    { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" },
    { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" },
  ],
  salesmanByTenant: { cpg: ["18"], bf: null },
});

function sqlTemplatesFromSource(source: string): string[] {
  const out: string[] = [];
  const re = /(?:sql|run)`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) out.push(match[1]);
  return out;
}

function queryAliasTables(sql: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re =
    /\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:public\.)?("?[A-Za-z_][\w.]*"?)\s+(?:AS\s+)?([A-Za-z_][\w]*)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    const table = match[1].replace(/"/g, "").replace(/^public\./i, "");
    const alias = match[2];
    if (/^(ON|WHERE|SET|INNER|LEFT|RIGHT|FULL|CROSS|JOIN|SELECT|AND|OR|WHEN|THEN)$/i.test(alias)) continue;
    if (/^unnest$/i.test(table)) continue;
    out[alias] = table;
  }
  return out;
}

type SalesmanCall = { fn: string; alias: string; salesmanAlias: string | null; column: string };

function salesmanCallsInTemplate(tpl: string): SalesmanCall[] {
  const out: SalesmanCall[] = [];
  const re =
    /\b(nteTenantFrag|nteScopeFrag|salesmanFrag|salesmanPredicateSql)\(\s*"([A-Za-z_][\w]*)"([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(tpl))) {
    const fn = match[1];
    const alias = match[2];
    const rest = match[3] || "";
    if (fn === "nteTenantFrag") {
      out.push({ fn: fn, alias: alias, salesmanAlias: null, column: "slsman" });
      continue;
    }
    if (/salesmanAlias\s*:\s*false/.test(rest) || /,\s*false\s*$/.test(rest.trim())) {
      out.push({ fn: fn, alias: alias, salesmanAlias: null, column: "slsman" });
      continue;
    }
    const named = rest.match(/salesmanAlias\s*:\s*"([A-Za-z_][\w]*)"/);
    const colMatch = rest.match(/salesmanColumn\s*:\s*"([A-Za-z_][\w]*)"/);
    const third = rest.match(/,\s*"([A-Za-z_][\w]*)"\s*$/);
    const salesmanAlias = named ? named[1] : alias;
    const column = colMatch ? colMatch[1] : fn === "salesmanPredicateSql" && third ? third[1] : "slsman";
    out.push({ fn: fn, alias: alias, salesmanAlias: salesmanAlias, column: column });
  }
  return out;
}

function expandSalesmanSql(call: SalesmanCall): string {
  if (!call.salesmanAlias) {
    return nteTenantFrag(call.alias, SALES_SCOPE).text;
  }
  if (call.fn === "salesmanFrag" || call.fn === "salesmanPredicateSql") {
    return salesmanFrag(call.salesmanAlias, SALES_SCOPE, call.column).text;
  }
  return nteScopeFrag(call.alias, SALES_SCOPE, {
    alias: call.salesmanAlias,
    column: call.column,
  }).text;
}

test("salesman-scoped SQL aliases exist in every converted route query", function () {
  const failures: string[] = [];
  const covered: string[] = [];
  for (let i = 0; i < CONVERTED_TENANT_SCOPE_FILES.length; i++) {
    const rel = CONVERTED_TENANT_SCOPE_FILES[i];
    const src = readFileSync(join(process.cwd(), rel), "utf8");
    const templates = sqlTemplatesFromSource(src);
    covered.push(rel);
    for (let t = 0; t < templates.length; t++) {
      const tpl = templates[t];
      const aliases = queryAliasTables(tpl);
      const calls = salesmanCallsInTemplate(tpl);
      for (let c = 0; c < calls.length; c++) {
        const call = calls[c];
        const built = expandSalesmanSql(call);
        if (!call.salesmanAlias) {
          if (/\.slsman\b|\.slsmn\b/i.test(built)) {
            failures.push(rel + " query " + (t + 1) + " tenant-only frag still emits salesman on " + call.alias);
          }
          continue;
        }
        if (isNteDetailAlias(call.alias) || isNteDetailAlias(call.salesmanAlias)) {
          failures.push(
            rel +
              " query " +
              (t + 1) +
              " " +
              call.fn +
              " applies salesman on detail alias `" +
              (isNteDetailAlias(call.salesmanAlias) ? call.salesmanAlias : call.alias) +
              "`"
          );
          continue;
        }
        if (!Object.prototype.hasOwnProperty.call(aliases, call.salesmanAlias)) {
          failures.push(
            rel +
              " query " +
              (t + 1) +
              " salesman alias `" +
              call.salesmanAlias +
              "` is not defined in FROM/JOIN"
          );
          continue;
        }
        const table = aliases[call.salesmanAlias];
        const col = nteSalesmanColumn(table);
        if (!col) {
          failures.push(
            rel +
              " query " +
              (t + 1) +
              " salesman alias `" +
              call.salesmanAlias +
              "` is " +
              table +
              " which has no salesman column"
          );
          continue;
        }
        if (built.indexOf(call.salesmanAlias + "." + col) < 0) {
          failures.push(
            rel +
              " query " +
              (t + 1) +
              " built SQL missing " +
              call.salesmanAlias +
              "." +
              col
          );
        }
      }
    }
  }
  assert.deepEqual(
    covered,
    CONVERTED_TENANT_SCOPE_FILES,
    "alias-validation test must cover every converted route"
  );
  const kpis = nteScopeFrag("h", SALES_SCOPE);
  assert.match(kpis.text, /unnest\(/);
  assert.match(kpis.text, /LOWER\(TRIM\(h\.slsman\)\)/);
  assert.equal(nteTenantFrag("ddim", SALES_SCOPE).text.indexOf("slsman") < 0, true);
  assert.equal(salesmanPredicateSql("h", SALES_SCOPE, []).indexOf("ddim") < 0, true);
  assert.deepEqual(failures, [], failures.join("\n"));
});

function salesmanHelperDetailAliasHits(src: string): string[] {
  const compact = src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/.*$/gm, " ")
    .replace(/\s+/g, " ");
  const hits: string[] = [];
  const re = /\b(nteScopeFrag|salesmanFrag|salesmanPredicateSql)\(\s*["'](d|ddim)["']([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(compact))) {
    const fn = match[1];
    const alias = match[2];
    const rest = match[3] || "";
    if (fn === "nteScopeFrag" && (/,\s*false\s*$/.test(rest.trim()) || /salesman\s*:\s*false/.test(rest))) {
      continue;
    }
    hits.push(fn + "(\"" + alias + "\")");
  }
  return hits;
}

test("salesman-applying helpers are never called with detail aliases d/ddim", function () {
  const root = process.cwd();
  const files: string[] = [];
  for (let i = 0; i < ROOTS.length; i++) walk(join(root, ROOTS[i]), files);
  const hits: { file: string; call: string }[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = relative(root, files[i]).split("\\").join("/");
    const src = readFileSync(files[i], "utf8");
    const found = salesmanHelperDetailAliasHits(src);
    for (let j = 0; j < found.length; j++) hits.push({ file: rel, call: found[j] });
  }
  assert.deepEqual(hits, [], hits.map(function (row) { return row.file + " " + row.call; }).join("\n"));
  assert.equal(isNteDetailAlias("d"), true);
  assert.equal(isNteDetailAlias("ddim"), true);
  assert.equal(isNteDetailAlias("h"), false);
  assert.throws(function () { assertSalesmanAliasNotDetail("ddim"); });
  assert.throws(function () { nteScopeFrag("ddim", SALES_SCOPE); });
  assert.throws(function () { nteScopeFrag("d", SALES_SCOPE); });
  assert.throws(function () { salesmanFrag("ddim", SALES_SCOPE); });
  assert.throws(function () { salesmanPredicateSql("d", SALES_SCOPE, []); });
  assert.doesNotThrow(function () { nteTenantFrag("ddim", SALES_SCOPE); });
  assert.doesNotThrow(function () { nteScopeFrag("ddim", SALES_SCOPE, false); });
  assert.doesNotThrow(function () { nteScopeFrag("h", SALES_SCOPE); });
});

test("converted salesman-bearing routes apply the pair lock, never nteTenantFrag on those aliases", function () {
  const tables = Object.keys(NTE_SALESMAN_COLUMN);
  const tableRe = new RegExp("\\b(" + tables.join("|") + ")\\b", "i");
  const failures: string[] = [];
  for (let i = 0; i < CONVERTED_TENANT_SCOPE_FILES.length; i++) {
    const rel = CONVERTED_TENANT_SCOPE_FILES[i];
    if (rel.indexOf("app/api/") !== 0 && rel.indexOf("app/lib/executive") !== 0) continue;
    const src = readFileSync(join(process.cwd(), rel), "utf8");
    if (!/\brequireApiTenantScope\s*\(/.test(src) && rel.indexOf("app/lib/executive") !== 0) continue;
    if (!tableRe.test(src)) continue;
    if (!/\bnteScopeFrag\s*\(|\bsalesmanFrag\s*\(|\bsalesmanByTenantUnnest\s*\(/.test(src)) {
      failures.push(rel + " reads a salesman-bearing table without nteScopeFrag/salesmanFrag/salesmanByTenantUnnest");
    }
    if (/\bnteTenantFrag\s*\(\s*["']h["']/.test(src) && rel.indexOf("filters") < 0) {
      failures.push(rel + " uses nteTenantFrag(\"h\") on a salesman-bearing route");
    }
  }
  const filters = readFileSync(join(process.cwd(), "app/api/filters/route.ts"), "utf8");
  assert.match(filters, /requireApiTenantScope/);
  assert.match(filters, /nteScopeFrag\(\s*"h"/);
  assert.match(filters, /buildSalesmanFilterOptions/);
  assert.deepEqual(failures, [], failures.join("\n"));
});

test("tenant-scope product gate does not read session.allowedProducts", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/tenant-scope.ts"), "utf8");
  assert.doesNotMatch(src, /canAccessProduct\s*\(/);
  assert.doesNotMatch(src, /session\.allowedProducts/);
  assert.doesNotMatch(src, /allowedProducts:\s*tenant/);
});
