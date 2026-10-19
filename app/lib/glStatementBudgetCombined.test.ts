import test from "node:test";
import assert from "node:assert/strict";
import { missingBudgetBanner } from "./glCopy";
import { setListGlBudgetLinesForTests, setListGlBudgetsForTests } from "./glBudget";
import {
  budgetDisplayForTenant,
  loadCombinedStatementBudget,
  mergeStatementBudgetLines,
  ownerBudgetLabel,
  ownerScopeChip,
  statementBudgetChromeLabel,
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

test("ownerBudgetLabel names the owner tenant only", function () {
  assert.equal(ownerBudgetLabel("cpg"), "Budget: CPG only");
  assert.equal(ownerBudgetLabel("bf", "FY26"), "Budget: BF only · FY26");
  assert.equal(statementBudgetChromeLabel("Budget: CPG only · FY26 CPG"), "Budget: CPG only · FY26 CPG");
  assert.equal(statementBudgetChromeLabel("FY26 CPG"), "Budget FY26 CPG");
  assert.equal(ownerScopeChip("cpg"), "CPG only");
  assert.equal(ownerScopeChip(null), "Owner tenant only");
});

test("single-tenant with no budget does not set the combined missing banner", async function () {
  setListGlBudgetsForTests(async function () {
    return [];
  });
  try {
    const result = await loadCombinedStatementBudget(
      {
        tenantTags: ["bf"],
        tenantIds: [BF_ID],
        cacheKey: "bf",
        mode: "single",
        primaryId: BF_ID,
        primaryTag: "bf",
      },
      2026,
      null
    );
    assert.deepEqual(result.missingTenants, []);
    assert.equal(result.missingBanner, null);
    assert.equal(result.ownerOnly, false);
    assert.deepEqual(result.lines, []);
  } finally {
    setListGlBudgetsForTests(null);
  }
});

test("explicit combined budget is owner-only and labeled", async function () {
  setListGlBudgetsForTests(async function () {
    return [
      {
        id: "bud-cpg",
        tenantId: CPG_ID,
        name: "FY26 CPG",
        fiscalYear: "2026",
        status: "active",
        versionKind: "original",
        scope: { kind: "company", company: "cpg", branch: "", dept: "", account: "" },
        createdAt: null,
        updatedAt: null,
        lineCount: 1,
        totalAmount: 100,
      },
    ];
  });
  setListGlBudgetLinesForTests(async function () {
    return [
      {
        id: "line-1",
        budgetId: "bud-cpg",
        tenantId: CPG_ID,
        glNum: "4000",
        groupCode: "REV",
        glDesc: "Sales",
        period: 1,
        amount: 100,
      },
    ];
  });
  try {
    const result = await loadCombinedStatementBudget(
      {
        tenantTags: ["bf", "cpg"],
        tenantIds: [BF_ID, CPG_ID],
        cacheKey: "all",
        mode: "combined",
        primaryId: BF_ID,
        primaryTag: "bf",
      },
      2026,
      "bud-cpg"
    );
    assert.equal(result.ownerOnly, true);
    assert.equal(result.name, "Budget: CPG only · FY26 CPG");
    assert.equal(result.sources[0] && result.sources[0].tag, "cpg");
    assert.equal(result.lines[0] && result.lines[0].amount, 100);
  } finally {
    setListGlBudgetsForTests(null);
    setListGlBudgetLinesForTests(null);
  }
});

test("budgetDisplayForTenant keeps CPG/BF labels from the owning tenant", function () {
  const tenants = [
    { id: CPG_ID, tag: "cpg", name: "CPG" },
    { id: BF_ID, tag: "bf", name: "BF" },
  ];
  assert.deepEqual(budgetDisplayForTenant(tenants, { tenantId: CPG_ID }), { companyTag: "cpg", name: "CPG" });
  assert.deepEqual(budgetDisplayForTenant(tenants, { tenantId: BF_ID }), { companyTag: "bf", name: "BF" });
});
