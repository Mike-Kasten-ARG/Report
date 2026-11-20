import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SIDEBAR_FILTERS_OPEN_KEY,
  countActiveSidebarFilters,
  hrefWithSidebarFilters,
  homeNavMatches,
  isPurchasingDashPath,
  matchingNavSubtabs,
  navSectionMatches,
  navSubtabActive,
  sidebarFilterChips,
  sidebarFilterSummary,
  sidebarYearIdleChip,
  stripSidebarFilterParams,
} from "./sidebarRail";

const empty = {
  year: "all",
  month: "all",
  salesman: "all",
  branch: "all",
  productLines: [] as string[],
  priceGroups: [] as string[],
};

test("countActiveSidebarFilters is zero when every control is All", function () {
  assert.equal(countActiveSidebarFilters(empty), 0);
});

test("countActiveSidebarFilters counts scalars plus each line/group", function () {
  assert.equal(
    countActiveSidebarFilters({
      year: "2024",
      month: "3",
      salesman: "all",
      branch: "Midwest",
      productLines: ["PIPE", "VALVE"],
      priceGroups: ["A"],
    }),
    6
  );
});

test("sidebarFilterSummary stays readable when only tenant is set", function () {
  assert.equal(sidebarFilterSummary(empty), "3yr · All · All br");
  assert.equal(
    sidebarFilterSummary({
      year: "2024",
      month: "3",
      salesman: "all",
      branch: "Midwest",
      productLines: ["PIPE", "VALVE"],
      priceGroups: ["A"],
    }),
    "Mar 2024 · All · Midwest · 2 lines · A"
  );
  assert.equal(
    sidebarFilterSummary({
      tenantLabel: "Y&B",
      year: "all",
      month: "all",
      salesman: "all",
      branch: "all",
      productLines: [],
      priceGroups: [],
    }),
    "Y&B · 3yr · All · All br"
  );
  assert.equal(
    sidebarFilterSummary({
      year: "all",
      month: "all",
      salesman: "all",
      salesmanAllLabel: "All mine",
      branch: "all",
      productLines: [],
      priceGroups: [],
    }),
    "3yr · Mine · All br"
  );
});

test("sidebarFilterChips always expose year, salesperson, branch, and tenant", function () {
  const chips = sidebarFilterChips({
    tenantLabel: "Y&B",
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
    productLines: [],
    priceGroups: [],
  });
  assert.deepEqual(
    chips.map(function (chip) {
      return chip.id + ":" + chip.compact;
    }),
    ["tenant:Y&B", "year:3yr", "salesman:All", "branch:All br"]
  );
  assert.equal(
    chips.some(function (chip) {
      return chip.active;
    }),
    false
  );
});

test("purchasing-dash idle year chip is MTD, matching the vendor rollup", function () {
  assert.equal(isPurchasingDashPath("/purchasing-dash/vendors"), true);
  assert.equal(isPurchasingDashPath("/purchasing-dash"), true);
  assert.equal(isPurchasingDashPath("/inventory-dash/overview"), false);
  assert.deepEqual(sidebarYearIdleChip("/purchasing-dash/vendors"), {
    value: "MTD",
    compact: "MTD",
    option: "MTD",
  });
  assert.deepEqual(sidebarYearIdleChip("/invoice-dash/overview"), {
    value: "Last 3 years",
    compact: "3yr",
    option: "Last 3 years",
  });
  const chips = sidebarFilterChips({
    tenantLabel: "Y&B",
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
    productLines: [],
    priceGroups: [],
    pathname: "/purchasing-dash/vendors",
  });
  const year = chips.find(function (chip) {
    return chip.id === "year";
  });
  assert.equal(year && year.value, "MTD");
  assert.equal(year && year.compact, "MTD");
  assert.equal(year && year.active, false);
  assert.match(sidebarFilterSummary({ ...empty, pathname: "/purchasing-dash/vendors" }), /MTD/);
  assert.doesNotMatch(sidebarFilterSummary({ ...empty, pathname: "/purchasing-dash/vendors" }), /3yr|Last 3 years/);
  const yearSet = sidebarFilterChips({
    ...empty,
    year: "2024",
    pathname: "/purchasing-dash/vendors",
  });
  assert.equal(
    yearSet.find(function (chip) {
      return chip.id === "year";
    })?.value,
    "2024"
  );
  const filters = readFileSync("app/components/SidebarFilters.tsx", "utf8");
  assert.match(filters, /sidebarYearIdleChip\(pathname\)/);
  assert.match(filters, /\{yearIdle\.option\}/);
  assert.doesNotMatch(filters, /<option value="all">Last 3 years<\/option>/);
});

