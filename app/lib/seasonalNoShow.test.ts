import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isPattern, isPredicted, predictedSales, seasonWindow } from "./seasonalNoShow";

const NOW = new Date("2026-10-18T16:00:00Z");

test("the screen season is the month, patterned on the two earlier years", function () {
  const window = seasonWindow(null, null, NOW);
  assert.equal(window.seasonName, "October");
  assert.equal(window.thisSeason, "October 2026");
  assert.equal(window.status, "open");
  assert.equal(window.throughDay, 18);
  assert.deepEqual(
    window.patternSeasons.map(function (row) {
      return row.label;
    }),
    ["October 2025", "October 2024"]
  );
  assert.equal(window.patternSeasons[0].end, "2025-10-18");
  assert.equal(window.patternSeasons[1].end, "2024-10-18");
  assert.match(window.definition, /Season on this screen: October/);
  assert.match(window.definition, /October 2025 and October 2024/);
  assert.match(window.definition, /These are the misses/);
  assert.doesNotMatch(window.definition, /Predicted/);
});

test("a finished month uses the full month in every pattern year", function () {
  const window = seasonWindow(2026, 9, NOW);
  assert.equal(window.status, "closed");
  assert.equal(window.seasonName, "September");
  assert.equal(window.thisSeason, "September 2026");
  assert.equal(window.patternSeasons[0].end, "2025-09-30");
  assert.equal(window.patternSeasons[1].end, "2024-09-30");
});

test("a future month names the season and does not start it", function () {
  const window = seasonWindow(2026, 12, NOW);
  assert.equal(window.seasonName, "December");
  assert.equal(window.status, "not_started");
  assert.match(window.definition, /Season on this screen: December/);
  assert.match(window.definition, /has not started/);
});

test("February caps each pattern year on its own last day", function () {
  const window = seasonWindow(2024, 2, NOW);
  assert.equal(window.patternSeasons[0].end, "2023-02-28");
  assert.equal(window.patternSeasons[1].end, "2022-02-28");
});

test("one earlier season is not a pattern", function () {
  assert.equal(isPattern(1), false);
  assert.equal(isPattern(2), true);
  assert.equal(
    isPredicted({ seasons: 2, priorSales: 4000, thisSales: 0 }),
    true
  );
  assert.equal(
    isPredicted({ seasons: 2, priorSales: 4000, thisSales: 100 }),
    false
  );
  assert.equal(
    isPredicted({ seasons: 1, priorSales: 4000, thisSales: 0 }),
    false
  );
  assert.equal(predictedSales(4000, 2), 2000);
});

test("Seasonal No-Show uses TenantScope + salesman pairs; combined groups by tenant", function () {
  const lib = readFileSync("app/lib/seasonalNoShow.ts", "utf8");
  const route = readFileSync("app/api/invoice/seasonal-no-show/route.ts", "utf8");
  const page = readFileSync("app/invoice-dash/seasonal-no-show/page.tsx", "utf8");
  assert.match(route, /requireApiTenantScope/);
  assert.match(route, /querySalesmanScope\(scope\)/);
  assert.match(route, /parseYearMonthForApi/);
  assert.match(route, /demoJson/);
  assert.doesNotMatch(route, /requireApiTenant\b/);
  assert.doesNotMatch(route, /companyTag/);
  assert.match(lib, /nteScopeFrag\(\s*"h"/);
  assert.match(lib, /nteTenantFrag\(\s*"d"/);
  assert.match(lib, /nteTenantFrag\(\s*"ddim"/);
  assert.match(lib, /TRIM\(ddim\."PROD"\) IS DISTINCT FROM 'SP'/);
  assert.match(lib, /TRIM\(d\."PROD"\) IS DISTINCT FROM 'SP'/);
  assert.match(lib, /GROUP BY y\.tenant_tag, y\.cust/);
  assert.match(lib, /GROUP BY y\.tenant_tag, y\.product/);
  assert.match(lib, /attachTenantFields/);
  assert.doesNotMatch(lib, /companyTag/);
  assert.doesNotMatch(
    lib,
    /\(\s*\$\{[^}]+\}::text\s+IS NULL OR[\s\S]{0,160}(?:tenant_id|company_tag|companyTag)/
  );
  assert.match(page, /combinedCustomerChartLabel/);
  assert.match(page, /combinedChartLabel/);
  assert.match(page, /TenantChartLegend/);
  assert.match(page, /formatSeasonalSalesmanLabel/);
  assert.match(lib, /salesman_code/);
});
