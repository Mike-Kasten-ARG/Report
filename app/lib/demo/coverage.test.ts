import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function walk(dir: string, out: string[]) {
  const entries = readdirSync(dir);
  for (let i = 0; i < entries.length; i++) {
    const full = join(dir, entries[i]);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if ((full.endsWith(".ts") || full.endsWith(".tsx")) && full.indexOf(".test.") < 0) out.push(full);
  }
  return out;
}

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const IDENTITY_ROUTES = [
  "app/api/sales/route.ts",
  "app/api/top-customers/route.ts",
  "app/api/customer-scorecard/route.ts",
  "app/api/salesperson-scorecard/route.ts",
  "app/api/sales-scorecard/route.ts",
  "app/api/invoice/variance/route.ts",
  "app/api/invoice/freight/route.ts",
  "app/api/invoice/seasonal-no-show/route.ts",
  "app/api/invoice/margin-leak/route.ts",
  "app/api/invoice/voided/route.ts",
  "app/api/ar/open/route.ts",
  "app/api/ar/paid/route.ts",
  "app/api/trends/route.ts",
  "app/api/drilldown/route.ts",
  "app/api/quotes/customers/route.ts",
  "app/api/quotes/route.ts",
  "app/api/open-orders/backorders/route.ts",
  "app/api/executive-overview/route.ts",
  "app/api/executive-overview/core/route.ts",
  "app/api/executive-overview/custom/route.ts",
  "app/api/predict/route.ts",
  "app/api/mikes-360/customer/route.ts",
  "app/api/mikes-360/customers/route.ts",
  "app/api/mikes-360/customers/[id]/variance/route.ts",
  "app/api/mikes-360/salesman/route.ts",
  "app/api/mikes-360/product-line/route.ts",
  "app/api/filters/route.ts",
  "app/api/settings/freshness/route.ts",
  "app/api/top-products/route.ts",
  "app/api/purchasing/overview/route.ts",
  "app/api/purchasing/overview/core/route.ts",
  "app/api/purchasing/vendors/route.ts",
  "app/api/purchasing/open-pos/route.ts",
  "app/api/purchasing/late-inbound/route.ts",
  "app/api/purchasing/receipts/route.ts",
  "app/api/returns/customers/route.ts",
  "app/api/returns/overview/route.ts",
  "app/api/returns/overview/core/route.ts",
  "app/api/returns/lines/route.ts",
  "app/api/returns/products/route.ts",
  "app/api/ops/overview/route.ts",
  "app/api/ops/overview/core/route.ts",
  "app/api/ops/writers/route.ts",
  "app/api/ops/backorders/route.ts",
  "app/api/ops/cycle-times/route.ts",
  "app/api/ops/warehouse/route.ts",
  "app/api/ops/warehouse/core/route.ts",
  "app/api/open-orders/route.ts",
  "app/api/inventory/overview/route.ts",
  "app/api/inventory/overview/core/route.ts",
  "app/api/inventory/value/route.ts",
  "app/api/inventory/lacking/route.ts",
  "app/api/inventory/gmroi/route.ts",
  "app/api/mikes-360/vendor/route.ts",
  "app/api/mikes-360/product/route.ts",
  "app/api/vendors/route.ts",
  "app/api/invoice/margin/route.ts",
  "app/api/invoice/variance/breakdown/route.ts",
  "app/api/vendor-scorecard/route.ts",
  "app/api/crm/accounts/route.ts",
  "app/api/crm/accounts/[id]/route.ts",
  "app/api/crm/accounts/[id]/meeting-prep/route.ts",
  "app/api/crm/contacts/route.ts",
  "app/api/crm/contacts/[id]/route.ts",
  "app/api/crm/opportunities/route.ts",
  "app/api/crm/opportunities/[id]/route.ts",
  "app/api/crm/quotes/route.ts",
  "app/api/crm/today/route.ts",
  "app/api/auth/tenants/route.ts",
  "app/api/collections/aging/route.ts",
  "app/api/collections/aging/[bucket]/route.ts",
  "app/api/collections/tasks/route.ts",
  "app/api/collections/promises/route.ts",
  "app/api/collections/over-promise/route.ts",
  "app/lib/collections/agingApi.ts",
  "app/crm/accounts/[id]/page.tsx",
  "app/crm/opportunities/page.tsx",
  "app/crm/orders/[id]/page.tsx",
  "app/lib/reports/resolve.ts",
  "app/lib/dashboards/resolve.ts",
];

