import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  buildTenantScopeCacheKey,
  makeTenantScope,
  nteTenantInSql,
  requireSingleTenantScope,
  salesmanPredicateSql,
  TenantScopeError,
  uuidTenantInSql,
  type TenantScope,
} from "./tenant-scope";
import {
  combineInvoiceKpis,
  kpiFromTotals,
  nteScopeFrag,
  recomputedAvgInvoice,
  recomputedMarginPct,
  scopedSql,
} from "./scope-sql";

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
  return makeTenantScope({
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
  assert.match(pred, /TRIM\(h\.tenant_id::text\) = \$1 AND TRUE|TRIM\(h\.tenant_id::text\) = \$3 AND TRUE/);
  assert.match(pred, /slsman/);
  assert.ok(params.indexOf("cpg") >= 0);
  assert.ok(params.indexOf("bf") >= 0);
  const empty = fixtureScope("combined", ["cpg", "bf"], { cpg: [], bf: ["X"] });
  const emptyParams: unknown[] = [];
  const emptyPred = salesmanPredicateSql("h", empty, emptyParams);
  assert.match(emptyPred, /AND FALSE/);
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
    assert.match(src, /requireApiTenantScope|scopeFromCompanyTag/, files[i]);
  }
});

test("Wave 1 cacheKey uses sorted tags + per-tenant salesman + demo, not ids alone", function () {
  const a = fixtureScope("combined", ["bf", "cpg"], { cpg: null, bf: null }, false);
  const b = fixtureScope("single", ["cpg"], { cpg: null }, false);
  const c = fixtureScope("combined", ["bf", "cpg"], { cpg: ["CT"], bf: null }, false);
  const demo = fixtureScope("single", ["cpg"], { cpg: null }, true);
  assert.match(a.cacheKey, /^tenants=bf,cpg\|s=/);
  assert.notEqual(a.cacheKey, b.cacheKey);
  assert.notEqual(a.cacheKey, c.cacheKey);
  assert.notEqual(b.cacheKey, demo.cacheKey);
  assert.equal(a.cacheKey, buildTenantScopeCacheKey(a.tenantTags, a.salesmanByTenant, false));
  assert.equal(a.cacheKey.indexOf(CPG), -1);
  const kpis = readRepo("app/api/kpis/route.ts");
  assert.match(kpis, /cacheKey: scope\.cacheKey/);
});

test("single-tenant shim output matches current one-tag filter shape", function () {
  const scope = fixtureScope("single", ["cpg"], { cpg: null }, false);
  assert.equal(scope.mode, "single");
  assert.deepEqual(scope.tenantTags, ["cpg"]);
  assert.equal(scope.primary.tag, "cpg");
  assert.equal(scope.salesmanByTenant.cpg, null);
  const params: unknown[] = [scope.tenantTags];
  const sql = nteTenantInSql("h", "$1") + " AND " + salesmanPredicateSql("h", scope, params);
  assert.match(sql, /ANY\(\$1::text\[\]\)/);
  assert.match(sql, /AND TRUE/);
  const forced = fixtureScope("single", ["cpg"], { cpg: ["CT", "H"] }, false);
  const forcedParams: unknown[] = [];
  const forcedSql = salesmanPredicateSql("h", forced, forcedParams);
  assert.match(forcedSql, /ANY\(\$\d+::text\[\]\)/);
  const single = kpiFromTotals(SEP.cpg);
  assert.equal(single.invoiceCount, 2233);
  assert.equal(single.totalRevenue, 1441965.78);
  assert.equal(single.grossProfitPct, 22.51);
});

test("demo scope stays single and flips the cacheKey demo bit", function () {
  const live = fixtureScope("single", ["cpg"], { cpg: null }, false);
  const demo = fixtureScope("combined", ["cpg", "bf"], { cpg: null, bf: null }, true);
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
  assert.match(captured[0].strings.join(""), /AND TRUE/);
  const last = captured[0].strings[captured[0].strings.length - 2] || "";
  const afterSalesman = captured[0].strings[captured[0].strings.length - 1] || "";
  assert.match(afterSalesman, /^::text\s+IS NULL/);
  assert.ok(captured[0].values.indexOf("CT") >= 0);
  assert.ok(captured[0].values.some(function (v) {
    return Array.isArray(v) && v.indexOf("cpg") >= 0;
  }));
  void last;
});

test("Ask Mike combined mode must Pick one tenant", function () {
  const combined = fixtureScope("combined", ["bf", "cpg"]);
  assert.throws(function () {
    requireSingleTenantScope(combined);
  }, TenantScopeError);
  try {
    requireSingleTenantScope(combined);
  } catch (e) {
    assert.ok(e instanceof TenantScopeError);
    assert.equal(e.status, 400);
    assert.equal(e.message, "Pick one tenant");
  }
  const single = requireSingleTenantScope(fixtureScope("single", ["cpg"]));
  assert.equal(single.mode, "single");
  const ask = readRepo("app/api/ask/route.ts");
  assert.match(ask, /requireSingleTenantScope/);
  assert.match(ask, /Pick one tenant/);
});
