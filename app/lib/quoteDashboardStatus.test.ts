import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { formatCount, formatMoney } from "./format/display";
import { nyCalendarIso } from "./years";
import {
  OPEN_QUOTE_TABLE_LIMIT,
  QUOTE_DASHBOARD_DAYS_LEFT_SQL,
  QUOTE_DASHBOARD_STATUS_SQL,
  QUOTE_DASHBOARD_TODAY_SQL,
  accumulateQuoteDashboardKpis,
  clipOpenQuoteTable,
  outstandingQuoteTotals,
  quoteDashboardDaysLeft,
  quoteDashboardStatus,
} from "./quoteDashboardStatus";
import { defaultCustomer360Sources } from "./mikes360/customerBrief";
import { defaultSalesman360Sources } from "./mikes360/salesmanBrief";
import { MIKES_360_CACHE_KIND } from "./format/listCache";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("quote dashboard status is converted, then expired by date, else open", function () {
  const now = new Date("2026-10-18T16:00:00.000Z");
  assert.equal(quoteDashboardStatus(true, new Date("2026-12-01T00:00:00.000Z"), now), "Converted");
  assert.equal(quoteDashboardStatus(true, new Date("2020-01-01T00:00:00.000Z"), now), "Converted");
  assert.equal(quoteDashboardStatus(false, new Date("2026-10-17T00:00:00.000Z"), now), "Expired");
  assert.equal(quoteDashboardStatus(false, new Date("2026-10-18T00:00:00.000Z"), now), "Open");
  assert.equal(quoteDashboardStatus(false, new Date("2027-01-01T00:00:00.000Z"), now), "Open");
  assert.equal(quoteDashboardStatus(false, null, now), "Open");
});

