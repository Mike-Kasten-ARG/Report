import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { opsInvoiceScanStart } from "./opsQuery";

function readRepo(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("opsInvoiceScanStart stays on the URL year when year is set", function () {
  const start = opsInvoiceScanStart({
    yearInUrl: true,
    startDate: "2024-01-01",
  });
  assert.equal(start, "2024-01-01");
});

test("opsInvoiceScanStart does not walk 3 YOY years when year is All", function () {
  const start = opsInvoiceScanStart(
    { yearInUrl: false, startDate: "2024-01-01" },
    new Date("2026-09-17T12:00:00Z")
  );
  assert.equal(start, "2026-01-01");
});

test("ops loaders except Fill & Rates overview use lite catalogs and no SELECT *", function () {
  const src = readRepo("app/lib/opsLib.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("h.*"), -1);
  assert.equal(src.indexOf("COUNT(DISTINCT"), -1);
  assert.equal(src.indexOf("loadOpsCatalogsLite") >= 0, true);
  assert.equal(src.indexOf("opsInvoiceScanStart") >= 0, true);
  const overviewIdx = src.indexOf("export async function loadOverview");
  const backordersIdx = src.indexOf("export async function loadBackorders");
  const overviewChunk = src.slice(overviewIdx, backordersIdx);
  assert.equal(overviewChunk.indexOf("loadOverviewCore") >= 0, true);
  assert.equal(overviewChunk.indexOf("loadOverviewSlices") >= 0, true);
  assert.equal(overviewChunk.indexOf("loadOpsCatalogsLite"), -1);
  assert.equal(src.indexOf("export async function loadBackorders") >= 0, true);
  const afterOverview = src.slice(backordersIdx);
  assert.equal(afterOverview.indexOf("loadOpsCatalogsLite") >= 0, true);
  assert.equal(afterOverview.indexOf("monthHeaderRows") >= 0, true);
});

test("purchasing money parse is nested REPLACE not REGEXP", function () {
  const src = readRepo("app/lib/purchasingSchema.ts");
  assert.equal(src.indexOf("REGEXP_REPLACE("), -1);
  assert.equal(src.indexOf("REPLACE(REPLACE(TRIM((") >= 0, true);
});

test("ops warehouse has an isolated /core lambda and does not CREATE INDEX on GET", function () {
  const src = readRepo("app/api/ops/warehouse/core/route.ts");
  assert.equal(src.indexOf("loadWarehouseCore") >= 0, true);
  assert.equal(src.indexOf("from \"../../../../lib/opsLib\""), -1);
  assert.equal(src.indexOf("CREATE INDEX"), -1);
  const page = readRepo("app/operations-dash/warehouse/page.tsx");
  assert.equal(page.indexOf("useWarehouseLoad") >= 0, true);
  assert.equal(page.indexOf('fetch("/api/ops/warehouse"'), -1);
});

test("purchasing overview has an isolated /core lambda", function () {
  const src = readRepo("app/api/purchasing/overview/core/route.ts");
  assert.equal(src.indexOf("coreOnly: true") >= 0, true);
  assert.equal(src.indexOf("loadPurchasingOverview") >= 0, true);
  const lib = readRepo("app/lib/purchasingLib.ts");
  assert.equal(lib.indexOf("coreOnly") >= 0, true);
  assert.equal(lib.indexOf('partial: "core"') >= 0, true);
});
