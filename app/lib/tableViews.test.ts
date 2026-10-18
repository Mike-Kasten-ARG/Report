import test from "node:test";
import assert from "node:assert/strict";
import {
  filterRows,
  looksTotalable,
  normalizePageSize,
  normalizeSavedViews,
  pageSizeOptions,
  rowsToCsv,
  sortRows,
  storageKey,
  sumColumn,
} from "./tableViews";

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

test("localStorage key and import parser stay compatible for Coder 5", function () {
  assert.equal(storageKey("invoice-open"), "mcubed.table-views.v1.invoice-open");
  const views = normalizeSavedViews([{ name: "Mine", hiddenKeys: ["id"], sortDir: "desc", pageSize: 10, q: "acme" }]);
  assert.equal(views.length, 1);
  assert.equal(views[0].name, "Mine");
});
