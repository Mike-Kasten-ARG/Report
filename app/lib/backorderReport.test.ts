import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BACKORDER_DOLLARS_SQL,
  BACKORDER_HEADER_JOIN_SQL,
  BACKORDER_LINE_PREDICATE_SQL,
  BACKORDER_PROD_SQL,
  NET_PRICE_SQL,
  QTY_BO_SQL,
  ZERO_PRICE_NOTE,
  backorderDollars,
  backorderDrillExportSuffix,
  formatWriterLabel,
  includeOpenOrderLineInBackorderDrill,
  isBackorderLineMode,
  isBackorderProdLine,
  isBackorderWithoutPo,
  isNotOnPoMode,
  isZeroPriceLine,
  parseNetPrice,
  parseQtyBo,
  presentWriterCatalog,
  reconcileBackorderFilterSelection,
  salesmanFilterValue,
  writerFilterValue,
} from "./backorderReport";
import { formatSeasonalSalesmanLabel } from "./seasonalSalesmanLabel";
import { withRowTenant } from "./combinedChartLabel";
import { buildDrilldownHref } from "./drilldown";

function read(rel: string) {
  return readFileSync(rel, "utf8");
}

const ROUTE = "app/api/open-orders/backorders/route.ts";
const PAGE = "app/open-order-dash/backorders/page.tsx";

test("SP predicate keeps NULL PROD and excludes exact SP only", function () {
  assert.equal(isBackorderProdLine(null), true);
  assert.equal(isBackorderProdLine(undefined), true);
  assert.equal(isBackorderProdLine(""), true);
  assert.equal(isBackorderProdLine("  "), true);
  assert.equal(isBackorderProdLine("SP"), false);
  assert.equal(isBackorderProdLine("  SP  "), false);
  assert.equal(isBackorderProdLine("sp"), true);
  assert.equal(isBackorderProdLine("T-SPRINGFIELD"), true);
  assert.equal(isBackorderProdLine("SP*00172191"), true);
  assert.equal(BACKORDER_PROD_SQL, 'TRIM(d."PROD") IS DISTINCT FROM \'SP\'');
  const src = read(ROUTE);
  assert.match(src, /TRIM\(d\."PROD"\) IS DISTINCT FROM 'SP'/);
  assert.equal((src.match(/TRIM\(d\."PROD"\) IS DISTINCT FROM 'SP'/g) || []).length >= 3, true);
});