test("tenant label is not an active overlay filter", function () {
  assert.equal(
    countActiveSidebarFilters({
      tenantLabel: "Y&B",
      year: "all",
      month: "all",
      salesman: "all",
      branch: "all",
      productLines: [],
      priceGroups: [],
    }),
    0
  );
});

test("stripSidebarFilterParams keeps unrelated URL keys", function () {
  const params = new URLSearchParams(
    "year=2024&month=3&salesman=Ada&branch=Midwest&productLine=PIPE&priceGroup=A&line=Legacy&product=BX122&prod=OLD&customer=Acme&vendor=V1"
  );
  stripSidebarFilterParams(params);
  assert.equal(params.get("year"), null);
  assert.equal(params.get("productLine"), null);
  assert.equal(params.get("line"), null);
  assert.equal(params.get("product"), null);
  assert.equal(params.get("prod"), null);
  assert.equal(params.get("customer"), "Acme");
  assert.equal(params.get("vendor"), "V1");
});

test("hrefWithSidebarFilters keeps the login year on home tiles", function () {
  const params = new URLSearchParams("year=2026&month=all");
  assert.equal(hrefWithSidebarFilters("/invoice-dash/overview", params), "/invoice-dash/overview?year=2026");
  assert.equal(
    hrefWithSidebarFilters("/invoice-dash/overview?month=3", params),
    "/invoice-dash/overview?month=3&year=2026"
  );
  assert.equal(hrefWithSidebarFilters("/settings/themes", null), "/settings/themes");
});

test("nav jump-to matches section names and nested subtabs", function () {
  const invoice = {
    name: "Invoice Dashboard",
    subtabs: [{ name: "Overview" }, { name: "Top Products" }],
  };
  assert.equal(navSectionMatches(invoice, ""), true);
  assert.equal(navSectionMatches(invoice, "invoice"), true);
  assert.equal(navSectionMatches(invoice, "top prod"), true);
  assert.equal(navSectionMatches(invoice, "warehouse"), false);
  assert.deepEqual(
    matchingNavSubtabs(invoice, "top").map(function (tab) {
      return tab.name;
    }),
    ["Top Products"]
  );
  assert.equal(matchingNavSubtabs(invoice, "invoice").length, 2);
  assert.equal(homeNavMatches(""), true);
  assert.equal(homeNavMatches("ho"), true);
  assert.equal(homeNavMatches("gl"), false);
});

test("navSubtabActive prefers the longer Custom Brief path over Morning Brief", function () {
  const siblings = ["/executive-overview", "/executive-overview/custom"];
  assert.equal(navSubtabActive("/executive-overview", "/executive-overview", siblings), true);
  assert.equal(navSubtabActive("/executive-overview/custom", "/executive-overview", siblings), false);
  assert.equal(navSubtabActive("/executive-overview/custom", "/executive-overview/custom", siblings), true);
  assert.equal(navSubtabActive("/invoice-dash/overview", "/invoice-dash/overview", ["/invoice-dash/overview", "/invoice-dash/detail"]), true);
});

test("filters-open localStorage key is stable", function () {
  assert.equal(SIDEBAR_FILTERS_OPEN_KEY, "mcubed.sidebar.filtersOpen");
});

test("read/write sidebar filtersOpen defaults collapsed", async function () {
  const { readSidebarFiltersOpen, writeSidebarFiltersOpen } = await import("./sidebarRail");
  const store: Record<string, string> = {};
  const memory = {
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key: string, value: string) {
      store[key] = String(value);
    },
  };
  (globalThis as { localStorage?: typeof memory }).localStorage = memory;
  assert.equal(readSidebarFiltersOpen(), false);
  writeSidebarFiltersOpen(true);
  assert.equal(store[SIDEBAR_FILTERS_OPEN_KEY], "1");
  assert.equal(readSidebarFiltersOpen(), true);
  writeSidebarFiltersOpen(false);
  assert.equal(store[SIDEBAR_FILTERS_OPEN_KEY], "0");
  assert.equal(readSidebarFiltersOpen(), false);
});
