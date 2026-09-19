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
