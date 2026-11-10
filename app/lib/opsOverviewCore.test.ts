import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { OPS_CORE_QUERY_CONTRACT, OPS_QTY_SQL } from "./opsOverviewCore";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("Fill & Rates core scans the KPI window from invoice headers, not a 3-year line seq-scan", function () {
  const src = readRepo("app/lib/opsOverviewCore.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  assert.equal(src.indexOf("FROM public.nte_so_h"), -1);
  assert.equal(src.indexOf("loadOpsCatalogs"), -1);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf("INNER JOIN public.nte_invoice_d d") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(/\bh\.inv_date\s*>=/.test(src), false);
  assert.equal(src.indexOf("kpiStart") >= 0, true);
  assert.equal(src.indexOf("prevStart"), -1);
  assert.equal(src.indexOf("startDate"), -1);
  assert.equal(OPS_CORE_QUERY_CONTRACT.scanKpiWindowOnly, true);
  assert.equal(OPS_CORE_QUERY_CONTRACT.driveFromInvoiceHeader, true);
  assert.equal(OPS_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(OPS_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");
  assert.equal(OPS_QTY_SQL.indexOf("REPLACE(REPLACE(TRIM(") >= 0, true);
});

test("Fill & Rates core route stays a thin lambda on the slim loader", function () {
  const src = readRepo("app/api/ops/overview/core/route.ts");
  assert.equal(src.indexOf("loadOverviewCore") >= 0, true);
  assert.equal(src.indexOf("from \"../../../../lib/opsLib\""), -1);
  assert.equal(src.indexOf("loadOverviewSlices"), -1);
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("maxDuration = 15") >= 0, true);
});

test("Fill & Rates core charts group the same KPI-window invoice book by month", function () {
  const src = readRepo("app/lib/opsOverviewCore.ts");
  assert.equal(src.indexOf("GROUP BY 1") >= 0, true);
  assert.equal(src.indexOf("TO_CHAR(h.inv_date::date, 'YYYY-MM')") >= 0, true);
  assert.equal(src.indexOf("rates: rates") >= 0, true);
  assert.equal(src.indexOf("invoices: invoiceSeries") >= 0, true);
  assert.equal(src.indexOf('dwh."LINE.ITEM.WHSE"') >= 0, true);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
});

test("Fill & Rates slices drive from headers and do not REGEXP qty columns", function () {
  const src = readRepo("app/lib/opsOverviewSlices.ts");
  assert.equal(src.indexOf('NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP")'), -1);
  assert.equal(src.indexOf('NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP")') >= 0, true);
  assert.equal(src.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(src.indexOf("opsInvoiceScanStart") >= 0, true);
  assert.equal(src.indexOf('dwh."LINE.ITEM.WHSE"') >= 0, true);
  assert.equal(src.indexOf("soStartDate"), -1);
  assert.equal(/SELECT\s+\*\s+FROM/i.test(src), false);
});

test("Fill & Rates page paints chrome via core then slices, not one blocking fetch", function () {
  const src = readRepo("app/operations-dash/overview/page.tsx");
  assert.equal(src.indexOf("useOpsOverviewLoad") >= 0, true);
  assert.equal(src.indexOf("next/dynamic") >= 0, true);
  assert.equal(src.indexOf('fetch("/api/ops/overview"'), -1);
});
