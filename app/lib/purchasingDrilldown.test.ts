import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildDrilldownHref, formatPurchasingDrilldownCount } from "./drilldown";
import { UNAVAILABLE_LABEL } from "./format/display";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("purchasing drill-through header drops GP and merchandise amount", function () {
  const page = read("app/components/RawDataPage.tsx");
  assert.match(page, /data\?\.dash === ["']purchasing["']/);
  assert.match(page, /Line count/);
  assert.match(page, /POs/);
  assert.match(page, /hideGp/);
  assert.match(page, /data\?\.dash === ["']purchasing["']\s*\n\s*\? data\?\.amountLabel/);
  assert.match(page, /formatPurchasingDrilldownCount/);
  assert.doesNotMatch(page, /poCount \|\| 0/);
  assert.doesNotMatch(page, /lineCount \?\? totalRows/);
});

test("unloaded receipt drilldown Line count and POs tiles are Not available, not 0", function () {
  assert.equal(formatPurchasingDrilldownCount(null, 0, false), UNAVAILABLE_LABEL);
  assert.equal(formatPurchasingDrilldownCount(undefined, 12, false), UNAVAILABLE_LABEL);
  assert.notEqual(formatPurchasingDrilldownCount(null, 0, false), "0");
  assert.equal(formatPurchasingDrilldownCount(0, 0, true), "0");
  assert.equal(formatPurchasingDrilldownCount(12, 0, true), "12");
  assert.equal(formatPurchasingDrilldownCount(null, 8, true), "8");
});

test("omitted feed_loaded fails closed so a POs tile cannot show 0", function () {
  assert.equal(formatPurchasingDrilldownCount(null, 0, undefined), UNAVAILABLE_LABEL);
  assert.equal(formatPurchasingDrilldownCount(undefined, 0, undefined), UNAVAILABLE_LABEL);
  assert.notEqual(formatPurchasingDrilldownCount(null, 0, undefined), "0");
  assert.equal(formatPurchasingDrilldownCount(null, 12, undefined), UNAVAILABLE_LABEL);
});

test("sales drill-through header still uses merchandise amount and GP", function () {
  const page = read("app/components/RawDataPage.tsx");
  assert.match(page, /Merchandise amount/);
  assert.match(page, /gpLabel \|\| ["']GP \$["']/);
});

test("open / overdue KPI drills do not reuse the broken yearInUrl date gate", function () {
  const drill = read("app/lib/loadPurchasingDrilldown.ts");
  assert.match(drill, /yearInUrl:\s*false/);
  assert.match(drill, /po:\s*null/);
  assert.match(drill, /purchasingPeriodBounds/);
});

test("receipts MTD and YTD cards pass distinct period filters", function () {
  const src = read("app/purchasing-dash/receipts/page.tsx");
  assert.match(src, /metric:\s*["']poReceipts["'],\s*period:\s*["']mtd["']/);
  assert.match(src, /metric:\s*["']poReceivedYtd["'],\s*period:\s*["']mtd["']/);
  assert.match(src, /metric:\s*["']poReceipts["'],\s*period:\s*["']ytd["']/);
  assert.match(src, /metric:\s*["']poReceivedYtd["'],\s*period:\s*["']ytd["']/);
});

test("purchasing drill href keeps year, month, branch, buyer, vendor", function () {
  const href = buildDrilldownHref({
    dash: "purchasing",
    metric: "poOrderedYtd",
    year: "2026",
    month: "10",
    branch: "10",
    buyer: "Pat",
    vendor: "Acme",
  });
  assert.match(href, /\/purchasing-dash\/drilldown/);
  assert.match(href, /metric=poOrderedYtd/);
  assert.match(href, /year=2026/);
  assert.match(href, /month=10/);
  assert.match(href, /branch=10/);
  assert.match(href, /buyer=Pat/);
  assert.match(href, /vendor=Acme/);
});

test("ContextMenu copies buyer onto purchasing drills", function () {
  const src = read("app/components/ContextMenu.tsx");
  assert.match(src, /buyer:\s*searchParams\.get\(["']buyer["']\)/);
});

test("drilldown GET stays on the explicit salesmanScope path and demoJson", function () {
  const route = read("app/api/drilldown/route.ts");
  assert.match(route, /requireApiTenant/);
  assert.match(route, /querySalesmanScope\(scoped\.scope\)/);
  assert.match(route, /return demoJson\(/);
  const loader = read("app/lib/loadPurchasingDrilldown.ts");
  assert.match(loader, /parsePurchasingQuery\(request,\s*options && options\.salesmanScope\)/);
  assert.match(loader, /resolveDemoPurchasingQuery/);
});

const DISTINCT_WINDOW =
  /\b(?:COUNT|SUM|AVG|MIN|MAX)\s*\(\s*DISTINCT[\s\S]{0,240}?\)\s*OVER\s*\(/i;

function purchasingDrillBuilders() {
  return [
    read("app/lib/purchasingLib.ts"),
    read("app/lib/loadPurchasingDrilldown.ts"),
    read("app/lib/purchasingQuery.ts"),
  ];
}

test("purchasing drill SQL never uses DISTINCT inside a window aggregate", function () {
  const oldWindow =
    "COUNT(DISTINCT TRIM((h.\"PO#\")::text)) OVER() as po_count FROM public.nte_po_h h";
  assert.equal(DISTINCT_WINDOW.test(oldWindow), true, "regex must reject the prod-failing DISTINCT OVER SQL");
  const builders = purchasingDrillBuilders();
  for (let i = 0; i < builders.length; i++) {
    assert.equal(DISTINCT_WINDOW.test(builders[i]), false, "builder " + i + " has DISTINCT window aggregate");
  }
  const lib = builders[0];
  const ordered = lib.slice(lib.indexOf("export async function loadOrderedPos"));
  assert.equal(ordered.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(ordered.indexOf(") OVER()"), -1);
  assert.match(lib, /COUNT\(DISTINCT NULLIF\(TRIM\(po_num\), ''\)\)/);
  assert.match(lib, /CROSS JOIN/);
});

function aggregateSubquery(sql) {
  const match = sql.match(/CROSS JOIN \(([\s\S]*?)\) agg/);
  assert.ok(match, "expected CROSS JOIN aggregate subquery");
  return match[1];
}

test("generated ordered-drill SQL keeps full-set totals without DISTINCT OVER", async function () {
  const { buildOrderedPosListSql } = await import("./purchasingLib.ts");
  const sql = buildOrderedPosListSql({
    selectList: "h.po_num as po_num, h.total_value as total_value",
    filtSql: " AND TRIM(h.tenant_id::text) = $1 AND COALESCE(NULLIF(TRIM((h.branch)::text), ''), 'Unknown') = $2",
    dateFilter: " AND h.po_date::date BETWEEN $3::date AND $4::date",
    sortKey: "total_value",
    sortDir: "DESC",
    sumExpr: "total_value",
    distinctPo: true,
  });
  assert.equal(DISTINCT_WINDOW.test(sql), false);
  assert.doesNotMatch(sql, /\bDISTINCT\b[\s\S]{0,80}\bOVER\s*\(/i);
  assert.match(sql, /WITH scoped AS/);
  assert.match(sql, /COUNT\(DISTINCT NULLIF\(TRIM\(po_num\), ''\)\)/);
  assert.match(sql, /COALESCE\(SUM\(total_value\), 0\)/);
  assert.match(sql, /COUNT\(\*\)::int as total_rows/);
  assert.match(sql, /BETWEEN \$3::date AND \$4::date/);
  assert.match(sql, /TRIM\(h\.tenant_id::text\) = \$1/);
  assert.doesNotMatch(aggregateSubquery(sql), /\bLIMIT\b/i);
});

test("receipts drill header aggregates are unbounded and use the card amount expression", async function () {
  const { buildReceiptsListSql } = await import("./purchasingLib.ts");
  const cardAmt = "COALESCE(NULLIF(REGEXP_REPLACE(TRIM((r.\"EXT\")), '[,[:space:]]', '', 'g'), '')::numeric, 0)";
  const sql = buildReceiptsListSql({
    selectList: "r.rec_date::text as rec_date, r.po_num as po_num, " + cardAmt + " as ext",
    whereSql: "r.rec_date::date BETWEEN $1::date AND $2::date AND TRIM(r.tenant_id::text) = $3",
    sumExpr: "ext",
    distinctPo: true,
    limit: 400,
  });
  const agg = aggregateSubquery(sql);
  assert.equal(DISTINCT_WINDOW.test(sql), false);
  assert.doesNotMatch(agg, /\bLIMIT\b/i);
  assert.match(sql, /\bLIMIT\b/);
  assert.match(sql, /COALESCE\(SUM\(ext\), 0\)/);
  assert.match(sql, new RegExp(cardAmt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " as ext"));
  assert.match(sql, /COUNT\(DISTINCT NULLIF\(TRIM\(po_num\), ''\)\)/);
  assert.match(sql, /BETWEEN \$1::date AND \$2::date/);
  const lib = read("app/lib/purchasingLib.ts");
  assert.match(lib, /const recAmt = receiptAmountSql\(schema\)/);
  assert.match(lib, /COALESCE\(SUM\(" \+ recAmt \+ "\), 0\)/);
  assert.match(lib, /sumExpr:\s*extAmt \? ["']ext["'] : null/);
  assert.match(lib, /buildReceiptsListSql\(/);
  const loader = read("app/lib/loadPurchasingDrilldown.ts");
  assert.match(loader, /totals\.totalValue/);
  assert.match(loader, /packReceiptDrilldown/);
  assert.match(loader, /kind === ["']open["'] \|\| kind === ["']late["']/);
  assert.match(loader, /totals\.poCount != null/);
});

test("open and overdue drills use the same unbounded CROSS JOIN header totals", function () {
  const lib = read("app/lib/purchasingLib.ts");
  const openFn = lib.slice(lib.indexOf("export async function loadOpenPos"), lib.indexOf("async function loadPoDetail"));
  const lateFn = lib.slice(lib.indexOf("export async function loadLateInbound"), lib.indexOf("export function buildOrderedPosListSql"));
  assert.match(openFn, /buildPurchasingScopedListSql/);
  assert.match(openFn, /sumExpr:\s*schema\.h\.openValue \? ["']open_value["'] : null/);
  assert.match(openFn, /poCount/);
  assert.match(lateFn, /buildPurchasingScopedListSql/);
  assert.match(lateFn, /sumExpr:\s*schema\.h\.openValue \? ["']open_value["'] : null/);
  assert.doesNotMatch(openFn, /COUNT\(\*\) OVER\(\)/);
  assert.doesNotMatch(lateFn, /COUNT\(\*\) OVER\(\)/);
});

test("late inbound detail tenant bind does not stick to the header param list", function () {
  const lib = read("app/lib/purchasingLib.ts");
  const lateFn = lib.slice(lib.indexOf("export async function loadLateInbound"), lib.indexOf("export function buildOrderedPosListSql"));
  assert.match(lateFn, /const lineParams = \[pairTags, pairPos\]/);
  assert.match(lateFn, /tenantAnd\("d", q, lineParams\)/);
  assert.match(lateFn, /runSql\(lineSql, lineParams\)/);
  assert.equal(lateFn.includes('tenantAnd("d", q, filt.params)'), false);
});

test("ordered drill-through does not touch PO line-detail loading", function () {
  const lib = read("app/lib/purchasingLib.ts");
  const orderedStart = lib.indexOf("export async function loadOrderedPos");
  const detailStart = lib.indexOf("async function loadPoDetail");
  const lateStart = lib.indexOf("export async function loadLateInbound");
  assert.ok(orderedStart >= 0, "loadOrderedPos is present");
  assert.ok(detailStart >= 0, "loadPoDetail stays in place");
  assert.ok(lateStart >= 0 && orderedStart > lateStart, "loadOrderedPos stays after late inbound, away from loadPoDetail");
  const added = lib.slice(orderedStart);
  assert.equal(added.indexOf("nte_po_d"), -1);
  assert.equal(added.indexOf("loadPoDetail"), -1);
});
