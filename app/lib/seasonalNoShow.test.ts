import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isPattern,
  isPredicted,
  lastPositiveInvoiceDate,
  missedDollars,
  predictedSales,
  seasonWindow,
  tallySeasonal,
  tenantScopeRestrictsSalesman,
} from "./seasonalNoShow";
import { buildTenantScope } from "./tenant-scope";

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

test("$ missed is one season, not prior-year-1 + prior-year-2", function () {
  const year1 = 2400;
  const year2 = 1600;
  const priorBothYears = year1 + year2;
  const oneSeason = predictedSales(priorBothYears, 2);
  assert.equal(oneSeason, 2000);
  assert.notEqual(oneSeason, priorBothYears);

  const miss = { seasons: 2, priorSales: priorBothYears, thisSales: 0 };
  const returned = { seasons: 2, priorSales: priorBothYears, thisSales: 100 };
  const notPattern = { seasons: 1, priorSales: year1, thisSales: 0 };

  assert.equal(missedDollars(miss), oneSeason);
  assert.notEqual(missedDollars(miss), priorBothYears);
  assert.equal(missedDollars(returned), 0);
  assert.equal(missedDollars(notPattern), 0);

  const customerKpi = tallySeasonal([miss, returned, notPattern]);
  assert.equal(customerKpi.predicted, 1);
  assert.equal(customerKpi.predictedDollars, oneSeason);
  assert.notEqual(customerKpi.predictedDollars, priorBothYears);

  const productMiss = { seasons: 2, priorSales: 900 + 1100, thisSales: 0 };
  const productKpi = tallySeasonal([productMiss, { seasons: 2, priorSales: 500, thisSales: 50 }]);
  assert.equal(productKpi.predicted, 1);
  assert.equal(productKpi.predictedDollars, predictedSales(2000, 2));
  assert.equal(productKpi.predictedDollars, 1000);
  assert.notEqual(productKpi.predictedDollars, 2000);

  const customers = [
    { customer: "A", seasons: 2, priorSales: 3000 + 1000, thisSales: 0 },
    { customer: "B", seasons: 2, priorSales: 800 + 200, thisSales: 0 },
  ];
  const products = [
    { product: "SKU-1", seasons: 2, priorSales: 1500 + 500, thisSales: 0 },
    { product: "SKU-2", seasons: 2, priorSales: 400 + 600, thisSales: 0 },
  ];
  assert.equal(missedDollars(customers[0]), 2000);
  assert.equal(missedDollars(customers[1]), 500);
  assert.equal(tallySeasonal(customers).predictedDollars, 2500);
  assert.notEqual(tallySeasonal(customers).predictedDollars, 5000);
  assert.equal(missedDollars(products[0]), 1000);
  assert.equal(missedDollars(products[1]), 500);
  assert.equal(tallySeasonal(products).predictedDollars, 1500);
  assert.notEqual(tallySeasonal(products).predictedDollars, 3000);
});

test("combined $ missed equals the sum of each tenant", function () {
  const cpgCustomers = [
    { tenant: "CPG", seasons: 2, priorSales: 4000 + 2000, thisSales: 0 },
    { tenant: "CPG", seasons: 2, priorSales: 800 + 200, thisSales: 0 },
  ];
  const bfCustomers = [{ tenant: "BF", seasons: 2, priorSales: 1500 + 500, thisSales: 0 }];
  const cpgProducts = [{ tenant: "CPG", seasons: 2, priorSales: 900 + 1100, thisSales: 0 }];
  const bfProducts = [
    { tenant: "BF", seasons: 2, priorSales: 300 + 100, thisSales: 0 },
    { tenant: "BF", seasons: 2, priorSales: 700 + 100, thisSales: 25 },
  ];

  const cpgCustomerMissed = tallySeasonal(cpgCustomers).predictedDollars;
  const bfCustomerMissed = tallySeasonal(bfCustomers).predictedDollars;
  const combinedCustomerMissed = tallySeasonal(cpgCustomers.concat(bfCustomers)).predictedDollars;
  assert.equal(cpgCustomerMissed, 3500);
  assert.equal(bfCustomerMissed, 1000);
  assert.equal(combinedCustomerMissed, cpgCustomerMissed + bfCustomerMissed);
  assert.notEqual(combinedCustomerMissed, 4000 + 2000 + 800 + 200 + 1500 + 500);

  const cpgProductMissed = tallySeasonal(cpgProducts).predictedDollars;
  const bfProductMissed = tallySeasonal(bfProducts).predictedDollars;
  const combinedProductMissed = tallySeasonal(cpgProducts.concat(bfProducts)).predictedDollars;
  assert.equal(cpgProductMissed, 1000);
  assert.equal(bfProductMissed, 200);
  assert.equal(combinedProductMissed, cpgProductMissed + bfProductMissed);
  assert.notEqual(combinedProductMissed, 900 + 1100 + 300 + 100);
});