test("tenant-matched header join and salesman EXISTS on h not d", function () {
  assert.match(
    BACKORDER_HEADER_JOIN_SQL,
    /INNER JOIN public\.nte_so_h h ON NULLIF\(TRIM\(h\.order_num\), ''\) = NULLIF\(TRIM\(d\."ORDER#"\), ''\) AND TRIM\(h\.tenant_id::text\) = TRIM\(d\.tenant_id::text\)/
  );
  const src = read(ROUTE);
  assert.match(src, /INNER JOIN public\.nte_so_h h ON NULLIF\(TRIM\(h\.order_num\), ''\) = NULLIF\(TRIM\(d\."ORDER#"\), ''\) AND TRIM\(h\.tenant_id::text\) = TRIM\(d\.tenant_id::text\)/);
  assert.match(src, /TRIM\(d\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/);
  assert.match(src, /nte_so_h h[\s\S]*unnest\(\$\{sm\.tags\}[\s\S]*LOWER\(TRIM\(h\.slsman\)\)/);
  assert.doesNotMatch(src, /LOWER\(TRIM\(d\.slsman\)\)/);
  assert.doesNotMatch(src, /LOWER\(TRIM\(d\.writer\)\)/);
  const factStart = src.indexOf("WITH lines AS");
  const catalogStart = src.indexOf("SELECT DISTINCT");
  const fact = src.slice(factStart, catalogStart < 0 ? src.length : catalogStart);
  assert.match(fact, /LOWER\(TRIM\(h\.slsman\)\)/);
  assert.match(fact, /LOWER\(COALESCE\(NULLIF\(TRIM\(h\.writer\), ''\), 'Unknown'\)\) = LOWER\(\$\{writer\}\)/);
  assert.doesNotMatch(fact, /writer[\s\S]*slsman\) = ANY/);
});

test("writer filter does not apply the salesman predicate to the writer", function () {
  const src = read(ROUTE);
  assert.match(
    src,
    /\$\{writer\}::text IS NULL[\s\S]*\$\{writerTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{writerTenant\}[\s\S]*LOWER\(COALESCE\(NULLIF\(TRIM\(h\.writer\), ''\), 'Unknown'\)\) = LOWER\(\$\{writer\}\)/
  );
  assert.doesNotMatch(src, /h\.writer[\s\S]{0,80}h\.slsman/);
  assert.doesNotMatch(src, /LOWER\(TRIM\(h\.writer\)\) = ANY\(string_to_array/);
  assert.match(src, /EXISTS \([\s\S]*unnest\(\$\{sm\.tags\}[\s\S]*LOWER\(TRIM\(h\.slsman\)\)/);
});

test("QTY.BO parsing accepts commas and blanks", function () {
  assert.equal(parseQtyBo("1,234"), 1234);
  assert.equal(parseQtyBo("  12  "), 12);
  assert.equal(parseQtyBo("1, 200"), 1200);
  assert.equal(parseQtyBo(""), 0);
  assert.equal(parseQtyBo("   "), 0);
  assert.equal(parseQtyBo(null), 0);
  assert.equal(parseQtyBo("0"), 0);
  assert.equal(QTY_BO_SQL, "COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d.\"QTY.BO\"), ',', ''), ' ', ''), '')::numeric, 0)");
  const src = read(ROUTE);
  assert.match(src, /REPLACE\(REPLACE\(TRIM\(d\."QTY\.BO"\), ',', ''\), ' ', ''\)/);
  assert.doesNotMatch(src, /REGEXP_REPLACE/);
});

test("CS/EA pack-factor fixture uses NET.PRICE, not PRICE", function () {
  const qtyBo = 1;
  const net = 46.31;
  const price = 9.262;
  assert.equal(backorderDollars(qtyBo, net, price), 46.31);
  assert.notEqual(backorderDollars(qtyBo, net, price), qtyBo * price);
  assert.equal(parseNetPrice("46.31"), 46.31);
  assert.doesNotMatch(NET_PRICE_SQL, /d\."PRICE"/);
  assert.match(NET_PRICE_SQL, /NET\.PRICE/);
  assert.match(BACKORDER_DOLLARS_SQL, /NET\.PRICE/);
  assert.doesNotMatch(BACKORDER_DOLLARS_SQL, /d\."PRICE"/);
  const src = read(ROUTE);
  assert.match(src, /REPLACE\(REPLACE\(TRIM\(d\."NET\.PRICE"\), ',', ''\), ' ', ''\)/);
  assert.doesNotMatch(src, /d\."PRICE"/);
  assert.match(src, /qty_bo \* net_price as bo_dollars/);
  assert.match(BACKORDER_LINE_PREDICATE_SQL, /QTY\.BO/);
});

test("zero-price line counts in lines but adds $0", function () {
  assert.equal(isZeroPriceLine("0"), true);
  assert.equal(isZeroPriceLine("0.00"), true);
  assert.equal(isZeroPriceLine(""), true);
  assert.equal(isZeroPriceLine("46.31"), false);
  assert.equal(backorderDollars(3, 0, 9.262), 0);
  assert.equal(backorderDollars("2", "0"), 0);
  const src = read(ROUTE);
  assert.match(src, /CASE WHEN net_price = 0 THEN 1 ELSE 0 END as zero_price/);
  assert.match(src, /zero_price_lines/);
  assert.match(src, /zeroPriceLines/);
  const page = read(PAGE);
  assert.match(page, /zero-price lines:/);
  assert.match(page, /ZERO_PRICE_NOTE/);
  assert.match(ZERO_PRICE_NOTE, /NET\.PRICE/);
  assert.match(ZERO_PRICE_NOTE, /PRICE/);
});

test("combined labels use Code - Name and CPG· writer prefix", function () {
  assert.equal(formatWriterLabel({ initials: "EM", name: "ELLEN MAYES" }), "EM - Ellen Mayes");
  assert.equal(formatWriterLabel({ initials: "DG", name: "GRAY, DANNY" }), "DG - Danny Gray");
  assert.equal(formatWriterLabel({ initials: "DG", name: "GRAY, DANIEL" }), "DG - Daniel Gray");
  assert.equal(formatWriterLabel({ initials: "EM", name: "" }), "EM");
  assert.equal(
    formatSeasonalSalesmanLabel({ code: "44", name: "MAYES, ELLEN", tenantTag: "cpg" }),
    "CPG 44 - Ellen Mayes"
  );
  assert.equal(formatSeasonalSalesmanLabel({ code: "44", name: "MAYES, ELLEN" }), "44 - Ellen Mayes");
  assert.equal(writerFilterValue({ writer: "DG", tenant: "bf" }), "bf:DG");
  assert.equal(writerFilterValue({ writer: "DG", tenant: "cpg" }), "cpg:DG");
  assert.equal(writerFilterValue({ writer: "DG" }), "DG");
  assert.notEqual(writerFilterValue({ writer: "DG", tenant: "bf" }), writerFilterValue({ writer: "DG", tenant: "cpg" }));
  assert.equal(salesmanFilterValue({ code: "18", tenant: "bf" }), "bf:18");
  const page = read(PAGE);
  assert.match(page, /formatSeasonalSalesmanLabel/);
  assert.match(page, /formatWriterLabel/);
  assert.match(page, /combinedChartLabel\(row, body\)/);
  const href = buildDrilldownHref(
    withRowTenant({ dash: "orders", metric: "lines", status: "Back Order", bo: "1", writer: "bf:DG" }, { tenant: "bf" })
  );
  assert.match(href, /tenant=bf/);
  assert.match(href, /writer=bf%3ADG/);
  assert.match(href, /metric=lines/);
  assert.match(href, /status=Back\+Order/);
  assert.match(href, /bo=1/);
  const writers = presentWriterCatalog(
    [
      { tenant_tag: "cpg", label: "DG", name: "DANIEL GRAY" },
      { tenant_tag: "bf", label: "DG", name: "DANNY GRAY" },
    ],
    true
  );
  assert.deepEqual(
    writers.map(function (row) {
      return { value: row.value, label: row.label };
    }),
    [
      { value: "bf:DG", label: "BF · DG - Danny Gray" },
      { value: "cpg:DG", label: "CPG · DG - Daniel Gray" },
    ]
  );
  assert.deepEqual(presentWriterCatalog([{ label: "DG", name: "DANIEL GRAY" }], false), [
    { value: "DG", label: "DG - Daniel Gray" },
  ]);
});

test("backorder drill fixture keeps only the BO line and uses NET.PRICE", function () {
  const fixture = [
    { prod: "WIDGET", qtyBo: "3", netPrice: 46.31, price: 9.262 },
    { prod: "OPEN-ONLY", qtyBo: "0", netPrice: 10, price: 10 },
    { prod: "SP", qtyBo: "5", netPrice: 20, price: 4 },
  ];
  const kept = fixture.filter(function (line) {
    return includeOpenOrderLineInBackorderDrill(line);
  });
  assert.equal(kept.length, 1);
  assert.equal(kept[0].prod, "WIDGET");
  assert.equal(backorderDollars(kept[0].qtyBo, kept[0].netPrice, kept[0].price), 3 * 46.31);
  assert.notEqual(backorderDollars(kept[0].qtyBo, kept[0].netPrice, kept[0].price), 3 * 9.262);
  assert.equal(includeOpenOrderLineInBackorderDrill({ prod: null, qtyBo: 2 }), true);
  assert.equal(isBackorderLineMode("1"), true);
  assert.equal(isBackorderLineMode(""), false);
  assert.equal(isBackorderLineMode(null), false);
  const suffix = backorderDrillExportSuffix("?tenant=all&writer=bf%3ADG");
  assert.match(suffix, /bo=1/);
  assert.match(suffix, /metric=lines/);
  assert.match(suffix, /status=Back\+Order/);
  assert.match(suffix, /writer=bf%3ADG/);
  const page = read(PAGE);
  assert.match(page, /bo: "1"/);
  assert.match(page, /backorderDrillExportSuffix/);
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  assert.match(drill, /isBackorderLineMode\(searchParams\.get\("bo"\)\)/);
  assert.match(drill, /\$\{backorderLines\}::text = ''/);
  assert.match(drill, /TRIM\(d\."PROD"\) IS DISTINCT FROM 'SP'/);
  assert.match(drill, /REPLACE\(REPLACE\(TRIM\(d\."QTY\.BO"\), ',', ''\), ' ', ''\)/);
  assert.match(drill, /amountLabel: boMode \? "BO \$" : "Open Merchandise \$"/);
  assert.match(drill, /bo: backorderLines/);
  assert.match(drill, /NULLIF\(REGEXP_REPLACE\(TRIM\(d\."PRICE"\)/);
  assert.match(drill, /WHEN \$\{backorderLines\}::text = '1' THEN/);
  const route = read(ROUTE);
  assert.match(route, /salesman_order_age AS/);
  assert.match(route, /writer_order_age AS/);
  assert.match(route, /MAX\(COALESCE\(NULLIF\(TRIM\(h\.slmn_name_full\)/);
  assert.match(route, /ROW_NUMBER\(\) OVER \(/);
  assert.match(route, /PARTITION BY TRIM\(h\.tenant_id::text\)/);
  assert.doesNotMatch(route, /LIMIT 200/);
  assert.match(route, /presentWriterCatalog/);
});

test("backorder route uses TenantScope, demo overlay, and does not leak catch messages", function () {
  const src = read(ROUTE);
  assert.match(src, /requireApiTenantScope/);
  assert.doesNotMatch(src, /requireApiTenant\b/);
  assert.match(src, /salesmanByTenantUnnest/);
  assert.match(src, /demoJson/);
  assert.match(src, /withProductExclusions/);
  assert.match(src, /resolveDemoOpenOrderQuery/);
  assert.match(src, /tenantScopeFailedResponse/);
  assert.doesNotMatch(src, /error:\s*e\.message/);
  assert.doesNotMatch(src, /\$\{writerTenant\}::text IS NULL OR/);
  assert.match(src, /slmn_name_full/);
  assert.match(src, /h\.oper_name/);
  assert.match(src, /presentWriterCatalog/);
  const lint = read("app/lib/tenant-scope.lint.test.ts");
  assert.match(lint, /app\/api\/open-orders\/backorders\/route\.ts/);
  const tabs = read("app/lib/nav/tabs.ts");
  assert.match(tabs, /name: "Backorder Report", path: "\/open-order-dash\/backorders"/);
  const help = read("app/lib/help/bi/openOrderDash.ts");
  assert.match(help, /\/api\/ops\/backorders/);
  assert.match(help, /invoiced-rate grain/);
  assert.match(help, /Operations stays as is|stays as it is/);
});

test("Not On PO is a blank PO# on the same backorder lines", function () {
  assert.equal(isBackorderWithoutPo(null), true);
  assert.equal(isBackorderWithoutPo(""), true);
  assert.equal(isBackorderWithoutPo("   "), true);
  assert.equal(isBackorderWithoutPo("382319A"), false);
  assert.equal(isNotOnPoMode("1"), true);
  assert.equal(isNotOnPoMode("true"), true);
  assert.equal(isNotOnPoMode(""), false);
  assert.equal(isNotOnPoMode(null), false);
  const route = read(ROUTE);
  assert.match(route, /NULLIF\(TRIM\(d\."PO#"\), ''\) IS NULL THEN 1 ELSE 0 END as not_on_po/);
  assert.match(route, /not_on_po_lines/);
  assert.match(route, /notOnPoLines/);
  assert.match(route, /CASE WHEN not_on_po = 1 THEN bo_dollars ELSE 0 END/);
  const page = read(PAGE);
  assert.match(page, /title="Not On PO"/);
  assert.match(page, /kpis\.notOnPoLines/);
  assert.match(page, /nopo: "1"/);
  const href = buildDrilldownHref({ dash: "orders", metric: "lines", status: "Back Order", bo: "1", nopo: "1" });
  assert.match(href, /bo=1/);
  assert.match(href, /nopo=1/);
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  assert.match(drill, /isNotOnPoMode\(searchParams\.get\("nopo"\)\)/);
  assert.match(drill, /NULLIF\(TRIM\(d\."PO#"\), ''\) IS NULL/);
  assert.match(drill, /Backorder lines not on PO/);
});

test("stale writer or salesman selection clears when it is not in the new catalog", function () {
  const writers = [
    { value: "EM", label: "EM - Ellen Mayes" },
    { value: "DG", label: "DG - Daniel Gray" },
  ];
  const combinedWriters = [
    { value: "cpg:EM", label: "CPG · EM - Ellen Mayes" },
    { value: "bf:DG", label: "BF · DG - Danny Gray" },
  ];
  assert.equal(
    reconcileBackorderFilterSelection({ selected: "cpg:EM", catalog: combinedWriters }),
    "cpg:EM"
  );
  assert.equal(reconcileBackorderFilterSelection({ selected: "cpg:EM", catalog: writers }), "");
  assert.equal(reconcileBackorderFilterSelection({ selected: "EM", catalog: writers }), "EM");
  assert.equal(reconcileBackorderFilterSelection({ selected: "cpg:44", catalog: [{ value: "44" }] }), "");
  assert.equal(reconcileBackorderFilterSelection({ selected: "44", catalog: [{ value: "44" }] }), "44");
  assert.equal(reconcileBackorderFilterSelection({ selected: "", catalog: writers }), "");
  assert.equal(reconcileBackorderFilterSelection({ selected: "all", catalog: writers }), "");
  assert.equal(reconcileBackorderFilterSelection({ selected: "EM", catalog: [] }), "");
  assert.equal(reconcileBackorderFilterSelection({ selected: "DG", catalog: ["DG", "EM"] }), "DG");
  const page = read(PAGE);
  assert.match(page, /reconcileBackorderFilterSelection/);
  assert.match(page, /params\.delete\("writer"\)/);
  assert.match(page, /params\.delete\("salesman"\)/);
  assert.match(page, /allLabel="All writers"/);
  assert.match(page, /value=\{currentWriter\}/);
  assert.match(page, /value=\{currentSalesman\}/);
  assert.match(page, /whitespace-nowrap/);
  assert.match(page, /\\u00a0days/);
  assert.equal(page.indexOf("scrollLayout"), -1);
  assert.equal(page.indexOf("stickyKeys"), -1);
  const table = read("app/components/DataTable.tsx");
  assert.match(table, /col\.className \? " " \+ col\.className/);
});
