import test from "node:test";
import assert from "node:assert/strict";
import { csvOrNull, mergeCsvLists, parseCsvList, parseDimensionFilters, setCsvParam } from "./dimensionFilters";

test("parseCsvList splits, trims, drops all/empty, and de-dupes", function () {
  const params = new URLSearchParams("productLine=Alpha, Beta&productLine=Alpha");
  assert.deepEqual(parseCsvList(params, "productLine"), ["Alpha", "Beta"]);
  assert.deepEqual(parseCsvList(new URLSearchParams("productLine=all"), "productLine"), []);
  assert.deepEqual(parseCsvList(new URLSearchParams(""), "productLine"), []);
});

test("mergeCsvLists de-dupes productLine over legacy line", function () {
  const params = new URLSearchParams("line=Legacy,NewLine&productLine=NewLine");
  assert.deepEqual(mergeCsvLists(params, ["productLine", "line"]), ["NewLine", "Legacy"]);
});

test("parseDimensionFilters reads productLine and legacy line, plus priceGroup", function () {
  const params = new URLSearchParams("line=Legacy&productLine=NewLine&priceGroup=PG1,PG2");
  const dims = parseDimensionFilters(params);
  assert.deepEqual(dims.productLines, ["NewLine", "Legacy"]);
  assert.deepEqual(dims.priceGroups, ["PG1", "PG2"]);
  assert.equal(dims.productLine, "NewLine,Legacy");
  assert.equal(dims.priceGroup, "PG1,PG2");
  assert.equal(csvOrNull([]), null);
});

test("setCsvParam writes comma lists and deletes when empty", function () {
  const params = new URLSearchParams("year=2024");
  setCsvParam(params, "productLine", ["PIPE", "VALVE"]);
  assert.equal(params.get("productLine"), "PIPE,VALVE");
  setCsvParam(params, "productLine", []);
  assert.equal(params.get("productLine"), null);
});
