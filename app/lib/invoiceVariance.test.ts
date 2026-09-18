import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  formatVariancePct,
  invoiceVarianceWindows,
  parseVarianceBy,
  parseVarianceCompare,
  shapeVarianceRow,
  sortVarianceRows,
  sortVarianceRowsDefault,
  variancePct,
  varianceToneClass,
} from "./invoiceVariance";
import { INVOICE_VARIANCE_CORE_QUERY_CONTRACT } from "./invoiceVarianceLoad";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("MoM and YoY windows honor sidebar year/month", function () {
  const now = new Date("2026-09-16T16:00:00Z");
  const mom = invoiceVarianceWindows("mom", 2026, 9, now);
  assert.equal(mom.compare, "mom");
  assert.equal(mom.currentStart, "2026-09-01");
  assert.equal(mom.currentEnd, "2026-09-16");
  assert.equal(mom.priorStart, "2026-08-01");
  assert.equal(mom.priorEnd, "2026-08-16");
  assert.equal(mom.vsLabel, "MoM");

  const yoyMonth = invoiceVarianceWindows("yoy", 2026, 9, now);
  assert.equal(yoyMonth.currentStart, "2026-09-01");
  assert.equal(yoyMonth.currentEnd, "2026-09-16");
  assert.equal(yoyMonth.priorStart, "2025-09-01");
  assert.equal(yoyMonth.priorEnd, "2025-09-16");
  assert.equal(yoyMonth.vsLabel, "LMTD");

  const yoyYear = invoiceVarianceWindows("yoy", 2026, null, now);
  assert.equal(yoyYear.currentStart, "2026-01-01");
  assert.equal(yoyYear.currentEnd, "2026-09-16");
  assert.equal(yoyYear.priorStart, "2025-01-01");
  assert.equal(yoyYear.priorEnd, "2025-09-16");
  assert.equal(yoyYear.vsLabel, "LYTD");
});

test("pct, tone, and default sort put downs first", function () {
  assert.equal(variancePct(120, 100), 20);
  assert.equal(variancePct(80, 100), -20);
  assert.equal(variancePct(50, 0), null);
  assert.equal(formatVariancePct(-12.5), "-12.5%");
  assert.equal(formatVariancePct(4), "+4.0%");
  assert.equal(varianceToneClass(-10, -5), "text-red-400");
  assert.equal(varianceToneClass(10, 5), "text-green-400");

  const down = shapeVarianceRow({ id: "Lee", name: "Lee", current: 80, prior: 100 });
  const up = shapeVarianceRow({ id: "Pat", name: "Pat", current: 120, prior: 100 });
  const worse = shapeVarianceRow({ id: "Sam", name: "Sam", current: 20, prior: 100 });
  assert.equal(down && down.down, true);
  assert.equal(up && up.down, false);
  const sorted = sortVarianceRowsDefault([up, down, worse].filter(Boolean) as any);
  assert.deepEqual(
    sorted.map(function (row) {
      return row.id;
    }),
    ["Sam", "Lee", "Pat"]
  );
  const byName = sortVarianceRows(sorted, "name", "asc");
  assert.equal(byName[0].id, "Lee");
});

test("query parsers default to MoM salesman", function () {
  assert.equal(parseVarianceCompare("yoy"), "yoy");
  assert.equal(parseVarianceCompare("MoM"), "mom");
  assert.equal(parseVarianceBy("customer"), "customer");
  assert.equal(parseVarianceBy(""), "salesman");
});

test("invoice variance core stays chrome-first and cheap", function () {
  assert.equal(INVOICE_VARIANCE_CORE_QUERY_CONTRACT.usesRegexpReplace, false);
  assert.equal(INVOICE_VARIANCE_CORE_QUERY_CONTRACT.usesSelectStar, false);
  assert.equal(INVOICE_VARIANCE_CORE_QUERY_CONTRACT.usesCreateIndex, false);
  assert.equal(INVOICE_VARIANCE_CORE_QUERY_CONTRACT.driveFromInvoiceHeader, true);
  assert.equal(INVOICE_VARIANCE_CORE_QUERY_CONTRACT.deferLineBreakdowns, true);
  assert.equal(INVOICE_VARIANCE_CORE_QUERY_CONTRACT.invDatePredicate, "h.inv_date::date");

  const load = read("app/lib/invoiceVarianceLoad.ts");
  const page = read("app/invoice-dash/variance/page.tsx");
  const rollup = read("app/api/invoice/variance/route.ts");
  const breakdown = read("app/api/invoice/variance/breakdown/route.ts");
  assert.equal(load.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(load.indexOf("CREATE INDEX"), -1);
  assert.equal(load.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(/SELECT\s+\*\s+FROM\s+public\.nte_/i.test(load), false);
  assert.equal(load.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(load.indexOf("loadInvoiceVarianceBreakdown") >= 0, true);
  assert.equal(rollup.indexOf("loadInvoiceVarianceRollup") >= 0, true);
  assert.equal(rollup.indexOf("FROM public.nte_invoice_d"), -1);
  assert.equal(breakdown.indexOf("loadInvoiceVarianceBreakdown") >= 0, true);
  assert.equal(page.indexOf("/api/invoice/variance/breakdown") >= 0, true);
  assert.equal(page.indexOf("SELECT *"), -1);
});

test("Invoice Dash exposes Variance without touching Customer 360 files", function () {
  const tabs = read("app/lib/nav/tabs.ts");
  assert.equal(tabs.indexOf('{ name: "Variance", path: "/invoice-dash/variance" }') >= 0, true);
  const customer360 = read("app/lib/mikes360/customer360.ts");
  const customerPage = read("app/mikes-360/customer/page.tsx");
  assert.equal(customer360.indexOf("invoiceVariance"), -1);
  assert.equal(customerPage.indexOf("invoiceVariance"), -1);
});
