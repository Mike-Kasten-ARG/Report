import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  QUOTE_DASHBOARD_STATUS_SQL,
  accumulateQuoteDashboardKpis,
  outstandingQuoteTotals,
  quoteDashboardStatus,
} from "./quoteDashboardStatus";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("quote dashboard status is converted, then expired by date, else open", function () {
  const now = new Date("2026-10-18T00:00:00");
  assert.equal(quoteDashboardStatus(true, new Date("2026-12-01T00:00:00"), now), "Converted");
  assert.equal(quoteDashboardStatus(true, new Date("2020-01-01T00:00:00"), now), "Converted");
  assert.equal(quoteDashboardStatus(false, new Date("2026-10-17T00:00:00"), now), "Expired");
  assert.equal(quoteDashboardStatus(false, new Date("2026-10-18T00:00:00"), now), "Open");
  assert.equal(quoteDashboardStatus(false, new Date("2027-01-01T00:00:00"), now), "Open");
  assert.equal(quoteDashboardStatus(false, null, now), "Open");
});

test("M.R. ELECTRIC 0000189 outstanding card is 0 open / $0, not the 263-quote book", function () {
  const rows = [];
  for (let i = 0; i < 85; i++) rows.push({ status: "Converted", sales: 120000, gp: 18000 });
  for (let i = 0; i < 178; i++) rows.push({ status: "Expired", sales: 135382.54, gp: 20000 });
  const kpis = accumulateQuoteDashboardKpis(rows);
  assert.equal(kpis.quotes, 263);
  assert.equal(kpis.converted, 85);
  assert.equal(kpis.expired, 178);
  assert.equal(kpis.open, 0);
  assert.equal(kpis.openQuotes, 0);
  assert.equal(kpis.openQuoted, 0);
  assert.ok(kpis.quoted > 34_000_000);
  const card = outstandingQuoteTotals(kpis);
  assert.equal(card.count, 0);
  assert.equal(card.sales, 0);
  assert.notEqual(card.sales, kpis.quoted);
  assert.notEqual(card.count, kpis.quotes);
});

test("outstanding totals never fall back to all-book quoted/quotes", function () {
  const leaked = outstandingQuoteTotals({
    quoted: 34_398_092.66,
    quotes: 263,
  } as { openQuoted?: unknown; openQuotes?: unknown });
  assert.equal(leaked.count, 0);
  assert.equal(leaked.sales, 0);
  const shelby = outstandingQuoteTotals({
    quoted: 47_103_927.26,
    quotes: 364,
    openQuoted: 463_070.42,
    openQuotes: 8,
  });
  assert.equal(shelby.count, 8);
  assert.equal(shelby.sales, 463070.42);
});

test("quotes API and quote drilldown share the dashboard open CASE", function () {
  const api = read("app/api/quotes/route.ts");
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const customerPage = read("app/mikes-360/customer/page.tsx");
  const salesmanPage = read("app/mikes-360/salesman/page.tsx");
  const customer360 = read("app/lib/mikes360/customer360.ts");
  const salesman360 = read("app/lib/mikes360/salesman360.ts");
  const brief = read("app/lib/executiveOverview.ts");
  assert.match(api, /quoteDashboardStatus/);
  assert.match(api, /accumulateQuoteDashboardKpis/);
  assert.match(api, /openQuoted:\s*kpis\.openQuoted/);
  assert.match(api, /openQuotes:\s*kpis\.openQuotes/);
  const caseRe = new RegExp(escapeRegExp(QUOTE_DASHBOARD_STATUS_SQL), "g");
  const cases = drill.match(caseRe) || [];
  assert.equal(cases.length, 3, "quote drilldown SQL must use the shared open CASE three times");
  assert.match(customerPage, /kpis\.openQuoted/);
  assert.match(customerPage, /kpis\.openQuotes/);
  assert.doesNotMatch(
    customerPage.slice(customerPage.indexOf("Quotes outstanding"), customerPage.indexOf("Quotes outstanding") + 500),
    /kpis\.quoted/
  );
  assert.match(salesmanPage, /kpis\.openQuoted/);
  assert.match(customer360, /outstandingQuoteTotals/);
  assert.match(salesman360, /outstandingQuoteTotals/);
  assert.match(read("app/lib/mikes360/customerBrief.ts"), /openQuoteSales/);
  assert.match(read("app/lib/mikes360/salesmanBrief.ts"), /openQuoteSales/);
  assert.match(brief, /converted = false/);
  assert.match(brief, /exp_date >= CURRENT_DATE/);
  assert.doesNotMatch(api, /ALTER\s+TABLE/i);
  assert.doesNotMatch(drill, /ALTER\s+TABLE/i);
});
