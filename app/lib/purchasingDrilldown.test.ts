import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildDrilldownHref } from "./drilldown";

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
});

test("sales drill-through header still uses merchandise amount and GP", function () {
  const page = read("app/components/RawDataPage.tsx");
  assert.match(page, /Merchandise Amount/);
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
  assert.match(route, /salesmanScope:\s*scoped\.salesmanScope/);
  assert.match(route, /return demoJson\(data\)/);
  const loader = read("app/lib/loadPurchasingDrilldown.ts");
  assert.match(loader, /parsePurchasingQuery\(request,\s*options && options\.salesmanScope\)/);
  assert.match(loader, /resolveDemoPurchasingQuery/);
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
