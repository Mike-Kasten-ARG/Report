import test from "node:test";
import assert from "node:assert/strict";
import {
  filterRows,
  looksTotalable,
  normalizePageSize,
  normalizeSavedViews,
  pageSizeOptions,
  resolveFooterValue,
  rowsToCsv,
  sortRows,
  storageKey,
  sumColumn,
  tableFooterLabelSpan,
  tableFooterTotalLabel,
  weightedRatio,
} from "./tableViews";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const rows = [
  { name: "Acme", amt: 100, rank: 1 },
  { name: "Beta", amt: -20, rank: 2 },
  { name: "Gamma", amt: 5, rank: 3 },
];

test("filterRows searches visible keys only", function () {
  const filtered = filterRows(rows, "bet", ["name", "amt"]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, "Beta");
  assert.equal(filterRows(rows, "zzz", ["name"]).length, 0);
});

test("sortRows handles numbers and blanks", function () {
  const desc = sortRows(rows, "amt", "desc");
  assert.equal(desc[0].name, "Acme");
  assert.equal(desc[2].name, "Beta");
});

test("totals use the filtered set and skip rank-like columns", function () {
  const filtered = filterRows(rows, "acme", ["name"]);
  assert.equal(sumColumn(filtered, "amt"), 100);
  assert.equal(sumColumn(rows, "amt"), 85);
  assert.equal(looksTotalable("amt", "Amount", rows), true);
  assert.equal(looksTotalable("rank", "Rank", rows), false);
});

const IDENTIFIER_CASES: Array<[string, string]> = [
  ["branch", "Branch"],
  ["whse", "Whse"],
  ["warehouse", "Warehouse"],
  ["location", "Location"],
  ["company", "Company"],
  ["vendorNum", "Vendor #"],
  ["custNum", "Customer #"],
  ["poNum", "PO"],
  ["orderNum", "Order #"],
  ["invoiceNum", "Invoice #"],
  ["salesman", "Salesman"],
  ["buyer", "Buyer"],
  ["lineNum", "Line #"],
  ["year", "Year"],
  ["period", "Period"],
  ["zip", "Zip"],
  ["phone", "Phone"],
];

const MEASURE_CASES: Array<[string, string]> = [
  ["amt", "Amount"],
  ["totalValue", "Total $"],
  ["openValue", "Open $"],
  ["ext", "Extended $"],
  ["qty", "Qty"],
  ["revenue", "Sales"],
  ["gp", "GP $"],
];

test("footer skips identifier codes and still totals real measures", function () {
  const idRows = [
    {
      branch: 10,
      warehouse: 20,
      poNum: 1001,
      totalValue: 50,
      openValue: 40,
      qty: 2,
      amt: 50,
      ext: 50,
      revenue: 50,
      gp: 10,
    },
    {
      branch: 40,
      warehouse: 41,
      poNum: 1002,
      totalValue: 25,
      openValue: 20,
      qty: 1,
      amt: 25,
      ext: 25,
      revenue: 25,
      gp: 5,
    },
  ];
  for (let i = 0; i < IDENTIFIER_CASES.length; i++) {
    const [key, label] = IDENTIFIER_CASES[i];
    assert.equal(looksTotalable(key, label, idRows), false, key + " / " + label + " must not footer-sum");
  }
  for (let i = 0; i < MEASURE_CASES.length; i++) {
    const [key, label] = MEASURE_CASES[i];
    assert.equal(looksTotalable(key, label, idRows), true, key + " / " + label + " should footer-sum");
  }
  assert.equal(sumColumn(idRows, "branch"), 50);
  assert.equal(sumColumn(idRows, "warehouse"), 61);
  assert.equal(looksTotalable("branch", "Branch", idRows), false);
  assert.equal(looksTotalable("warehouse", "Warehouse", idRows), false);
  assert.equal(sumColumn(idRows, "totalValue"), 75);
  assert.equal(sumColumn(idRows, "qty"), 3);
});

test("footer skips averages and inventory ratios, including BI-06 / BI-09 columns", function () {
  const states = [
    { state: "CA", total: 90000, count: 90, avg: 1000 },
    { state: "DE", total: 10423373.03, count: 1, avg: 10423373.03 },
  ];
  const skus = [
    { prod: "A", value: 100, turns: 12.5, dio: 29.2, gmroi: 1.2, gmPct: 0.2 },
    { prod: "B", value: 50, turns: 8.25, dio: 44.2, gmroi: 0.8, gmPct: 0.1 },
  ];
  const skipCases: Array<[string, string, Record<string, unknown>[]]> = [
    ["avg", "Avg Invoice", states],
    ["avgInvoice", "Average invoice", states],
    ["turns", "Turns", skus],
    ["cogsTurns", "Turns (annualized)", skus],
    ["dio", "DIO", skus],
    ["invDio", "Days inventory", skus],
    ["gmroi", "GMROI", skus],
    ["gmPct", "GM %", skus],
  ];
  for (let i = 0; i < skipCases.length; i++) {
    const [key, label, sample] = skipCases[i];
    assert.equal(looksTotalable(key, label, sample), false, key + " / " + label + " must not footer-sum");
    assert.equal(resolveFooterValue({ key: key, label: label }, sample), null, key + " footer stays blank");
  }
  assert.equal(looksTotalable("total", "Total Sales", states), true);
  assert.equal(looksTotalable("count", "Invoice Count", states), true);
  assert.equal(looksTotalable("value", "Stock $", skus), true);
  assert.equal(resolveFooterValue({ key: "value", label: "Stock $" }, skus), 150);
});