test("Invoice this season uses only positive merchandise invoices", function () {
  const saturn = {
    customer: "SATURN MACHINE",
    invoice: "635696A",
    seasons: 2,
    priorSales: 4000,
    thisSales: -37,
    invoices: [{ date: "2026-10-08", amount: -37 }],
  };
  assert.equal(isPredicted(saturn), true);
  assert.equal(missedDollars(saturn), predictedSales(4000, 2));
  assert.equal(lastPositiveInvoiceDate(saturn.invoices), null);

  assert.equal(
    lastPositiveInvoiceDate([
      { date: "2026-10-12", amount: -37 },
      { date: "2026-10-03", amount: 220 },
    ]),
    "2026-10-03"
  );
  assert.equal(
    isPredicted({ seasons: 2, priorSales: 4000, thisSales: 220 + -37 }),
    false
  );

  const creditBeatsPositive = { seasons: 2, priorSales: 4000, thisSales: 50 + -80 };
  assert.equal(isPredicted(creditBeatsPositive), true);
  assert.equal(
    lastPositiveInvoiceDate([
      { date: "2026-10-15", amount: -80 },
      { date: "2026-10-04", amount: 50 },
    ]),
    "2026-10-04"
  );

  assert.equal(lastPositiveInvoiceDate([{ date: "2026-10-09", amount: 0 }]), null);
  assert.equal(
    lastPositiveInvoiceDate([
      { date: "2026-10-09", amount: 0 },
      { date: "2026-10-02", amount: 18 },
    ]),
    "2026-10-02"
  );
  assert.equal(isPredicted({ seasons: 2, priorSales: 4000, thisSales: 0 }), true);
});

test("a rep no-show needs two seasons under their own salesman code", function () {
  const handedOff = { seasons: 1, priorSales: 8552.49, thisSales: 0 };
  const ownedBothYears = { seasons: 2, priorSales: 1045.71, thisSales: 0 };
  assert.equal(isPattern(handedOff.seasons), false);
  assert.equal(isPredicted(handedOff), false);
  assert.equal(missedDollars(handedOff), 0);
  assert.equal(isPredicted(ownedBothYears), true);
  assert.equal(missedDollars(ownedBothYears), predictedSales(1045.71, 2));
  assert.equal(tallySeasonal([handedOff, ownedBothYears]).predicted, 1);
  assert.equal(tallySeasonal([handedOff, ownedBothYears]).predictedDollars, predictedSales(1045.71, 2));
});

test("tenantScopeRestrictsSalesman is true when any tenant has a code lock", function () {
  const unrestricted = buildTenantScope({
    tenants: [
      { id: "1", tag: "bf", name: "BF" },
      { id: "2", tag: "cpg", name: "CPG" },
    ],
    salesmanByTenant: { bf: null, cpg: null },
  });
  const ellen = buildTenantScope({
    tenants: [{ id: "1", tag: "bf", name: "BF" }],
    salesmanByTenant: { bf: ["18"] },
  });
  const combinedRep = buildTenantScope({
    tenants: [
      { id: "1", tag: "bf", name: "BF" },
      { id: "2", tag: "cpg", name: "CPG" },
    ],
    salesmanByTenant: { bf: ["18"], cpg: ["44"] },
  });
  assert.equal(tenantScopeRestrictsSalesman(unrestricted), false);
  assert.equal(tenantScopeRestrictsSalesman(ellen), true);
  assert.equal(tenantScopeRestrictsSalesman(combinedRep), true);
  assert.equal(tenantScopeRestrictsSalesman(null), false);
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
  assert.match(lib, /salesmanScoped/);
  assert.match(lib, /tenantScopeRestrictsSalesman/);
  assert.match(
    lib,
    /LOWER\(NULLIF\(TRIM\(h\.slsman\), ''\)\) IN \(SELECT LOWER\(TRIM\(x\)\) FROM unnest/
  );
  assert.match(lib, /tallySeasonal/);
  assert.match(lib, /missedDollars/);
  assert.match(lib, /predictedDollars \+= missedDollars/);
  assert.doesNotMatch(lib, /predictedDollars \+= Number\(rows\[i\]\.priorSales\)/);
  assert.match(page, /dollars: Number\(row\.predictedSales\) \|\| 0/);
  assert.match(page, /key: "predictedSales", label: "Missed \$"/);
  assert.doesNotMatch(page, /dollars: Number\(row\.priorSales\)/);
  assert.doesNotMatch(page, /key: "priorSales", label: "Missed \$"/);
  assert.match(lib, /MAX\(x\.d\) FILTER \(WHERE x\.amt > 0\)/);
  assert.doesNotMatch(lib, /MAX\(x\.d\) AS last_d/);
  assert.match(page, /formatSeasonalInvoiceThisSeason/);
});
