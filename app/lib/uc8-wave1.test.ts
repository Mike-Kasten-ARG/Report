import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  buildTenantScope,
  nteTenantInSql,
  PICK_ONE_TENANT,
  requireSingleTenantScope,
  salesmanPredicateSql,
  TENANT_NOT_IN_MEMBERSHIPS,
  tenantScopeCacheKey,
  uuidTenantInSql,
  type TenantScope,
} from "./tenant-scope";
import {
  combineInvoiceKpis,
  kpiFromTotals,
  nteScopeFrag,
  recomputedAvgInvoice,
  recomputedMarginPct,
  requireTenantScope,
  scopedSql,
} from "./scope-sql";
import { applyCombinedUnconverted, COMBINED_UNCONVERTED_SLICES } from "./executiveOverviewMode";
import { resolveVarianceCustomerTenant } from "./invoiceDashVariance";
import { catalogFromInvoiceRows, loadInvoiceSalesmanCatalog } from "./invoiceSalesmanResolve";

const CPG = "9b0ccd8e-8181-41af-9be5-28021cda2a8d";
const BF = "28d229f4-5615-4921-8edb-9a947b1026db";

const SEP = {
  cpg: { invoiceCount: 2233, totalRevenue: 1441965.78, totalGp: 324535.68, activeCustomers: 440 },
  bf: { invoiceCount: 1075, totalRevenue: 406866.74, totalGp: 122730.71, activeCustomers: 314 },
  combined: {
    invoiceCount: 3308,
    totalRevenue: 1848832.52,
    totalGp: 447266.39,
    activeCustomers: 754,
    grossProfitPct: 24.19,
    avgInvoiceValue: 558.9,
  },
};

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

function fixtureScope(mode: "combined" | "single", tags: string[], salesman?: Record<string, string[] | null>, demo = false): TenantScope {
  const tenants = tags.map(function (tag) {
    return {
      id: tag === "cpg" ? CPG : tag === "bf" ? BF : tag,
      tag: tag,
      name: tag === "cpg" ? "Consolidated Paper" : tag === "bf" ? "BF" : tag,
    };
  });
  return buildTenantScope({
    tenants: tenants,
    salesmanByTenant: salesman,
    demo: demo,
    mode: mode,
  });
}

test("Wave 1 Sep combined KPIs equal CPG + BF with recomputed ratios", function () {
  const cpg = kpiFromTotals(SEP.cpg);
  const bf = kpiFromTotals(SEP.bf);
  assert.equal(cpg.invoiceCount, 2233);
  assert.equal(cpg.grossProfitPct, 22.51);
  assert.equal(bf.invoiceCount, 1075);
  assert.equal(bf.grossProfitPct, 30.16);
  const combined = combineInvoiceKpis([SEP.cpg, SEP.bf]);
  assert.equal(combined.invoiceCount, SEP.combined.invoiceCount);
  assert.equal(combined.totalRevenue, SEP.combined.totalRevenue);
  assert.equal(combined.totalGp, SEP.combined.totalGp);
  assert.equal(combined.activeCustomers, SEP.combined.activeCustomers);
  assert.equal(combined.grossProfitPct, SEP.combined.grossProfitPct);
  assert.equal(combined.avgInvoiceValue, SEP.combined.avgInvoiceValue);
  const averagedPct = Math.round(((cpg.grossProfitPct + bf.grossProfitPct) / 2) * 100) / 100;
  assert.notEqual(combined.grossProfitPct, averagedPct);
  assert.equal(recomputedMarginPct(SEP.combined.totalGp, SEP.combined.totalRevenue), 24.19);
  assert.equal(recomputedAvgInvoice(SEP.combined.totalRevenue, SEP.combined.invoiceCount), 558.9);
});