test("Return $ still totals; turns substring does not catch returns", function () {
  const rows = [
    { sales: 10, returns: 4 },
    { sales: 20, returns: 6 },
  ];
  assert.equal(looksTotalable("sales", "Return $", rows), true);
  assert.equal(looksTotalable("returns", "Returns", rows), true);
  assert.equal(resolveFooterValue({ key: "sales", label: "Return $" }, rows), 30);
  assert.equal(resolveFooterValue({ key: "returns", label: "Returns" }, rows), 10);
});

test("BI-06 Avg Invoice footer is sales / invoices, not the sum of per-state averages", function () {
  const states = [
    { state: "CA", total: 50000000, count: 40000, avg: 1250 },
    { state: "NY", total: 50423373.03, count: 28931, avg: 1742.89 },
  ];
  const summedAvgs = sumColumn(states, "avg");
  const weighted = weightedRatio(states, "total", "count");
  assert.equal(sumColumn(states, "total"), 100423373.03);
  assert.equal(sumColumn(states, "count"), 68931);
  assert.equal(summedAvgs, 1250 + 1742.89);
  assert.ok(weighted != null);
  assert.equal(weighted, 100423373.03 / 68931);
  assert.notEqual(weighted, summedAvgs);
  const footer = resolveFooterValue(
    {
      key: "avg",
      label: "Avg Invoice",
      total: false,
      footer: function (rows) {
        return weightedRatio(rows, "total", "count");
      },
    },
    states
  );
  assert.equal(footer, weighted);
  assert.ok(Math.abs((footer as number) - 1456.87) < 0.005);
});

test("BI-09 Turns and DIO footer stay blank even when sumColumn would add them", function () {
  const skus = [
    { prod: "A", value: 80, turns: 10.5, dio: 34.76 },
    { prod: "B", value: 20, turns: 20744.17, dio: 0.02 },
  ];
  assert.equal(sumColumn(skus, "turns"), 10.5 + 20744.17);
  assert.equal(
    resolveFooterValue({ key: "turns", label: "Turns", total: false }, skus),
    null
  );
  assert.equal(resolveFooterValue({ key: "turns", label: "Turns" }, skus), null);
  assert.equal(resolveFooterValue({ key: "dio", label: "DIO", total: false }, skus), null);
  assert.equal(resolveFooterValue({ key: "dio", label: "DIO" }, skus), null);
  assert.equal(resolveFooterValue({ key: "value", label: "Stock $" }, skus), 100);
});

test("weightedRatio blanks a zero denominator and honors total:false", function () {
  assert.equal(weightedRatio([{ total: 10, count: 0 }], "total", "count"), null);
  assert.equal(
    resolveFooterValue({ key: "amt", label: "Amount", total: false }, [{ amt: 5 }, { amt: 7 }]),
    null
  );
});

test("csv exports selected columns", function () {
  const csv = rowsToCsv(rows.slice(0, 1), [
    { key: "name", label: "Customer" },
    { key: "amt", label: "Amt" },
  ]);
  assert.ok(csv.indexOf("Customer,Amt") >= 0);
  assert.ok(csv.indexOf("Acme,100") >= 0);
});

test("page sizes stay in a sane band", function () {
  assert.equal(normalizePageSize(3), 5);
  assert.equal(normalizePageSize(500), 200);
  assert.ok(pageSizeOptions(15).indexOf(15) >= 0);
  assert.ok(pageSizeOptions(15).indexOf(20) >= 0);
});

test("footer total names the filtered set versus the rows on this page", function () {
  assert.equal(tableFooterTotalLabel(50, 12), "Total · 50 filtered · 12 shown");
  assert.equal(tableFooterTotalLabel(12, 12), "Total · 12 filtered");
  assert.equal(tableFooterTotalLabel(1, 1), "Total · 1 filtered");
  const table = readFileSync(join(process.cwd(), "app/components/DataTable.tsx"), "utf8");
  assert.match(table, /tableFooterTotalLabel\(filtered\.length, paged\.length\)/);
  assert.equal(table.indexOf('Total · " + filtered.length'), -1);
  assert.match(table, /tableFooterLabelSpan\(visibleCols, filtered\)/);
  assert.match(table, /whitespace-normal/);
  assert.match(table, /colSpan=\{isScopeLabel \? footerLabelSpan/);
});

test("footer scope label spans leading empty cells", function () {
  const skus = [
    { prod: "A", rank: 1, vendor: "Acme", value: 100, gmroi: 1.2 },
    { prod: "B", rank: 2, vendor: "Beta", value: 50, gmroi: 0.8 },
  ];
  const cols = [
    { key: "prod", label: "Product", total: false as const },
    { key: "rank", label: "Overall rank", total: false as const },
    { key: "vendor", label: "Primary vendor", total: false as const },
    { key: "value", label: "Stock value", total: true as const },
    { key: "gmroi", label: "GMROI", total: false as const },
  ];
  assert.equal(tableFooterLabelSpan(cols, skus), 3);
  assert.equal(tableFooterLabelSpan([{ key: "value", label: "Stock value", total: true }], skus), 1);
  assert.equal(tableFooterLabelSpan([], skus), 1);
});

test("localStorage key and import parser stay compatible for Coder 5", function () {
  assert.equal(storageKey("invoice-open"), "mcubed.table-views.v1.invoice-open");
  const views = normalizeSavedViews([{ name: "Mine", hiddenKeys: ["id"], sortDir: "desc", pageSize: 10, q: "acme" }]);
  assert.equal(views.length, 1);
  assert.equal(views[0].name, "Mine");
});