test("quote expiry today is America/New_York, not UTC", function () {
  const stillOct18Et = new Date("2026-10-19T03:30:00.000Z");
  const exp = new Date("2026-10-18T00:00:00.000Z");
  assert.equal(nyCalendarIso(stillOct18Et), "2026-10-18");
  assert.equal(quoteDashboardStatus(false, exp, stillOct18Et), "Open");
  assert.equal(quoteDashboardDaysLeft(exp, stillOct18Et), 0);
  const oct19Et = new Date("2026-10-19T04:00:00.000Z");
  assert.equal(nyCalendarIso(oct19Et), "2026-10-19");
  assert.equal(quoteDashboardStatus(false, exp, oct19Et), "Expired");
  assert.equal(quoteDashboardDaysLeft(exp, oct19Et), -1);
  assert.match(QUOTE_DASHBOARD_STATUS_SQL, /America\/New_York/);
  assert.doesNotMatch(QUOTE_DASHBOARD_STATUS_SQL, /CURRENT_DATE/);
  const api = read("app/api/quotes/route.ts");
  assert.match(api, /quoteDashboardDaysLeft/);
  assert.doesNotMatch(api, /setHours\(0,\s*0,\s*0,\s*0\)/);
  assert.match(api, /T00:00:00Z/);
  assert.doesNotMatch(read("app/lib/crm/quoteTruth.ts"), /quoteDashboardStatus/);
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

test("M.R. ELECTRIC quotes dashboard Open $0 / Open 0 while Quoted stays $34.4M / 263", function () {
  const kpis = {
    quoted: 34_398_092.66,
    quotes: 263,
    gp: 0,
    gpPct: 0,
    fulfilledPct: (85 / 263) * 100,
    expiredPct: (178 / 263) * 100,
    openPct: 0,
    openQuoted: 0,
    openQuotes: 0,
    openGp: 0,
  };
  const open = outstandingQuoteTotals(kpis);
  assert.equal(formatMoney(kpis.quoted, { compact: true, empty: "$0" }), "$34.40M");
  assert.equal(formatCount(kpis.quotes, "0"), "263");
  assert.equal(formatMoney(open.sales, { compact: true, empty: "$0" }), "$0");
  assert.equal(formatCount(open.count, "0"), "0");
  assert.notEqual(open.sales, kpis.quoted);
  assert.notEqual(open.count, kpis.quotes);

  const page = read("app/open-order-dash/quotes/page.tsx");
  assert.match(page, /outstandingQuoteTotals/);
  assert.match(page, /<h1 className="text-2xl font-bold text-white">Quotes<\/h1>/);
  assert.match(page, /title="Quotes"/);
  assert.doesNotMatch(page, />Open Quotes</);
  assert.match(page, /title="Quoted \$"/);
  assert.match(page, /compactMoney\(kpis\.quoted \|\| 0\)/);
  assert.match(page, /compactCount\(kpis\.quotes \|\| 0\)/);
  assert.match(page, /title="Open \$"/);
  assert.match(page, /title="Open #"/);
  assert.match(page, /compactMoney\(open\.sales\)/);
  assert.match(page, /compactCount\(open\.count\)/);
  assert.match(page, /grid-cols-2 sm:grid-cols-3 xl:grid-cols-6/);
  assert.doesNotMatch(page, /lg:grid-cols-4/);
});

test("quote dashboard nav label is Quotes, not Open Quotes", function () {
  const tabs = read("app/lib/nav/tabs.ts");
  assert.match(tabs, /name: "Quotes", path: "\/open-order-dash\/quotes"/);
  assert.doesNotMatch(tabs, /name: "Open Quotes"/);
  assert.match(read("app/lib/mikes360/customerBrief.ts"), /label: "Quotes"/);
  assert.match(read("app/lib/askTools.ts"), /source\("Quotes", href\(scoped, "\/open-order-dash\/quotes"/);
  assert.match(read("app/lib/crm/askTools.ts"), /step\("Open Quotes", CRM_QUOTES_HREF\)/);
});

test("360 open quotes table shows all 12 for 0007287 and notes a 50-row cap", function () {
  const twelve = [];
  for (let i = 0; i < 12; i++) twelve.push({ quoteNum: "Q" + String(i + 1) });
  const all = clipOpenQuoteTable(twelve, 12);
  assert.equal(all.recent.length, 12);
  assert.equal(all.matching, 12);
  assert.equal(all.truncated, false);
  const sixty = [];
  for (let i = 0; i < 60; i++) sixty.push({ quoteNum: "Q" + String(i + 1) });
  const capped = clipOpenQuoteTable(sixty, 60);
  assert.equal(OPEN_QUOTE_TABLE_LIMIT, 50);
  assert.equal(capped.recent.length, 50);
  assert.equal(capped.matching, 60);
  assert.equal(capped.truncated, true);
  const customer360 = read("app/lib/mikes360/customer360.ts");
  const salesman360 = read("app/lib/mikes360/salesman360.ts");
  const customerPage = read("app/mikes-360/customer/page.tsx");
  const salesmanPage = read("app/mikes-360/salesman/page.tsx");
  assert.match(customer360, /clipOpenQuoteTable\(openQuoteList/);
  assert.match(salesman360, /clipOpenQuoteTable\(openQuoteList/);
  assert.match(customer360, /metric: "quoteOpen"/);
  assert.match(customer360, /pageSize: String\(OPEN_QUOTE_TABLE_LIMIT\)/);
  assert.match(salesman360, /pageSize: String\(OPEN_QUOTE_TABLE_LIMIT\)/);
  assert.doesNotMatch(customer360, /openQuoteList\.slice\(0,\s*8\)/);
  assert.doesNotMatch(salesman360, /openQuoteList\.slice\(0,\s*8\)/);
  assert.match(customerPage, /rows=\{\(quotes && quotes\.recent\) \|\| \[\]\}/);
  assert.match(salesmanPage, /rows=\{\(quotes && quotes\.recent\) \|\| \[\]\}/);
  assert.doesNotMatch(customerPage, /quotes\.recent\) \|\| \[\]\)\.slice/);
  assert.doesNotMatch(salesmanPage, /quotes\.recent\) \|\| \[\]\)\.slice/);
  assert.match(customerPage, /Showing \{/);
  assert.match(salesmanPage, /Showing \{/);
  assert.match(customerPage, /quotes\.truncated/);
  assert.match(salesmanPage, /quotes\.truncated/);
});

test("360 quotes dash link and sources say Quotes, not Open Quotes", function () {
  const customerPage = read("app/mikes-360/customer/page.tsx");
  const salesmanPage = read("app/mikes-360/salesman/page.tsx");
  const customerBrief = read("app/lib/mikes360/customerBrief.ts");
  const salesmanBrief = read("app/lib/mikes360/salesmanBrief.ts");
  const askMike = read("app/components/AskMikeSummary.tsx");
  assert.match(customerPage, /Quotes dash →/);
  assert.match(salesmanPage, /Quotes dash →/);
  assert.doesNotMatch(customerPage, /Open quotes dash/);
  assert.doesNotMatch(salesmanPage, /Open quotes dash/);
  assert.match(customerBrief, /label: "Quotes"/);
  assert.match(salesmanBrief, /label: "Quotes"/);
  assert.doesNotMatch(customerBrief, /label: "Open Quotes"/);
  assert.doesNotMatch(salesmanBrief, /label: "Open Quotes"/);
  assert.match(askMike, /from \{src\.label\}/);
  const hrefs = {
    scorecard: "/scorecard",
    invoices: "/invoices",
    ar: "/ar",
    arOverdue: "/ar?overdue=1",
    orders: "/orders",
    quotes: "/open-order-dash/quotes",
    customerScorecard: "/customer-scorecard",
    topCustomers: "/top",
    margin: "/margin",
  };
  const customerQuote = defaultCustomer360Sources(hrefs).find(function (src) {
    return src.href === hrefs.quotes;
  });
  const salesmanQuote = defaultSalesman360Sources(hrefs).find(function (src) {
    return src.href === hrefs.quotes;
  });
  assert.equal(customerQuote && customerQuote.label, "Quotes");
  assert.equal(salesmanQuote && salesmanQuote.label, "Quotes");
  assert.notEqual(MIKES_360_CACHE_KIND, "mikes-360");
});

test("quotes API and quote drilldown share the dashboard open CASE", function () {
  const api = read("app/api/quotes/route.ts");
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const quotesPage = read("app/open-order-dash/quotes/page.tsx");
  const customerPage = read("app/mikes-360/customer/page.tsx");
  const salesmanPage = read("app/mikes-360/salesman/page.tsx");
  const customer360 = read("app/lib/mikes360/customer360.ts");
  const salesman360 = read("app/lib/mikes360/salesman360.ts");
  const brief = read("app/lib/executiveOverview.ts");
  const presented = read("app/lib/quotesMerge.ts");
  assert.match(api, /quoteDashboardStatus/);
  assert.match(api, /accumulateQuoteDashboardKpis/);
  assert.match(presented, /openQuoted:\s*kpis\.openQuoted/);
  assert.match(presented, /openQuotes:\s*kpis\.openQuotes/);
  const caseRe = new RegExp(escapeRegExp(QUOTE_DASHBOARD_STATUS_SQL), "g");
  const cases = drill.match(caseRe) || [];
  assert.equal(cases.length, 3, "quote drilldown SQL must use the shared open CASE three times");
  const daysRe = new RegExp(escapeRegExp(QUOTE_DASHBOARD_DAYS_LEFT_SQL), "g");
  const days = drill.match(daysRe) || [];
  assert.equal(days.length, 3, "quote drilldown days_left must use ET today three times");
  assert.doesNotMatch(drill, /exp_date < CURRENT_DATE/);
  assert.doesNotMatch(drill, /exp_date - CURRENT_DATE/);
  assert.match(quotesPage, /outstandingQuoteTotals\(kpis\)/);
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
  assert.equal(QUOTE_DASHBOARD_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
  assert.match(brief, new RegExp("exp_date >= " + escapeRegExp(QUOTE_DASHBOARD_TODAY_SQL)));
  assert.match(brief, new RegExp("exp_date <= \\(" + escapeRegExp(QUOTE_DASHBOARD_TODAY_SQL) + " \\+ 14\\)"));
  assert.doesNotMatch(brief, /exp_date >= CURRENT_DATE/);
  assert.doesNotMatch(brief, /CURRENT_DATE \+ 14/);
  assert.doesNotMatch(api, /ALTER\s+TABLE/i);
  assert.doesNotMatch(drill, /ALTER\s+TABLE/i);
});