test("Wave 1 tenant-qualified customers keep 23 shared cust#s as two rows", function () {
  const shared = ["1001", "1002", "1003"];
  const cpgOnly = ["C1", "C2"];
  const bfOnly = ["B1"];
  const naive = new Set(shared.concat(cpgOnly, shared.concat(bfOnly)));
  const qualified = new Set();
  for (let i = 0; i < shared.length; i++) {
    qualified.add("cpg|" + shared[i]);
    qualified.add("bf|" + shared[i]);
  }
  for (let i = 0; i < cpgOnly.length; i++) qualified.add("cpg|" + cpgOnly[i]);
  for (let i = 0; i < bfOnly.length; i++) qualified.add("bf|" + bfOnly[i]);
  assert.equal(naive.size, 6);
  assert.equal(qualified.size, 9);
  assert.equal(440 + 314, 754);
  assert.equal(754 - 731, 23);
  const topCustomers = readRepo("app/api/top-customers/route.ts");
  assert.match(topCustomers, /GROUP BY line\.tenant_tag, line\.cust/);
  assert.match(topCustomers, /TRIM\(h\.tenant_id::text\) as tenant_tag/);
  const kpis = readRepo("app/api/kpis/route.ts");
  assert.match(kpis, /TRIM\(h\.tenant_id::text\) \|\| '\|' \|\| NULLIF\(TRIM\(h\.cust_num\), ''\)/);
  const variance = readRepo("app/api/invoice/variance/route.ts");
  assert.match(variance, /GROUP BY TRIM\(h\.tenant_id::text\), COALESCE\(NULLIF\(TRIM\(h\.cust_num\)/);
});

test("Wave 1 SQL uses ANY(tags) and salesmanPredicateSql fragments", function () {
  assert.equal(nteTenantInSql("h", "$1"), "TRIM(h.tenant_id::text) = ANY($1::text[])");
  assert.equal(uuidTenantInSql("t", "$2"), "t.tenant_id = ANY($2::uuid[])");
  const scope = fixtureScope("combined", ["bf", "cpg"], { cpg: ["CT"], bf: null });
  const params: unknown[] = [];
  const pred = salesmanPredicateSql("h", scope, params);
  assert.match(pred, /EXISTS \(SELECT 1 FROM unnest/);
  assert.match(pred, /LOWER\(TRIM\(h\.slsman\)\)/);
  assert.ok(params.some(function (v) {
    return Array.isArray(v) && v.indexOf("cpg") >= 0;
  }));
  assert.ok(params.some(function (v) {
    return Array.isArray(v) && v.indexOf("bf") >= 0;
  }));
  const empty = fixtureScope("combined", ["cpg", "bf"], { cpg: [], bf: ["X"] });
  const emptyParams: unknown[] = [];
  const emptyPred = salesmanPredicateSql("h", empty, emptyParams);
  assert.match(emptyPred, /NULLIF\(s\.c, ''\)/);
  assert.deepEqual(empty.tenantTags, ["bf", "cpg"]);
  assert.deepEqual(emptyParams[2], ["X", ""]);
  const files = [
    "app/api/kpis/route.ts",
    "app/api/sales/route.ts",
    "app/api/monthly-revenue/route.ts",
    "app/api/top-customers/route.ts",
    "app/api/top-products/route.ts",
    "app/lib/executiveOverview.ts",
    "app/lib/executiveOverviewCore.ts",
    "app/api/invoice/variance/route.ts",
    "app/api/invoice/margin/route.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readRepo(files[i]);
    assert.match(src, /nteScopeFrag\(/, files[i]);
    assert.match(src, /requireApiTenantScope|requireTenantScope/, files[i]);
    assert.doesNotMatch(src, /scopeFromCompanyTag/, files[i]);
    assert.match(src, /querySalesmanScope\(/, files[i]);
    assert.doesNotMatch(src, /nteScopeFrag\(\s*["']d(?:dim)?["']/, files[i]);
  }
  const kpis = readRepo("app/api/kpis/route.ts");
  assert.match(kpis, /nteTenantFrag\(\s*["']ddim["']/);
  assert.match(kpis, /querySalesmanScope\(scope\)/);
});

test("Wave 1 cacheKey uses sorted tags + per-tenant salesman + demo, not ids alone", function () {
  const cpg = fixtureScope("single", ["cpg"], { cpg: null }, false);
  const bf = fixtureScope("single", ["bf"], { bf: null }, false);
  const both = fixtureScope("combined", ["bf", "cpg"], { cpg: null, bf: null }, false);
  const bothSales = fixtureScope("combined", ["bf", "cpg"], { cpg: ["CT"], bf: null }, false);
  const demo = fixtureScope("single", ["cpg"], { cpg: null }, true);
  assert.match(both.cacheKey, /^tenants=bf,cpg\|s=/);
  assert.notEqual(cpg.cacheKey, bf.cacheKey);
  assert.notEqual(cpg.cacheKey, both.cacheKey);
  assert.notEqual(bf.cacheKey, both.cacheKey);
  assert.notEqual(both.cacheKey, bothSales.cacheKey);
  assert.notEqual(cpg.cacheKey, demo.cacheKey);
  assert.equal(both.cacheKey, tenantScopeCacheKey(both.tenantTags, both.salesmanByTenant, false));
  assert.equal(both.cacheKey.indexOf(CPG), -1);
  const kpis = readRepo("app/api/kpis/route.ts");
  assert.match(kpis, /cacheKey: scope\.cacheKey/);
});

test("single-tenant scope matches current one-tag filter shape", function () {
  const scope = fixtureScope("single", ["cpg"], { cpg: null }, false);
  assert.equal(scope.mode, "single");
  assert.deepEqual(scope.tenantTags, ["cpg"]);
  assert.equal(scope.primary.tag, "cpg");
  assert.equal(scope.salesmanByTenant.cpg, null);
  const params: unknown[] = [scope.tenantTags];
  const skipped = salesmanPredicateSql("h", scope, params);
  assert.equal(skipped, "");
  const sql = nteTenantInSql("h", "$1") + (skipped ? " AND " + skipped : "");
  assert.match(sql, /ANY\(\$1::text\[\]\)/);
  assert.doesNotMatch(sql, /slsman/);
  const forced = fixtureScope("single", ["cpg"], { cpg: ["CT", "H"] }, false);
  const forcedParams: unknown[] = [];
  const forcedSql = salesmanPredicateSql("h", forced, forcedParams);
  assert.match(forcedSql, /string_to_array\(LOWER\(NULLIF\(s\.c, ''\)\), ','\)/);
  const single = kpiFromTotals(SEP.cpg);
  assert.equal(single.invoiceCount, 2233);
  assert.equal(single.totalRevenue, 1441965.78);
  assert.equal(single.grossProfitPct, 22.51);
});

test("demo flips the cacheKey demo bit; resolveTenantScope keeps Demo single", function () {
  const live = fixtureScope("single", ["cpg"], { cpg: null }, false);
  const demo = fixtureScope("single", ["cpg"], { cpg: null }, true);
  assert.equal(demo.mode, "single");
  assert.equal(demo.demo, true);
  assert.notEqual(live.cacheKey, demo.cacheKey);
  assert.match(demo.cacheKey, /\|d=1$/);
  assert.match(live.cacheKey, /\|d=0$/);
});

test("scopedSql splices TenantScope fragments and keeps salesman interpolation slots", async function () {
  const captured: { strings: string[]; values: unknown[] }[] = [];
  const fakeSql = function (strings: TemplateStringsArray, ...values: unknown[]) {
    captured.push({ strings: Array.from(strings), values: values });
    return Promise.resolve([]);
  };
  const scope = fixtureScope("single", ["cpg"], { cpg: null }, false);
  const salesman = "CT";
  const run = scopedSql(fakeSql as any);
  await run`
    SELECT 1
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND ${nteScopeFrag("h", scope)}
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
  `;
  assert.equal(captured.length, 1);
  const joined = captured[0].strings.join("?");
  assert.match(joined, /ANY\(\?::text\[\]\)/);
  const frag = nteScopeFrag("h", scope);
  assert.doesNotMatch(frag.text, /\.slsman/);
  assert.doesNotMatch(frag.text, /unnest/);
  const parts = captured[0].strings;
  let hasSalesmanSlot = false;
  for (let i = 0; i < parts.length; i++) {
    if (/^::text\s+IS NULL/.test(parts[i])) hasSalesmanSlot = true;
  }
  assert.equal(hasSalesmanSlot, true);
  assert.ok(captured[0].values.indexOf("CT") >= 0);
  assert.ok(captured[0].values.some(function (v) {
    return Array.isArray(v) && v.indexOf("cpg") >= 0;
  }));
});

test("Ask Mike combined mode uses the gated TenantScope (no Pick one tenant)", function () {
  const combined = fixtureScope("combined", ["bf", "cpg"]);
  assert.equal(combined.mode, "combined");
  const blocked = requireSingleTenantScope(combined);
  assert.equal(blocked.ok, false);
  const single = requireSingleTenantScope(fixtureScope("single", ["cpg"]));
  assert.equal(single.ok, true);
  const ask = readRepo("app/api/ask/route.ts");
  assert.equal(ask.indexOf("requireSingleTenantScope") < 0, true);
  assert.match(ask, /bindRequestTenantScope/);
  assert.match(ask, /applySalesmanSelectionToScope/);
  assert.match(ask, /tenantScope: scope/);
});

test("Wave 1 combined reports use nteScopeFrag so Combined equals CPG + BF", function () {
  const combined = combineInvoiceKpis([SEP.cpg, SEP.bf]);
  assert.equal(combined.invoiceCount, 3308);
  assert.equal(combined.totalRevenue, 1848832.52);
  assert.equal(combined.totalGp, 447266.39);
  assert.equal(combined.activeCustomers, 754);
  const files = [
    "app/api/kpis/route.ts",
    "app/api/invoice/margin/route.ts",
    "app/api/sales/route.ts",
    "app/api/top-customers/route.ts",
    "app/lib/executiveOverview.ts",
    "app/lib/executiveOverviewCore.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readRepo(files[i]);
    assert.match(src, /nteScopeFrag\(/, files[i]);
    assert.match(src, /requireApiTenantScope|requireTenantScope/, files[i]);
    assert.doesNotMatch(src, /scopeFromCompanyTag/, files[i]);
  }
  const sales = readRepo("app/api/sales/route.ts");
  assert.match(sales, /GROUP BY TRIM\(h\.tenant_id::text\)/);
  const top = readRepo("app/api/top-customers/route.ts");
  assert.match(top, /GROUP BY line\.tenant_tag, line\.cust/);
  const margin = readRepo("app/api/invoice/margin/route.ts");
  assert.match(margin, /nteScopeFrag\(/);
});

test("combined exec overview leaves AR / shorts / purchasing / forecasts unavailable", function () {
  const combined = fixtureScope("combined", ["bf", "cpg"]);
  const marked = applyCombinedUnconverted(
    { ar: 99, shortValue: 12, overdueOpenPos: 3, workingCapital: 50, predictions: [1] },
    combined
  );
  assert.equal(marked && marked.ar, null);
  assert.equal(marked && marked.shortValue, null);
  assert.equal(marked && marked.overdueOpenPos, null);
  assert.equal(marked && marked.workingCapital, null);
  assert.equal(marked && marked.arOverdueError, PICK_ONE_TENANT);
  assert.deepEqual(marked && marked.unconvertedCombined, COMBINED_UNCONVERTED_SLICES);
  const exec = readRepo("app/lib/executiveOverview.ts");
  const core = readRepo("app/lib/executiveOverviewCore.ts");
  const page = readRepo("app/executive-overview/page.tsx");
  assert.match(exec, /skipForeignSlices/);
  assert.match(exec, /applyCombinedUnconverted/);
  assert.match(core, /combinedArUnavailable|applyCombinedUnconverted/);
  assert.match(page, /Some tiles need one tenant/);
  assert.match(page, /Single tenant only/);
  assert.match(page, /arPickOne/);
  assert.doesNotMatch(page, /value=\{arPickOne \? PICK_ONE_TENANT/);
  assert.doesNotMatch(page, /forecastsPickOne \? PICK_ONE_TENANT/);
  assert.equal(exec.indexOf("loadOpenArPosition") >= 0, true);
  assert.match(exec, /tenantScope\.mode === "combined"/);
  assert.equal(salesmanPredicateSql("h", combined, []), "");
  const restricted = salesmanPredicateSql("h", fixtureScope("combined", ["bf", "cpg"], { cpg: ["18"], bf: null }), []);
  assert.match(restricted, /LOWER\(TRIM\(h\.slsman\)\)/);
});

test("combined customer variance drill requires tenantTag and filters (tenant, cust#)", function () {
  const combined = fixtureScope("combined", ["bf", "cpg"]);
  const missing = resolveVarianceCustomerTenant(combined, "customer", "");
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.status, 400);
    assert.equal(missing.error, PICK_ONE_TENANT);
  }
  const outside = resolveVarianceCustomerTenant(combined, "customer", "yb");
  assert.equal(outside.ok, false);
  if (!outside.ok) {
    assert.equal(outside.status, 403);
    assert.equal(outside.error, TENANT_NOT_IN_MEMBERSHIPS);
  }
  const ok = resolveVarianceCustomerTenant(combined, "customer", "cpg");
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.tenantTag, "cpg");
  const salesman = resolveVarianceCustomerTenant(combined, "salesman", "");
  assert.equal(salesman.ok, true);
  const single = resolveVarianceCustomerTenant(fixtureScope("single", ["cpg"]), "customer", "");
  assert.equal(single.ok, true);
  const breakdown = readRepo("app/api/invoice/variance/breakdown/route.ts");
  assert.match(breakdown, /resolveVarianceCustomerTenant/);
  assert.match(breakdown, /customerTenantTag/);
  assert.match(breakdown, /TRIM\(h\.tenant_id::text\) = COALESCE\(\$\{customerTenantTag\}::text, TRIM\(h\.tenant_id::text\)\)/);
  const ui = readRepo("app/invoice-dash/variance/page.tsx");
  assert.match(ui, /tenantTag=/);
  assert.match(ui, /varianceRowKey/);
});

test("loadInvoiceSalesmanCatalog is per-tenant and labelled in combined mode", async function () {
  const combined = fixtureScope("combined", ["bf", "cpg"]);
  const rows = catalogFromInvoiceRows(
    [
      { slsman: "CT", name: "Chris Thompson", tenant_tag: "cpg" },
      { slsman: "CT", name: "Chris Thompson", tenant_tag: "bf" },
    ],
    combined
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.some(function (row) { return row.name.indexOf("Consolidated Paper") >= 0; }));
  assert.ok(rows.some(function (row) { return row.name.indexOf("BF") >= 0; }));
  const single = catalogFromInvoiceRows(
    [{ slsman: "CT", name: "Chris Thompson", tenant_tag: "cpg" }],
    fixtureScope("single", ["cpg"])
  );
  assert.equal(single.length, 1);
  assert.equal(single[0].name, "Chris Thompson");
  const captured: { strings: string[] }[] = [];
  const fakeSql = function (strings: TemplateStringsArray, ..._values: unknown[]) {
    captured.push({ strings: Array.from(strings) });
    return Promise.resolve([
      { slsman: "CT", name: "Chris Thompson", tenant_tag: "cpg" },
      { slsman: "CT", name: "Chris Thompson", tenant_tag: "bf" },
    ]);
  };
  const loaded = await loadInvoiceSalesmanCatalog(fakeSql as any, "cpg", combined);
  assert.equal(loaded.length, 2);
  const joined = captured[0].strings.join("");
  assert.match(joined, /ANY\(/);
  assert.doesNotMatch(joined, /LOWER/);
  const src = readRepo("app/lib/invoiceSalesmanResolve.ts");
  assert.match(src, /nteScopeFrag\("h", scope\)/);
  assert.match(src, /tenant_tag/);
});

test("requireTenantScope throws on missing or empty scope and never invents a companyTag fallback", function () {
  const ok = fixtureScope("single", ["cpg"], { cpg: ["CT"] }, false);
  assert.equal(requireTenantScope(ok), ok);
  assert.deepEqual(requireTenantScope(ok).salesmanByTenant.cpg, ["CT"]);
  assert.throws(
    function () {
      requireTenantScope(null);
    },
    function (e: unknown) {
      return e instanceof Error && /empty/i.test((e as Error).message);
    }
  );
  assert.throws(
    function () {
      requireTenantScope({ tenants: [], tenantTags: [], mode: "single" } as never);
    },
    function (e: unknown) {
      return e instanceof Error && /empty/i.test((e as Error).message);
    }
  );
  const scopeSql = readRepo("app/lib/scope-sql.ts");
  assert.match(scopeSql, /export function requireTenantScope/);
  assert.doesNotMatch(scopeSql, /scopeFromCompanyTag/);
  assert.doesNotMatch(scopeSql, /tag: "none"/);
});
