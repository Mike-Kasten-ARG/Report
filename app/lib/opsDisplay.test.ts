import assert from "node:assert/strict";
import { test } from "node:test";
import { warehouseChartLabel } from "./opsDisplay";

test("warehouseChartLabel prefers a name on the row", function () {
  assert.equal(warehouseChartLabel("1", { warehouse: "1", warehouseName: "Atlanta" }), "Atlanta");
  assert.equal(warehouseChartLabel("2", { warehouse: "2", name: "Main DC" }), "Main DC");
  assert.equal(warehouseChartLabel("4", { warehouse: "4", label: "West" }), "West");
});

test("warehouseChartLabel falls back to Warehouse N for bare codes", function () {
  assert.equal(warehouseChartLabel("1"), "Warehouse 1");
  assert.equal(warehouseChartLabel("2", { warehouse: "2" }), "Warehouse 2");
  assert.equal(warehouseChartLabel("04"), "Warehouse 04");
  assert.equal(warehouseChartLabel("ATL"), "ATL");
  assert.equal(warehouseChartLabel("Main"), "Main");
  assert.equal(warehouseChartLabel(""), "Unknown warehouse");
  assert.equal(warehouseChartLabel("Unknown"), "Unknown warehouse");
});
