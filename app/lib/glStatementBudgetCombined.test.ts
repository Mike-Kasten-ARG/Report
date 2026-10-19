import test from "node:test";
import assert from "node:assert/strict";
import { missingBudgetBanner } from "./glCopy";
import {
  budgetDisplayForTenant,
  mergeStatementBudgetLines,
  tenantsMissingBudgets,
} from "./glStatementBudgetCombined";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";

test("combined statement budget lines sum signed amounts per account/period", function () {
  const merged = mergeStatementBudgetLines([
    [
      { glNum: "4000", groupCode: "REV", period: 1, amount: 100 },
      { glNum: "4000", groupCode: "REV", period: 2, amount: -20 },
    ],
    [
      { glNum: "4000", groupCode: "REV", period: 1, amount: 50 },
      { glNum: "5000", groupCode: "COS", period: 1, amount: 10 },
    ],
  ]);
  const p1 = merged.find(function (row) {
    return row.glNum === "4000" && row.period === 1;
  });
  const p2 = merged.find(function (row) {
    return row.glNum === "4000" && row.period === 2;
  });
  const cos = merged.find(function (row) {
    return row.glNum === "5000";
  });
  assert.equal(p1 && p1.amount, 150);
  assert.equal(p2 && p2.amount, -20);
  assert.equal(cos && cos.amount, 10);
});

test("tenantsMissingBudgets lists tags with no header and builds the banner", function () {
  const load = {
    tenantIds: [CPG_ID, BF_ID],
    tenantTags: ["cpg", "bf"],
  };
  const missing = tenantsMissingBudgets(load, [{ tenantId: CPG_ID }]);
  assert.deepEqual(missing, ["bf"]);
  assert.equal(missingBudgetBanner(missing), "Some tenants have no budget: BF");
  assert.equal(missingBudgetBanner([]), null);
});

test("budgetDisplayForTenant keeps CPG/BF labels from the owning tenant", function () {
  const tenants = [
    { id: CPG_ID, tag: "cpg", name: "CPG" },
    { id: BF_ID, tag: "bf", name: "BF" },
  ];
  assert.deepEqual(budgetDisplayForTenant(tenants, { tenantId: CPG_ID }), { companyTag: "cpg", name: "CPG" });
  assert.deepEqual(budgetDisplayForTenant(tenants, { tenantId: BF_ID }), { companyTag: "bf", name: "BF" });
});