test("identity list/detail paths apply demo overlay", function () {
  for (let i = 0; i < IDENTITY_ROUTES.length; i++) {
    const rel = IDENTITY_ROUTES[i];
    const src = read(rel);
    const wired = /demoJson|demoPayload|applyDemoOverlay/.test(src);
    assert.equal(wired, true, rel + " must call demoJson/demoPayload/applyDemoOverlay");
  }
});

const FILTER_OPTION_ROUTES = [
  "app/api/filters/route.ts",
  "app/api/ops/overview/route.ts",
  "app/api/ops/overview/core/route.ts",
  "app/api/ops/writers/route.ts",
  "app/api/ops/backorders/route.ts",
  "app/api/ops/cycle-times/route.ts",
  "app/api/ops/warehouse/route.ts",
  "app/api/returns/overview/route.ts",
  "app/api/returns/overview/core/route.ts",
  "app/api/returns/customers/route.ts",
  "app/api/returns/lines/route.ts",
  "app/api/returns/products/route.ts",
  "app/api/open-orders/route.ts",
  "app/api/quotes/route.ts",
  "app/api/quotes/customers/route.ts",
  "app/api/open-orders/backorders/route.ts",
  "app/api/purchasing/overview/route.ts",
  "app/api/purchasing/overview/core/route.ts",
  "app/api/purchasing/vendors/route.ts",
  "app/api/purchasing/open-pos/route.ts",
  "app/api/inventory/overview/route.ts",
  "app/api/top-products/route.ts",
  "app/api/ap/open/route.ts",
  "app/api/ap/paid/route.ts",
  "app/api/vendor-scorecard/route.ts",
];

test("option and filter APIs pass names through the demo overlay", function () {
  for (let i = 0; i < FILTER_OPTION_ROUTES.length; i++) {
    const rel = FILTER_OPTION_ROUTES[i];
    const src = read(rel);
    const wired = /demoJson|demoPayload|applyDemoOverlay/.test(src);
    assert.equal(wired, true, rel + " must overlay filter/option payloads");
  }
});

