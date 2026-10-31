import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { withRowTenant } from "./combinedChartLabel";
import { buildDrilldownHref } from "./drilldown";

function read(rel: string) {
  return readFileSync(rel, "utf8");
}

const OPEN = "app/api/open-orders/route.ts";
const BACKORDERS = "app/api/open-orders/backorders/route.ts";
const QUOTES = "app/api/quotes/route.ts";
const CUSTOMERS = "app/api/quotes/customers/route.ts";

test("open-order list APIs use requireApiTenantScope and ANY(tenantTags)", function () {
  const files = [OPEN, BACKORDERS, QUOTES, CUSTOMERS];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.match(src, /requireApiTenantScope/, files[i]);
    assert.doesNotMatch(src, /requireApiTenant\b/, files[i]);
    assert.match(src, /TRIM\(h\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/, files[i]);
    assert.doesNotMatch(src, /\$\{companyTag\}::text IS NULL OR/, files[i]);
    assert.match(src, /salesmanByTenantUnnest/, files[i]);
    assert.match(src, /demoJson/, files[i]);
    assert.match(src, /resolveDemoOpenOrderQuery/, files[i]);
    assert.doesNotMatch(src, /REGEXP_REPLACE/, files[i]);
    assert.match(src, /REPLACE\(REPLACE\(TRIM\(/, files[i]);
  }
});

test("every NTE-to-NTE join on open-order list APIs matches tenant", function () {
  const open = read(OPEN);
  assert.match(open, /GROUP BY 1, 2/);
  assert.match(open, /TRIM\(d\.tenant_id::text\) as tenant_tag/);
  assert.match(open, /bo\.order_num = NULLIF\(TRIM\(h\.order_num\), ''\) AND bo\.tenant_tag = TRIM\(h\.tenant_id::text\)/);
  assert.match(open, /GROUP BY tenant_tag, branch/);
  const quotes = read(QUOTES);
  assert.match(quotes, /c\.quote_num = NULLIF\(TRIM\(h\.order_num\), ''\) AND c\.tenant_tag = TRIM\(h\.tenant_id::text\)/);
  assert.match(quotes, /SELECT DISTINCT TRIM\(tenant_id::text\) as tenant_tag, NULLIF\(TRIM\(quote_num\), ''\) as quote_num/);
  const customers = read(CUSTOMERS);
  assert.match(customers, /c\.quote_num = NULLIF\(TRIM\(h\.order_num\), ''\) AND c\.tenant_tag = TRIM\(h\.tenant_id::text\)/);
  assert.match(
    customers,
    /TRIM\(h\.tenant_id::text\) as tenant_tag[\s\S]*COALESCE\(NULLIF\(TRIM\(h\.cust_num\), ''\), 'Unknown'\) as cust[\s\S]*GROUP BY 1, 2/
  );
  assert.match(customers, /ROW_NUMBER\(\) OVER \(PARTITION BY x\.tenant_tag ORDER BY x\.sales DESC\)/);
});

test("salesman EXISTS is on header alias h, never detail d", function () {
  const open = read(OPEN);
  const boEnd = open.indexOf("parsed AS");
  const bo = open.slice(open.indexOf("WITH bo AS"), boEnd < 0 ? open.length : boEnd);
  assert.doesNotMatch(bo, /unnest\(/);
  assert.match(open, /FROM public\.nte_so_h h[\s\S]*unnest\(\$\{sm\.tags\}[\s\S]*LOWER\(TRIM\(h\.slsman\)\)/);
  assert.doesNotMatch(open, /LOWER\(TRIM\(d\.slsman\)\)/);
  const quotes = read(QUOTES);
  assert.match(quotes, /FROM public\.nte_quotes_h h[\s\S]*unnest\(\$\{sm\.tags\}[\s\S]*LOWER\(TRIM\(h\.slsman\)\)/);
  assert.doesNotMatch(quotes, /nte_quotes_d/);
  const customers = read(CUSTOMERS);
  assert.match(customers, /FROM public\.nte_quotes_h h[\s\S]*unnest\(\$\{sm\.tags\}[\s\S]*LOWER\(TRIM\(h\.slsman\)\)/);
  assert.doesNotMatch(customers, /LOWER\(TRIM\(d\.slsman\)\)/);
});

test("quotes combined mode fans out per tenant then merges in TS", function () {
  const src = read(QUOTES);
  assert.match(src, /sliceScopeToSingleTenant/);
  assert.match(src, /Promise\.all/);
  assert.match(src, /mergeQuoteDashSlices/);
  assert.match(src, /presentQuoteDash/);
  assert.match(src, /parseQuoteQuery/);
  assert.doesNotMatch(src, /LIMIT 25000/);
  assert.match(read(CUSTOMERS), /parseQuoteQuery/);
});

test("open-orders dotted-date WHEN is MM.DD.YYYY (not an extra group)", function () {
  const src = read(OPEN);
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const when = /WHEN TRIM\(h\."date"\) ~ '\^\[0-9\]\{1,2\}\\\\\.\[0-9\]\{1,2\}\\\\\.\[0-9\]\{4\}' THEN to_date\(substring\(TRIM\(h\."date"\) from '\^\[0-9\]\{1,2\}\\\\\.\[0-9\]\{1,2\}\\\\\.\[0-9\]\{4\}'\), 'MM\.DD\.YYYY'\)/;
  assert.match(src, when);
  assert.match(drill, when);
  assert.doesNotMatch(src, /WHEN TRIM\(h\."date"\) ~ '\^\[0-9\]\{1,2\}\\\\\.\[0-9\]\{1,2\}\\\\\.\[0-9\]\{1,2\}\\\\\.\[0-9\]\{4\}'/);
});

test("open-order list APIs tenant-qualify combined filters and do not leak catch messages", function () {
  const files = [OPEN, BACKORDERS, QUOTES, CUSTOMERS];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.match(src, /writerTenant/, files[i]);
    assert.match(src, /customerTenant/, files[i]);
    assert.match(src, /warehouseTenant/, files[i]);
    assert.match(src, /branchTenant/, files[i]);
    assert.match(src, /\$\{writerTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{writerTenant\}/, files[i]);
    assert.match(src, /tenantScopeFailedResponse/, files[i]);
    assert.match(src, /withProductExclusions/, files[i]);
    assert.doesNotMatch(src, /error:\s*e\.message/, files[i]);
    assert.doesNotMatch(src, /\$\{writerTenant\}::text IS NULL OR/, files[i]);
  }
  const open = read(OPEN);
  assert.match(open, /presentFilterCatalog/);
  assert.match(open, /TRIM\(h\.tenant_id::text\) as tenant_tag/);
  const quotes = read(QUOTES);
  assert.match(quotes, /mergeQuoteDashSlices/);
});

test("open-order combined labels and drills keep raw identity and stamp tenant", function () {
  const orders = read("app/open-order-dash/orders/page.tsx");
  const quotes = read("app/open-order-dash/quotes/page.tsx");
  const breakdown = read("app/open-order-dash/customer-breakdown/page.tsx");
  const backorders = read("app/open-order-dash/backorders/page.tsx");
  assert.match(orders, /combinedChartLabel\(row, row\.branch \|\| row\.label\)/);
  assert.match(orders, /withRowTenant\(\{ dash: "orders", metric: "openOrders", branch: row\.branch \|\| row\.label \}, row\)/);
  assert.match(quotes, /withRowTenant\(\{ dash: "quotes", metric: "quoteCount", branch: row\.branch \|\| row\.label \}, row\)/);
  assert.match(breakdown, /withRowTenant\(\{ dash: "quotes", metric: "quoted", customer \}, row\)/);
  assert.match(backorders, /withRowTenant\(/);
  assert.match(backorders, /dash: "orders"/);
  assert.match(backorders, /metric: "lines"/);
  assert.match(backorders, /bo: "1"/);
  assert.equal((orders.match(/<ProductExclusionNote\b/g) || []).length, 1);
  assert.equal((quotes.match(/<ProductExclusionNote\b/g) || []).length, 1);
  assert.equal((breakdown.match(/<ProductExclusionNote\b/g) || []).length, 1);
  assert.equal((backorders.match(/<ProductExclusionNote\b/g) || []).length, 1);
  assert.match(orders, /data\?\.excludedTenants/);
  assert.match(quotes, /data\?\.excludedTenants/);
  assert.match(breakdown, /data\?\.excludedTenants/);
  assert.match(backorders, /data\?\.excludedTenants/);
  const href = buildDrilldownHref(
    withRowTenant({ dash: "orders", metric: "openOrders", branch: "DAL" }, { tenant: "cpg" })
  );
  assert.match(href, /tenant=cpg/);
  const single = buildDrilldownHref(
    withRowTenant({ dash: "orders", metric: "openOrders", branch: "DAL" }, { label: "DAL" })
  );
  assert.doesNotMatch(single, /tenant=/);
});

test("open-order drill SQL tenant-qualifies writer/customer/branch/warehouse/shpvia like list routes", function () {
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const writerSql =
    /\$\{writerTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{writerTenant\}/g;
  const customerSql =
    /\$\{customerTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{customerTenant\}/g;
  const warehouseSql =
    /\$\{warehouseTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{warehouseTenant\}/g;
  const branchSql =
    /\$\{branchTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{branchTenant\}/g;
  const shpviaSql =
    /\$\{shpviaTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{shpviaTenant\}/g;
  assert.equal((drill.match(writerSql) || []).length, 5);
  assert.equal((drill.match(customerSql) || []).length, 5);
  assert.equal((drill.match(warehouseSql) || []).length, 5);
  assert.equal((drill.match(branchSql) || []).length, 5);
  assert.equal((drill.match(shpviaSql) || []).length, 5);
  assert.match(drill, /taggedFilterCaption\("Writer", writer, writerTenant\)/);
  assert.doesNotMatch(drill, /filters\.push\(`Writer: \$\{writer\}`\)/);
  assert.doesNotMatch(drill, /\$\{writerTenant\}::text IS NULL OR/);
  assert.match(drill, /const writerTenant = q\.writerTenant/);
});

test("View raw data and chart-drill hrefs keep tag:code and stamp implied tenant", function () {
  const menu = read("app/components/ContextMenu.tsx");
  assert.match(menu, /writer:\s*searchParams\.get\(["']writer["']\)/);
  assert.match(menu, /customer:\s*searchParams\.get\(["']customer["']\)/);
  assert.match(read("app/lib/drilldown.ts"), /stampImpliedFilterTenant/);
  assert.match(read("app/api/drilldown/route.ts"), /loadDrilldown/);
  assert.match(read("app/api/drilldown/export/route.ts"), /loadDrilldown/);
  const combined = buildDrilldownHref({
    dash: "orders",
    metric: "openOrders",
    writer: "bf:DG",
    tenant: "all",
    from: "/open-order-dash/orders?tenant=all&writer=bf%3ADG",
  });
  assert.match(combined, /\/open-order-dash\/drilldown/);
  assert.match(combined, /writer=bf%3ADG/);
  assert.match(combined, /tenant=bf/);
  assert.doesNotMatch(combined, /tenant=all/);
  const quotes = buildDrilldownHref({
    dash: "quotes",
    metric: "quoted",
    writer: "bf:DG",
  });
  assert.match(quotes, /writer=bf%3ADG/);
  assert.match(quotes, /tenant=bf/);
  const customer = buildDrilldownHref({
    dash: "quotes",
    metric: "quoted",
    customer: "bf:0001677",
  });
  assert.match(customer, /customer=bf%3A0001677/);
  assert.match(customer, /tenant=bf/);
  const single = buildDrilldownHref({
    dash: "orders",
    metric: "openOrders",
    writer: "DG",
  });
  assert.match(single, /writer=DG/);
  assert.doesNotMatch(single, /tenant=/);
  const rowWins = buildDrilldownHref(
    withRowTenant({ dash: "orders", metric: "openOrders", writer: "bf:DG" }, { tenant: "cpg" })
  );
  assert.match(rowWins, /tenant=cpg/);
  assert.match(rowWins, /writer=bf%3ADG/);
});
