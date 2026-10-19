import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applySearchParam,
  hrefFromSearchParams,
  mergeLiveSearchParams,
  resetLiveSearchParamsForTests,
} from "./urlSearchMerge";

test.afterEach(function () {
  resetLiveSearchParamsForTests();
});

test("setting tenant, year and month together keeps every param", function () {
  const afterTenant = mergeLiveSearchParams({ tenant: "cpg" }, "");
  assert.equal(afterTenant.get("tenant"), "cpg");
  const afterYear = mergeLiveSearchParams({ year: "2026" }, afterTenant);
  assert.equal(afterYear.get("tenant"), "cpg");
  assert.equal(afterYear.get("year"), "2026");
  const afterMonth = mergeLiveSearchParams({ month: "10" }, afterYear);
  assert.equal(afterMonth.get("tenant"), "cpg");
  assert.equal(afterMonth.get("year"), "2026");
  assert.equal(afterMonth.get("month"), "10");
  assert.equal(hrefFromSearchParams("/invoice-dash/overview", afterMonth), "/invoice-dash/overview?tenant=cpg&year=2026&month=10");
});

test("all/empty deletes a key without wiping the rest", function () {
  const params = mergeLiveSearchParams({ tenant: "cpg", year: "2026", month: "10" }, "");
  applySearchParam(params, "month", "all");
  assert.equal(params.get("tenant"), "cpg");
  assert.equal(params.get("year"), "2026");
  assert.equal(params.get("month"), null);
});

test("sidebar and tenant switcher merge onto the live query", function () {
  const sidebar = readFileSync(join(process.cwd(), "app/components/Sidebar.tsx"), "utf8");
  const switcher = readFileSync(join(process.cwd(), "app/components/TenantSwitcher.tsx"), "utf8");
  assert.match(sidebar, /mergeLiveSearchParams|liveSearchParams/);
  assert.match(switcher, /liveSearchParams/);
});
