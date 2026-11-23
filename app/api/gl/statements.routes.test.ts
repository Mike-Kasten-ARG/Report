/**
 * B12 review M10: combined budget column, H1 single-tenant no-budget,
 * and M6 owner-only explicit budget via the statements route.
 */
import assert from "node:assert/strict";
import { after, afterEach, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";
import { setListGlBudgetLinesForTests, setListGlBudgetsForTests, type GlBudgetHeader, type GlBudgetLine } from "../../lib/glBudget";
import { setLoadCoaAlignmentForTests } from "../../lib/glCoaAlign";
import type { GlPeriod } from "../../lib/glLib";
import { setResolveStatementPeriodForTests } from "../../lib/glStatement/periodAdapter";
import { setTenantScopeReadersForTests } from "../../lib/tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

function period(partial: Partial<GlPeriod> & { glNum: string; groupCode: string }): GlPeriod {
  return {
    glNum: partial.glNum,
    glDesc: partial.glDesc || partial.glNum,
    groupCode: partial.groupCode,
    groupDesc: partial.groupDesc || partial.groupCode,
    reports: partial.reports || "",
    statement: partial.statement || "IS",
    fiscalYear: partial.fiscalYear || "26",
    period: partial.period || 12,
    endDate: partial.endDate || "2026-12-31",
    endBal: partial.endBal == null ? 0 : partial.endBal,
    amount: partial.amount == null ? 0 : partial.amount,
  };
}

function header(partial: Partial<GlBudgetHeader> & { id: string; tenantId: string; name: string }): GlBudgetHeader {
  return {
    id: partial.id,
    tenantId: partial.tenantId,
    name: partial.name,
    fiscalYear: partial.fiscalYear || "2026",
    status: partial.status || "active",
    versionKind: partial.versionKind || "original",
    scope: partial.scope || { kind: "company", company: "", branch: "", dept: "", account: "" },
    createdAt: null,
    updatedAt: null,
    lineCount: 1,
    totalAmount: 0,
  };
}

function line(partial: Partial<GlBudgetLine> & { budgetId: string; tenantId: string; amount: number }): GlBudgetLine {
  return {
    id: partial.id || partial.budgetId + ":4000",
    budgetId: partial.budgetId,
    tenantId: partial.tenantId,
    glNum: partial.glNum || "4000",
    groupCode: partial.groupCode || "REV",
    glDesc: partial.glDesc || "Sales",
    period: partial.period == null ? 12 : partial.period,
    amount: partial.amount,
  };
}

const books: Record<string, GlPeriod[]> = {
  [CPG_ID]: [period({ glNum: "4000", groupCode: "REV", amount: 80 })],
  [BF_ID]: [period({ glNum: "4000", groupCode: "REV", amount: 40 })],
};

let budgets: GlBudgetHeader[] = [];
let budgetLines: Record<string, GlBudgetLine[]> = {};

function session(partial?: Record<string, unknown>) {
  return {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
    ...partial,
  };
}

function installReaders(tenants = [CPG, BF]) {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return tenants.slice();
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function () {
      return ["bi"];
    },
  });
}

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

function installHooks() {
  setResolveStatementPeriodForTests(async function (_request, load) {
    const ids = load.tenantIds || [];
    const periods: GlPeriod[] = [];
    for (let i = 0; i < ids.length; i++) {
      periods.push.apply(periods, books[ids[i]] || []);
    }
    return {
      query: { periodKey: "", calendarKey: "", fiscalYear: 2026, fiscalPeriod: 12 },
      catalog: [],
      period: {
        key: "fy2026-p12",
        fiscalYear: 2026,
        fiscalPeriod: 12,
        calendarYear: 2026,
        calendarMonth: 12,
        calendarKey: "2026-12",
        endDate: "2026-12-31",
        label: "Dec 2026",
        fiscalLabel: "FY 2026 P12",
      },
      periods: periods,
    };
  });
  setListGlBudgetsForTests(async function () {
    return budgets.slice();
  });
  setListGlBudgetLinesForTests(async function (_tenantId, budgetId) {
    return (budgetLines[budgetId] || []).slice();
  });
  setLoadCoaAlignmentForTests(async function () {
    return {
      aligned: true,
      flagged: 0,
      glsAlign: true,
      glAlignBanner: null,
      fiscalYear: "2026",
    };
  });
}

afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  setResolveStatementPeriodForTests(null);
  setListGlBudgetsForTests(null);
  setListGlBudgetLinesForTests(null);
  setLoadCoaAlignmentForTests(null);
  budgets = [];
  budgetLines = {};
});

