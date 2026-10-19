import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { withRowTenant } from "./combinedChartLabel";
import { buildDrilldownHref } from "./drilldown";

function read(rel: string) {
  return readFileSync(rel, "utf8");
}

const OPEN = "app/api/open-orders/route.ts";
const QUOTES = "app/api/quotes/route.ts";
const CUSTOMERS = "app/api/quotes/customers/route.ts";

test("open-order list APIs use requireApiTenantScope and ANY(tenantTags)", function () {
  const files = [OPEN, QUOTES, CUSTOMERS];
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
  assert.match(src, /LIMIT 25000/);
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
  const files = [OPEN, QUOTES, CUSTOMERS];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.match(src, /writerTenant/, files[i]);
    assert.match(src, /customerTenant/, files[i]);
    assert.match(src, /warehouseTenant/, files[i]);
    assert.match(src, /branchTenant/, files[i]);
    assert.match(src, /\$\{writerTenant\}::text = '' OR TRIM\(h\.tenant_id::text\) = \$\{writerTenant\}/, files[i]);
    assert.match(src, /tenantScopeFailedResponse/, files[i]);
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
  assert.match(orders, /combinedChartLabel\(row, row\.branch \|\| row\.label\)/);
  assert.match(orders, /withRowTenant\(\{ dash: "orders", metric: "openOrders", branch: row\.branch \|\| row\.label \}, row\)/);
  assert.match(quotes, /withRowTenant\(\{ dash: "quotes", metric: "quoteCount", branch: row\.branch \|\| row\.label \}, row\)/);
  assert.match(breakdown, /withRowTenant\(\{ dash: "quotes", metric: "quoted", customer \}, row\)/);
  const href = buildDrilldownHref(
    withRowTenant({ dash: "orders", metric: "openOrders", branch: "DAL" }, { tenant: "cpg" })
  );
  assert.match(href, /tenant=cpg/);
  const single = buildDrilldownHref(
    withRowTenant({ dash: "orders", metric: "openOrders", branch: "DAL" }, { label: "DAL" })
  );
  assert.doesNotMatch(single, /tenant=/);
});
