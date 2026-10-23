import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  formatSeasonalInvoiceThisSeason,
  formatSeasonalSalesmanLabel,
  formatSeasonalSalesmanOptionLabel,
  isSeasonalNoShowPath,
  normalizeSeasonalSalesmanName,
  SEASONAL_SALESMAN_NOTE,
  seasonalSalesmanNoteText,
  showSeasonalSalesmanNote,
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

test("Invoice this season UI shows None for a null or blank date", function () {
  assert.equal(formatSeasonalInvoiceThisSeason(null), "None");
  assert.equal(formatSeasonalInvoiceThisSeason(undefined), "None");
  assert.equal(formatSeasonalInvoiceThisSeason(""), "None");
  assert.equal(formatSeasonalInvoiceThisSeason("   "), "None");
  assert.equal(formatSeasonalInvoiceThisSeason("2026-10-08"), "Oct 8, 2026");
  assert.equal(formatSeasonalInvoiceThisSeason("2026-10-08T19:42:00Z"), "Oct 8, 2026 3:42 PM ET");
});

test("salesman note renders for a filter or restricted scope, not for unfiltered unrestricted", function () {
  assert.equal(
    showSeasonalSalesmanNote({ salesmanFilter: "18", salesmanRestricted: false }),
    true
  );
  assert.equal(
    showSeasonalSalesmanNote({ salesmanFilter: "bf:18", salesmanRestricted: false }),
    true
  );
  assert.equal(
    showSeasonalSalesmanNote({ salesmanFilter: "", salesmanRestricted: true }),
    true
  );
  assert.equal(
    showSeasonalSalesmanNote({ salesmanFilter: "all", salesmanRestricted: true }),
    true
  );
  assert.equal(
    showSeasonalSalesmanNote({ salesmanFilter: "", salesmanRestricted: false }),
    false
  );
  assert.equal(
    showSeasonalSalesmanNote({ salesmanFilter: "all", salesmanRestricted: false }),
    false
  );
  assert.equal(
    showSeasonalSalesmanNote({ salesmanFilter: null, salesmanRestricted: null }),
    false
  );
  assert.equal(
    seasonalSalesmanNoteText({ salesmanFilter: "18", salesmanRestricted: false }),
    SEASONAL_SALESMAN_NOTE
  );
  assert.equal(
    seasonalSalesmanNoteText({ salesmanFilter: "", salesmanRestricted: true }),
    SEASONAL_SALESMAN_NOTE
  );
  assert.equal(
    seasonalSalesmanNoteText({ salesmanFilter: "", salesmanRestricted: false }),
    null
  );
});

test("Seasonal No-Show page and salesman filter use the Seasonal label formatter", function () {
  const page = readFileSync("app/invoice-dash/seasonal-no-show/page.tsx", "utf8");
  const filter = readFileSync("app/components/SalesmanFilter.tsx", "utf8");
  const sidebar = readFileSync("app/components/SidebarFilters.tsx", "utf8");
  assert.match(page, /formatSeasonalSalesmanLabel/);
  assert.match(page, /formatSeasonalInvoiceThisSeason/);
  assert.match(page, /showSeasonalSalesmanNote/);
  assert.match(page, /SEASONAL_SALESMAN_NOTE/);
  assert.match(page, /salesmanRestricted: data && data\.salesmanScoped/);
  assert.match(page, /text-xs text-m-text-muted mb-6 max-w-3xl/);
  assert.doesNotMatch(page, /banner/i);
  assert.match(filter, /isSeasonalNoShowPath/);
  assert.match(filter, /formatSeasonalSalesmanOptionLabel/);
  assert.match(sidebar, /isSeasonalNoShowPath/);
  assert.match(sidebar, /formatSeasonalSalesmanOptionLabel/);
  assert.doesNotMatch(page, /formatSalesmanOptionLabel/);
});
