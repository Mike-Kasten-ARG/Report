import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  filterVarianceRows,
  formatVariancePct,
  invoiceDashWindows,
  parseVarianceBy,
  parseVarianceCompare,
  parseVarianceSearch,
  shapeVarianceRow,
  sortVarianceRows,
  sortVarianceRowsDefault,
  variancePct,
  varianceSearchLike,
  varianceToneClass,
} from "./invoiceDashVariance";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("MoM and YoY windows honor sidebar year/month via years.ts helpers", function () {
  const now = new Date("2026-09-16T16:00:00Z");
  const mom = invoiceDashWindows("mom", 2026, 9, now);
  assert.equal(mom.compare, "mom");
  assert.equal(mom.currentStart, "2026-09-01");
  assert.equal(mom.currentEnd, "2026-09-16");
  assert.equal(mom.priorStart, "2026-08-01");
  assert.equal(mom.priorEnd, "2026-08-16");
  assert.equal(mom.vsLabel, "MoM");

  const yoyMonth = invoiceDashWindows("yoy", 2026, 9, now);
  assert.equal(yoyMonth.currentStart, "2026-09-01");
  assert.equal(yoyMonth.currentEnd, "2026-09-16");
  assert.equal(yoyMonth.priorStart, "2025-09-01");
  assert.equal(yoyMonth.priorEnd, "2025-09-16");
  assert.equal(yoyMonth.vsLabel, "LMTD");

  const yoyYear = invoiceDashWindows("yoy", 2026, null, now);
  assert.equal(yoyYear.currentStart, "2026-01-01");
  assert.equal(yoyYear.currentEnd, "2026-09-16");
  assert.equal(yoyYear.priorStart, "2025-01-01");
  assert.equal(yoyYear.priorEnd, "2025-09-16");
  assert.equal(yoyYear.vsLabel, "LYTD");
});

test("pct matches 360 sales math and default sort puts downs first", function () {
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

test("variance search matches customer name or number without scrolling the table", function () {
  const acme = shapeVarianceRow({ id: "1001", name: "Acme Supply", current: 80, prior: 100 });
  const beta = shapeVarianceRow({ id: "2002", name: "Beta Co", current: 120, prior: 100 });
  const rows = [acme, beta].filter(Boolean) as any;
  assert.equal(parseVarianceSearch("  acme  "), "acme");
  assert.equal(varianceSearchLike(""), null);
  assert.equal(varianceSearchLike("acme"), "%acme%");
  assert.equal(varianceSearchLike("%ac_me%"), "%acme%");
  assert.deepEqual(
    filterVarianceRows(rows, "acme").map(function (row) {
      return row.id;
    }),
    ["1001"]
  );
  assert.deepEqual(
    filterVarianceRows(rows, "2002").map(function (row) {
      return row.id;
    }),
    ["2002"]
  );
  assert.equal(filterVarianceRows(rows, "zzz").length, 0);
  assert.equal(filterVarianceRows(rows, "").length, 2);
});

test("Invoice Dash variance SQL stays on nte_invoice_* patterns and is chrome-first", function () {
  const rollup = read("app/api/invoice/variance/route.ts");
  const breakdown = read("app/api/invoice/variance/breakdown/route.ts");
  const page = read("app/invoice-dash/variance/page.tsx");
  assert.equal(rollup.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(rollup.indexOf("CREATE INDEX"), -1);
  assert.equal(/SELECT\s+\*\s+FROM\s+public\.nte_/i.test(rollup), false);
  assert.equal(rollup.indexOf("FROM public.nte_invoice_h h") >= 0, true);
  assert.equal(rollup.indexOf("REPLACE(REPLACE(TRIM(h.mdse_amt)") >= 0, true);
  assert.equal(rollup.indexOf("INNER JOIN public.nte_invoice_d"), -1);
  assert.equal(rollup.indexOf("FROM public.nte_invoice_d ddim") >= 0, true);
  assert.equal(rollup.indexOf("varianceSearchLike") >= 0, true);
  assert.equal(rollup.indexOf("ADD COLUMN"), -1);
  assert.equal(rollup.indexOf("ALTER TABLE"), -1);
  assert.equal(breakdown.indexOf("FROM public.nte_invoice_d d") >= 0, true);
  assert.equal(breakdown.indexOf('TRIM(d."LINE.EXT")') >= 0, true);
  assert.equal(breakdown.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(page.indexOf("/api/invoice/variance/breakdown") >= 0, true);
  assert.equal(page.indexOf("Search customer name or number") >= 0, true);
  assert.equal(page.indexOf("invoice-variance-search") >= 0, true);
  assert.equal(page.indexOf("filterVarianceRows") >= 0, true);
  assert.equal(page.indexOf("WhyDownChip") >= 0, true);
  assert.equal(page.indexOf("overlayAskSalesmanHref") >= 0, true);
  assert.equal(page.indexOf("useDemoMode") >= 0, true);
});

test("Invoice Dash variance stays off Coder 5 customer-360 / CRM Account files", function () {
  const owned = [
    "app/api/invoice/variance/route.ts",
    "app/api/invoice/variance/breakdown/route.ts",
    "app/invoice-dash/variance/page.tsx",
    "app/lib/invoiceDashVariance.ts",
  ];
  for (let i = 0; i < owned.length; i++) {
    const src = read(owned[i]);
    assert.equal(src.indexOf("mikes360/customerVariance"), -1);
    assert.equal(src.indexOf("loadCustomerVariance"), -1);
    assert.equal(src.indexOf("CustomerVarianceSection"), -1);
    assert.equal(src.indexOf("/api/mikes-360/customers/"), -1);
    assert.equal(src.indexOf("/api/crm/accounts/"), -1);
    assert.equal(src.indexOf("hermes-b2b"), -1);
  }
  const customer360 = read("app/lib/mikes360/customer360.ts");
  const customerPage = read("app/mikes-360/customer/page.tsx");
  assert.equal(customer360.indexOf("invoiceDashVariance"), -1);
  assert.equal(customerPage.indexOf("invoiceDashVariance"), -1);
  const tabs = read("app/lib/nav/tabs.ts");
  assert.equal(tabs.indexOf('{ name: "Variance", path: "/invoice-dash/variance" }') >= 0, true);
});
