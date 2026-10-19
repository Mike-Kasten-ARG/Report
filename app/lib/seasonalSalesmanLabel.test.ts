import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  formatSeasonalSalesmanLabel,
  formatSeasonalSalesmanOptionLabel,
  isSeasonalNoShowPath,
  normalizeSeasonalSalesmanName,
} from "./seasonalSalesmanLabel";

test("Seasonal salesman labels are code - Title Case name", function () {
  assert.equal(normalizeSeasonalSalesmanName("MAYES, ELLEN"), "Ellen Mayes");
  assert.equal(normalizeSeasonalSalesmanName("ELLEN MAYES"), "Ellen Mayes");
  assert.equal(
    formatSeasonalSalesmanLabel({ code: "44", name: "MAYES, ELLEN" }),
    "44 - Ellen Mayes"
  );
  assert.equal(
    formatSeasonalSalesmanLabel({ code: "44", name: "ELLEN MAYES" }),
    "44 - Ellen Mayes"
  );
  assert.equal(
    formatSeasonalSalesmanLabel({ code: "44", name: "MAYES, ELLEN", tenantTag: "cpg" }),
    "CPG 44 - Ellen Mayes"
  );
  assert.equal(
    formatSeasonalSalesmanLabel({ code: "18", name: "ELLEN MAYES", tenantTag: "bf" }),
    "BF 18 - Ellen Mayes"
  );
  assert.equal(formatSeasonalSalesmanLabel({ code: "44", name: "" }), "44");
  assert.equal(formatSeasonalSalesmanLabel({ code: "44", name: "Unknown" }), "44");
  assert.equal(formatSeasonalSalesmanLabel({ code: "44", name: "44" }), "44");
  assert.equal(
    formatSeasonalSalesmanLabel({ code: "18", name: "", tenantTag: "bf" }),
    "BF 18"
  );
});

test("Seasonal salesman filter options keep pair values and format labels", function () {
  assert.equal(
    formatSeasonalSalesmanOptionLabel({ value: "44", label: "MAYES, ELLEN" }),
    "44 - Ellen Mayes"
  );
  assert.equal(
    formatSeasonalSalesmanOptionLabel({ value: "44", label: "ELLEN MAYES" }),
    "44 - Ellen Mayes"
  );
  assert.equal(
    formatSeasonalSalesmanOptionLabel({
      value: "cpg:44",
      label: "CPG \u2013 44 \u00b7 MAYES, ELLEN",
      tenantTag: "cpg",
    }),
    "CPG 44 - Ellen Mayes"
  );
  assert.equal(
    formatSeasonalSalesmanOptionLabel({ value: "cpg:44", label: "CPG \u2013 44" }),
    "CPG 44"
  );
  assert.equal(formatSeasonalSalesmanOptionLabel("44"), "44");
  assert.equal(isSeasonalNoShowPath("/invoice-dash/seasonal-no-show"), true);
  assert.equal(isSeasonalNoShowPath("/invoice-dash/seasonal-no-show/"), true);
  assert.equal(isSeasonalNoShowPath("/invoice-dash/overview"), false);
});

test("Seasonal No-Show page and salesman filter use the Seasonal label formatter", function () {
  const page = readFileSync("app/invoice-dash/seasonal-no-show/page.tsx", "utf8");
  const filter = readFileSync("app/components/SalesmanFilter.tsx", "utf8");
  const sidebar = readFileSync("app/components/SidebarFilters.tsx", "utf8");
  assert.match(page, /formatSeasonalSalesmanLabel/);
  assert.match(filter, /isSeasonalNoShowPath/);
  assert.match(filter, /formatSeasonalSalesmanOptionLabel/);
  assert.match(sidebar, /isSeasonalNoShowPath/);
  assert.match(sidebar, /formatSeasonalSalesmanOptionLabel/);
  assert.doesNotMatch(page, /formatSalesmanOptionLabel/);
});
