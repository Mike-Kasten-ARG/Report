import test from "node:test";
import assert from "node:assert/strict";
import {
  activityToRole,
  CF_EXCLUDE_NI_GROUP_CODES,
  CODER1_CASH_FLOW_ACTIVITY_MAP,
  isCashFlowMapped,
  lookupCashFlowGroupMap,
  mergeCashFlowGroupMaps,
  normalizeGroupCode,
  parseCashFlowMapValue,
  resolveCashFlowMapEntry,
} from "./glCashFlowMap";
import { defaultPlLayout, PL_EXCLUDE_NI_GROUP_CODES } from "./glStatement";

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

test("cash-flow NI exclusion list is the same reference as P&L Reconciling items", function () {
  assert.equal(CF_EXCLUDE_NI_GROUP_CODES, PL_EXCLUDE_NI_GROUP_CODES);
  const exclude = defaultPlLayout().lines.find(function (row) {
    return row.id === "exclude-ni";
  });
  assert.equal(exclude && exclude.groupCodes, PL_EXCLUDE_NI_GROUP_CODES);
  assert.equal(lookupCashFlowGroupMap("OTHCOGS"), "equity_skip");
});

test("CODER1_CASH_FLOW_ACTIVITY_MAP uses O/I/F keys that refine to named CF lines", function () {
  assert.ok(Object.keys(CODER1_CASH_FLOW_ACTIVITY_MAP).length > 20);
  assert.equal(CODER1_CASH_FLOW_ACTIVITY_MAP.PSI, "operating");
  assert.equal(CODER1_CASH_FLOW_ACTIVITY_MAP["B PPD EXP"], "operating");
  assert.equal(CODER1_CASH_FLOW_ACTIVITY_MAP["B PPE"], "investing");
  assert.equal(CODER1_CASH_FLOW_ACTIVITY_MAP["B NP"], "financing");
  assert.equal(CODER1_CASH_FLOW_ACTIVITY_MAP.IS, "skip");
  assert.equal(lookupCashFlowGroupMap("B CASH"), "cash");
  assert.equal(lookupCashFlowGroupMap("psi"), "income");
  assert.equal(lookupCashFlowGroupMap("REV"), "income");
  assert.equal(lookupCashFlowGroupMap("LABEXP"), "income");
  assert.equal(lookupCashFlowGroupMap("OPE"), "income");
  assert.equal(lookupCashFlowGroupMap("B PPD EXP"), "op_asset");
  assert.equal(lookupCashFlowGroupMap("B AP"), "op_liab");
  assert.equal(lookupCashFlowGroupMap("CURLIA"), "op_liab");
  assert.equal(lookupCashFlowGroupMap("CURASTS"), "op_asset");
  assert.equal(lookupCashFlowGroupMap("DEPR"), "depreciation");
  assert.equal(lookupCashFlowGroupMap("B PPE"), "invest");
  assert.equal(lookupCashFlowGroupMap("B NP"), "finance");
  assert.equal(lookupCashFlowGroupMap("IS"), "equity_skip");
  assert.equal(lookupCashFlowGroupMap("B FOO"), null);
});

test("caller groupMap overrides the filled Inform map; glNum wins over group", function () {
  assert.equal(lookupCashFlowGroupMap("B PPE", { "B PPE": "operating" }), "op_asset");
  assert.equal(lookupCashFlowGroupMap("B FOO", { "b foo": "investing" }), "invest");
  assert.equal(lookupCashFlowGroupMap("IS", { IS: "skip" }), "equity_skip");
  const hit = resolveCashFlowMapEntry("B PPE", { "1800": "financing" }, "1800");
  assert.ok(hit);
  assert.equal(hit.source, "account");
  assert.equal(hit.role, "finance");
  assert.equal(isCashFlowMapped("B FOOAST"), false);
  assert.equal(isCashFlowMapped("B FOOAST", { "1800": "investing" }, "1800"), true);
  assert.equal(isCashFlowMapped("B PPE", null, "1600"), true);
  const merged = mergeCashFlowGroupMaps({ A: "operating" }, { a: "financing" });
  assert.equal(merged[normalizeGroupCode("A")], "financing");
});