test("AR Open and Morning Brief success JSON go through demoJson, not raw NextResponse.json", function () {
  const arOpen = read("app/api/ar/open/route.ts");
  const brief = read("app/api/executive-overview/route.ts");
  const briefCore = read("app/api/executive-overview/core/route.ts");
  const predict = read("app/api/predict/route.ts");
  assert.match(arOpen, /return demoJson\(\{/);
  assert.match(arOpen, /overdue:\s*overdueTop/);
  assert.match(brief, /return demoJson\(payload\)/);
  assert.match(briefCore, /return demoJson\(payload\)/);
  assert.match(predict, /return demoJson\(toPublicPredictResult\(result\)\)/);
  assert.doesNotMatch(arOpen, /return NextResponse\.json\(\{[\s\S]*overdue/);
  assert.doesNotMatch(brief, /return NextResponse\.json\(payload\)/);
  assert.doesNotMatch(briefCore, /return NextResponse\.json\(payload\)/);
  assert.doesNotMatch(predict, /return NextResponse\.json\(result\)/);
  assert.match(arOpen, /resolveDemoArQuery/);
  assert.match(read("app/api/ar/paid/route.ts"), /resolveDemoArQuery/);
  assert.match(read("app/api/quotes/route.ts"), /resolveDemoOpenOrderQuery/);
  assert.match(read("app/lib/loadOpenOrderDrilldown.ts"), /resolveDemoOpenOrderQuery/);
  assert.match(read("app/api/open-orders/route.ts"), /resolveDemoOpenOrderQuery/);
  assert.match(read("app/api/returns/overview/route.ts"), /resolveDemoReturnsQuery/);
  const salesScorecard = read("app/api/sales-scorecard/route.ts");
  assert.match(salesScorecard, /return demoJson\(\{/);
  assert.match(salesScorecard, /rows:\s*periodRows/);
  assert.doesNotMatch(salesScorecard, /return NextResponse\.json\(\{[\s\S]*rows:\s*periodRows/);
});

test("BI Demo toggle is not on the wordmark row", function () {
  const sidebar = read("app/components/Sidebar.tsx");
  const collections = read("app/components/CollectionsShell.tsx");
  const controls = read("app/components/DemoModeControls.tsx");
  assert.match(sidebar, /DemoSidebarSlot/);
  assert.match(collections, /DemoSidebarSlot/);
  assert.match(controls, /demo-mode-rail/);
  assert.match(sidebar, /compactMark/);
  assert.doesNotMatch(sidebar, /ProductSwitcher[\s\S]{0,180}overflow-hidden/);
  assert.doesNotMatch(sidebar, /showLabels \? <DemoChromeCluster/);
});

test("drill and 360 loaders interpolate incoming Demo aliases, not decoded keys", function () {
  const files = [
    "app/lib/loadInvoiceDrilldown.ts",
    "app/lib/loadApDrilldown.ts",
    "app/lib/loadArDrilldown.ts",
    "app/lib/loadInventoryDrilldown.ts",
    "app/lib/loadOpenOrderDrilldown.ts",
    "app/lib/mikes360/vendor360.ts",
    "app/lib/mikes360/customer360.ts",
    "app/lib/mikes360/product360.ts",
    "app/lib/mikes360/productLine360.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.match(src, /displayFilterLabel/, files[i] + " must use incoming display labels");
  }
  assert.match(read("app/lib/loadInvoiceDrilldown.ts"), /incomingDimensionLabels/);
});

test("Demo overlay scrubs PO ref and similar reference fields", function () {
  const src = read("app/lib/demo/overlay.ts");
  assert.match(src, /export function overlayReferenceText/);
  assert.match(src, /poRef:\s*true/);
  assert.match(src, /custPo:\s*true/);
  assert.match(src, /REF-/);
  assert.match(src, /peekRememberedVendorCandidates/);
  assert.match(src, /peekRememberedCustomerCandidates/);
});

test("demo overlay walker is the only identity mapper and never ALTERs NTE", function () {
  const files = walk(join(root, "app/lib/demo"), []);
  let joined = "";
  for (let i = 0; i < files.length; i++) joined += readFileSync(files[i], "utf8");
  assert.doesNotMatch(joined, /ALTER\s+TABLE/i);
  assert.doesNotMatch(joined, /CREATE\s+TABLE/i);
});

test("server pages that load identity wrap with demoPayload", function () {
  const files = [];
  walk(join(root, "app"), files);
  const identityImport =
    /from ["'][^"']*\/(returnsLib|returnsOverviewCore|opsLib|opsOverviewCore|purchasingLib|inventoryLib|coachingLoad|inactivityExceptions)["']/;
  let checked = 0;
  for (let i = 0; i < files.length; i++) {
    const full = files[i];
    if (!full.endsWith("page.tsx")) continue;
    const src = readFileSync(full, "utf8");
    if (src.indexOf('"use client"') >= 0 || src.indexOf("'use client'") >= 0) continue;
    if (!identityImport.test(src)) continue;
    checked += 1;
    assert.equal(/demoPayload|applyDemoOverlay/.test(src), true, full + " server-loads identity without demoPayload");
  }
  assert.equal(checked >= 3, true);
});