after(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  setResolveStatementPeriodForTests(null);
  setListGlBudgetsForTests(null);
  setListGlBudgetLinesForTests(null);
  setLoadCoaAlignmentForTests(null);
});

test("single-tenant statement with no budget does not show the combined missing banner", async function () {
  installReaders([BF]);
  installHooks();
  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "bf", tenantId: BF_ID, tenantCompanyTag: "bf", allowedTenantIds: [BF_ID] }) };
  });
  const route = await import("./statements/route");
  const res = await route.GET(req("/api/gl/statements", "kind=pl&year=2026&month=12&tenant=bf"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.budget && body.budget.missingBudgetBanner, undefined);
  assert.ok(!body.budget || !body.budget.missingBudgetTenants || !body.budget.missingBudgetTenants.length);
});

test("combined statement budget column sums CPG and BF", async function () {
  budgets = [
    header({ id: "bud-cpg", tenantId: CPG_ID, name: "FY26 CPG" }),
    header({ id: "bud-bf", tenantId: BF_ID, name: "FY26 BF" }),
  ];
  budgetLines = {
    "bud-cpg": [line({ budgetId: "bud-cpg", tenantId: CPG_ID, amount: 100 })],
    "bud-bf": [line({ budgetId: "bud-bf", tenantId: BF_ID, amount: 50 })],
  };
  installReaders();
  installHooks();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./statements/route");
  const res = await route.GET(req("/api/gl/statements", "kind=pl&year=2026&month=12"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(!body.budget || !body.budget.missingBudgetBanner);
  assert.equal(body.budget && body.budget.state, "ok");
  const accounts = body.accounts || [];
  let budget = 0;
  for (let i = 0; i < accounts.length; i++) {
    if (accounts[i].glNum === "4000" && accounts[i].money && accounts[i].money.budget != null) {
      budget += Number(accounts[i].money.budget);
    }
  }
  assert.equal(budget, 150);
  assert.equal(body.showBudgets, true);
  const hidden = await route.GET(req("/api/gl/statements", "kind=pl&year=2026&month=12&budgets=0"));
  assert.equal(hidden.status, 200);
  const hiddenBody = await hidden.json();
  assert.equal(hiddenBody.showBudgets, false);
  const trailing = await route.GET(req("/api/gl/statements", "kind=pl&year=2026&month=12&colLayout=trailing"));
  assert.equal(trailing.status, 200);
  const trailingBody = await trailing.json();
  assert.equal(trailingBody.showBudgets, false);
  const trailingWith = await route.GET(req("/api/gl/statements", "kind=pl&year=2026&month=12&colLayout=trailing&budgets=1"));
  assert.equal(trailingWith.status, 200);
  const trailingWithBody = await trailingWith.json();
  assert.equal(trailingWithBody.showBudgets, true);
});

test("explicit combined budget compares owner-tenant actuals only", async function () {
  budgets = [header({ id: "bud-cpg", tenantId: CPG_ID, name: "FY26 CPG" })];
  budgetLines = {
    "bud-cpg": [line({ budgetId: "bud-cpg", tenantId: CPG_ID, amount: 100 })],
  };
  const loads: string[] = [];
  setResolveStatementPeriodForTests(async function (_request, load) {
    loads.push(load.mode + ":" + load.primaryId);
    return {
      query: { periodKey: "", calendarKey: "", fiscalYear: 2026, fiscalPeriod: 12 },
      catalog: [],
      period: {
        key: "fy2026-p12",
        fiscalYear: 2026,
        fiscalPeriod: 12,
        calendarYear: 2026,
        calendarMonth: 12,
        calendarKey: "2026-12",
        endDate: "2026-12-31",
        label: "Dec 2026",
        fiscalLabel: "FY 2026 P12",
      },
      periods: (books[load.primaryId] || []).slice(),
    };
  });
  setListGlBudgetsForTests(async function () {
    return budgets.slice();
  });
  setListGlBudgetLinesForTests(async function (_tenantId, budgetId) {
    return (budgetLines[budgetId] || []).slice();
  });
  setLoadCoaAlignmentForTests(async function () {
    return { aligned: true, flagged: 0, glsAlign: true, glAlignBanner: null, fiscalYear: "2026" };
  });
  installReaders();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./statements/route");
  const res = await route.GET(req("/api/gl/statements", "kind=pl&year=2026&month=12&budget=bud-cpg"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.budget && body.budget.ownerOnly, true);
  assert.match(String(body.budget && body.budget.name), /Budget: CPG only/);
  assert.ok(loads.some(function (row) {
    return row === "single:" + CPG_ID;
  }));
});
