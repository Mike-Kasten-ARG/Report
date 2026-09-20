import test from "node:test";
import assert from "node:assert/strict";
import {
  activityToRole,
  lookupCashFlowGroupMap,
  mergeCashFlowGroupMaps,
  normalizeGroupCode,
  parseCashFlowMapValue,
} from "./glCashFlowMap";

test("Coder 1 O/I/F aliases parse without inventing roles", function () {
  assert.equal(parseCashFlowMapValue("O"), "operating");
  assert.equal(parseCashFlowMapValue("i"), "investing");
  assert.equal(parseCashFlowMapValue("CFF"), "financing");
  assert.equal(parseCashFlowMapValue("skip"), "skip");
  assert.equal(parseCashFlowMapValue("op_asset"), "op_asset");
  assert.equal(parseCashFlowMapValue("nope"), null);
  assert.equal(activityToRole("operating"), "op_asset");
  assert.equal(activityToRole("skip"), "equity_skip");
});

test("lookup prefers an explicit caller map over the empty Coder 1 stub", function () {
  assert.equal(lookupCashFlowGroupMap("B FOO"), null);
  assert.equal(lookupCashFlowGroupMap("B FOO", { "b foo": "investing" }), "invest");
  assert.equal(lookupCashFlowGroupMap("IS", { IS: "skip" }), "equity_skip");
  const merged = mergeCashFlowGroupMaps({ A: "operating" }, { a: "financing" });
  assert.equal(merged[normalizeGroupCode("A")], "financing");
});
