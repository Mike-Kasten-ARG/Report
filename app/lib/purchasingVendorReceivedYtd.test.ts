import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  parsePurchasingQuery,
  purchasingKpiBounds,
  purchasingKpiWindow,
  vendorRollupPeriodLabels,
} from "./purchasingQuery";

const NOW = new Date("2026-10-18T16:00:00Z");

function readRepo(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function req(qs = "") {
  return new Request("http://local.test/api/purchasing/vendors" + (qs ? "?" + qs : ""));
}

test("vendor Received YTD is receipt-date KPI-window SUM with bound tenant tags", function () {
  const lib = readRepo("app/lib/purchasingLib.ts");
  const loadVendors = lib.slice(lib.indexOf("export async function loadVendors"), lib.indexOf("export async function loadLateInbound"));
  const receivedStart = loadVendors.indexOf("const recAmt = receiptAmountSql(schema)");
  const receivedEnd = loadVendors.indexOf("const hPo = hIdent(schema, \"poNum\")");
  assert.ok(receivedStart >= 0 && receivedEnd > receivedStart, "vendor received SQL stays in loadVendors");
  const received = loadVendors.slice(receivedStart, receivedEnd);
  assert.match(received, /const recDate = rIdent\(schema, "recDate"\)/);
  assert.match(received, /sqlDate\(recDate\)/);
  assert.match(received, /BETWEEN \$1::date AND \$2::date/);
  assert.match(received, /const recParams = \[q\.kpiStart, q\.kpiEnd\]/);
  assert.match(received, /receiptAmountSql\(schema\)/);
  assert.match(received, /COALESCE\(SUM\(" \+\s*recAmt\s*\+\s*"\), 0\)/);
  assert.match(received, /receiptScopeAnd\("r", recParams, receiptScope\)/);
  assert.match(received, /GROUP BY 1, 2/);
  assert.doesNotMatch(received, /poDate|inv_date|invoice/);
  assert.doesNotMatch(received, /line_type|COMPLETE/);
  assert.match(lib, /function receiptScopeAnd[\s\S]*ANY\(\$" \+ params\.length \+ "::text\[\]\)/);
  assert.doesNotMatch(received, /tenant_id::text\) = '/);
  assert.match(loadVendors, /const kpiLabel = purchasingKpiBounds\(q\)\.label/);
  assert.match(loadVendors, /kpiLabel,/);
});

test("no-year vendors window is MTD and headers say Received MTD, not YTD", function () {
  const q = parsePurchasingQuery(req(), null, NOW);
  const window = purchasingKpiWindow(q.year, q.month, NOW);
  const bounds = purchasingKpiBounds(q, NOW);
  assert.equal(q.kpiLabel, "MTD");
  assert.equal(window.kpiLabel, "MTD");
  assert.equal(bounds.label, "MTD");
  const period = vendorRollupPeriodLabels(bounds.label);
  assert.equal(period.orderedHeader, "Ordered MTD");
  assert.equal(period.receivedHeader, "Received MTD");
  assert.equal(period.receivedTooltip, "Received MTD, by receipt date");
  assert.equal(period.receivedHeader.indexOf("YTD"), -1);
  assert.equal(period.orderedHeader.indexOf("YTD"), -1);
});

test("year-only vendors window is YTD and headers say Received YTD", function () {
  const q = parsePurchasingQuery(req("year=2026"), null, NOW);
  const window = purchasingKpiWindow(q.year, q.month, NOW);
  const bounds = purchasingKpiBounds(q, NOW);
  assert.equal(q.kpiLabel, "YTD");
  assert.equal(window.kpiLabel, "YTD");
  assert.equal(bounds.label, "YTD");
  const period = vendorRollupPeriodLabels(bounds.label);
  assert.equal(period.orderedHeader, "Ordered YTD");
  assert.equal(period.receivedHeader, "Received YTD");
  assert.equal(period.receivedTooltip, "Received YTD, by receipt date");
});

test("Vendors page and export labels come from kpiLabel, not a hardcoded YTD", function () {
  const page = readRepo("app/purchasing-dash/vendors/page.tsx");
  assert.match(page, /vendorRollupPeriodLabels\(data\?\.kpiLabel\)/);
  assert.match(page, /\{period\.orderedHeader\}/);
  assert.match(page, /title=\{period\.receivedTooltip\}/);
  assert.match(page, /\{period\.receivedHeader\}/);
  assert.doesNotMatch(page, /Received YTD/);
  assert.doesNotMatch(page, /YTD ordered/);
  const route = readRepo("app/api/purchasing/vendors/route.ts");
  assert.match(route, /vendorRollupPeriodLabels\(data\.kpiLabel\)/);
  assert.match(route, /period\.orderedHeader/);
  assert.match(route, /period\.receivedHeader/);
  assert.doesNotMatch(route, /period\.receivedTooltip/);
  assert.doesNotMatch(route, /"YTD ordered"/);
  assert.doesNotMatch(route, /"Received YTD, by receipt date"/);
  const helper = readRepo("app/lib/purchasingQuery.ts");
  assert.match(helper, /orderedHeader: "Ordered " \+ label/);
  assert.match(helper, /receivedHeader: "Received " \+ label/);
  assert.match(helper, /receivedTooltip: "Received " \+ label \+ ", by receipt date"/);
  const overview = readRepo("app/purchasing-dash/overview/page.tsx");
  assert.match(overview, /subtitle=\{receiptFeedLoaded \? "By receipt date"/);
});
