import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setSessionAuthForTests } from "./auth/sessionTenant";
import { evaluateCoaAlignment, isIsGroupCode, normalizeCoaText } from "./glCoaAlign";
import {
  addBucket,
  classifyGroup,
  computeWholesaleRatios,
  emptyBuckets,
  naturalBalance,
  sumGlPeriodsByAccount,
  type BucketKindSeen,
  type GlPeriod,
} from "./glLib";
import { GL_ALIGN_BANNER, GL_INSUFFICIENT_DATA } from "./glCopy";
import { glLoadScopeForBudget, glLoadScopeFrom, glScopeCustomer, requireGlRead, requireGlWrite } from "./glScope";
import { defaultBsLayout, defaultPlLayout } from "./glStatement";
import {
  packageBudgetEmptyLinesMessage,
  packageBudgetMissingMessage,
  packageBudgetNotFoundMessage,
} from "./glStatementPackageBudget";
import { ALL_TENANTS_LABEL } from "./tenantScopeConstants";
import { budgetEmptyMessage } from "./glBudget/allocate";
import { buildTenantScope, PICK_ONE_TENANT, TENANT_NOT_IN_MEMBERSHIPS, setTenantScopeReadersForTests } from "./tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };
const root = process.cwd();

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
    allowedProducts: null,
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
    ...partial,
  };
}

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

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
    branch: partial.branch || "",
  };
}

function groupCodes(layout: { lines: { groupCodes?: string[] }[] }) {
  const out: string[] = [];
  for (let i = 0; i < layout.lines.length; i++) {
    const codes = layout.lines[i].groupCodes || [];
    for (let c = 0; c < codes.length; c++) {
      if (out.indexOf(codes[c]) < 0) out.push(codes[c]);
    }
  }
  return out;
}

test.afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
});

test("COA alignment excludes IS-group rows and flags name/group/missing mismatches", function () {
  assert.equal(normalizeCoaText("  Cash   Account "), "cash account");
  assert.equal(isIsGroupCode("IS"), true);
  assert.equal(isIsGroupCode(" is "), true);
  assert.equal(isIsGroupCode("REV"), false);

  const aligned = evaluateCoaAlignment(
    [
      { tenantTag: "cpg", glNum: "4000", glDesc: "Sales", groupCode: "REV" },
      { tenantTag: "cpg", glNum: "4000", glDesc: "Sales", groupCode: "IS" },
      { tenantTag: "bf", glNum: "4000", glDesc: "Sales", groupCode: "REV" },
      { tenantTag: "bf", glNum: "4000", glDesc: "Sales", groupCode: "IS" },
    ],
    ["bf", "cpg"]
  );
  assert.equal(aligned.aligned, true);
  assert.equal(aligned.flagged, 0);

  const groupDiff = evaluateCoaAlignment(
    [
      { tenantTag: "cpg", glNum: "1000", glDesc: "Cash", groupCode: "CURASTS" },
      { tenantTag: "bf", glNum: "1000", glDesc: "Cash", groupCode: "CASH" },
    ],
    ["bf", "cpg"]
  );
  assert.equal(groupDiff.aligned, false);
  assert.equal(groupDiff.flagged, 1);

  const missing = evaluateCoaAlignment(
    [{ tenantTag: "cpg", glNum: "5000", glDesc: "COGS", groupCode: "COS" }],
    ["bf", "cpg"]
  );
  assert.equal(missing.aligned, false);
  assert.equal(missing.flagged, 1);

  const single = evaluateCoaAlignment(
    [{ tenantTag: "cpg", glNum: "1", glDesc: "Only", groupCode: "REV" }],
    ["cpg"]
  );
  assert.equal(single.aligned, true);
  assert.equal(single.flagged, 0);
});

test("CPG+BF sample COA is not aligned once IS rows are excluded", function () {
  const accounts = [
    { tenantTag: "cpg", glNum: "1000", glDesc: "Current assets", groupCode: "CURASTS" },
    { tenantTag: "bf", glNum: "1000", glDesc: "Cash", groupCode: "CURASTS" },
    { tenantTag: "cpg", glNum: "4000", glDesc: "Revenue", groupCode: "REV" },
    { tenantTag: "bf", glNum: "4000", glDesc: "Revenue", groupCode: "REV" },
    { tenantTag: "cpg", glNum: "4000", glDesc: "Revenue", groupCode: "IS" },
    { tenantTag: "bf", glNum: "4000", glDesc: "Revenue", groupCode: "IS" },
    { tenantTag: "cpg", glNum: "6100", glDesc: "Payroll", groupCode: "LABEXP" },
    { tenantTag: "cpg", glNum: "2000", glDesc: "AP", groupCode: "CURLIA" },
    { tenantTag: "bf", glNum: "2000", glDesc: "AP", groupCode: "CURLIA" },
    { tenantTag: "bf", glNum: "9000", glDesc: "BF only", groupCode: "OE" },
  ];
  const got = evaluateCoaAlignment(accounts, ["bf", "cpg"]);
  assert.equal(got.aligned, false);
  assert.ok(got.flagged >= 3);
});

test("combined statements sum by account number as-is; no account mapping", function () {
  const summed = sumGlPeriodsByAccount([
    period({ glNum: "4000", groupCode: "REV", statement: "IS", amount: 100, endBal: 100 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", amount: 50, endBal: 50 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", amount: 40, endBal: 40 }),
  ]);
  const sales = summed.filter(function (row) {
    return row.glNum === "4000";
  })[0];
  const cos = summed.filter(function (row) {
    return row.glNum === "5000";
  })[0];
  assert.equal(sales.amount, 150);
  assert.equal(sales.endBal, 150);
  assert.equal(sales.groupCode, "REV");
  assert.equal(cos.amount, 40);
});

test("combined statements do not collapse the same GL number across different groups", function () {
  const summed = sumGlPeriodsByAccount([
    period({ glNum: "60280000", groupCode: "COS", statement: "IS", amount: 31241.18, endBal: 31241.18 }),
    period({ glNum: "60280000", groupCode: "LABEXP", statement: "IS", amount: 11200, endBal: 11200 }),
    period({ glNum: "63000000", groupCode: "OPE", statement: "IS", amount: 30996.41, endBal: 30996.41 }),
    period({ glNum: "63000000", groupCode: "FREIGHT", statement: "IS", amount: 0, endBal: 0 }),
  ]);
  const mileage = summed.filter(function (row) {
    return row.glNum === "60280000";
  });
  const freight = summed.filter(function (row) {
    return row.glNum === "63000000";
  });
  assert.equal(mileage.length, 2);
  assert.equal(freight.length, 2);
  const cos = mileage.find(function (row) {
    return row.groupCode === "COS";
  });
  const lab = mileage.find(function (row) {
    return row.groupCode === "LABEXP";
  });
  assert.equal(cos && cos.amount, 31241.18);
  assert.equal(lab && lab.amount, 11200);
});

test("ratios recompute from combined bucket sums and never average tenant ratios", function () {
  const seen: BucketKindSeen = new Set();
  const combined = emptyBuckets();
  addBucket(combined, "REV", 100, 0, "IS", seen);
  addBucket(combined, "COS", 40, 0, "IS", seen);
  addBucket(combined, "CURASTS", 0, 50, "BS", seen);
  addBucket(combined, "CURLIA", 0, 20, "BS", seen);
  addBucket(combined, "REV", 50, 0, "IS", seen);
  addBucket(combined, "COS", 20, 0, "IS", seen);
  addBucket(combined, "CURASTS", 0, 30, "BS", seen);
  addBucket(combined, "CURLIA", 0, 10, "BS", seen);
  const r = computeWholesaleRatios(combined, 12, seen);
  assert.equal(r.netSales, 150);
  assert.equal(r.cos, 60);
  assert.equal(r.grossMarginPct, 90 / 150);
  assert.equal(r.currentAssets, 80);
  assert.equal(r.currentLiabilities, 30);
  assert.equal(r.currentRatio, 80 / 30);
  const averagedCurrent = (50 / 20 + 30 / 10) / 2;
  assert.notEqual(r.currentRatio, averagedCurrent);
  assert.equal(r.workingCapital, 50);
});

test("CPG/BF split-account ratios are insufficient data without cash/AR/inv/AP kinds", function () {
  const seen: BucketKindSeen = new Set(["sales", "cos", "curasts", "curlia", "opex"]);
  const b = emptyBuckets();
  b.sales = 150;
  b.cos = 60;
  b.curasts = 80;
  b.curlia = 30;
  b.opex = 10;
  const r = computeWholesaleRatios(b, 12, seen);
  assert.equal(r.currentRatio, 80 / 30);
  assert.equal(r.grossMarginPct, 90 / 150);
  assert.equal(r.quickRatio, null);
  assert.equal(r.cashRatio, null);
  assert.equal(r.inventoryTurnover, null);
  assert.equal(r.dio, null);
  assert.equal(r.dso, null);
  assert.equal(r.dpo, null);
  assert.equal(r.ccc, null);
  assert.equal(r.gmroi, null);
  assert.equal(r.inventoryToSales, null);
});

test("per-tenant CPG/BF group codes classify without mapping accounts", function () {
  assert.equal(classifyGroup("REV"), "sales");
  assert.equal(classifyGroup("COS"), "cos");
  assert.equal(classifyGroup("CURASTS"), "curasts");
  assert.equal(classifyGroup("CURLIA"), "curlia");
  assert.equal(classifyGroup("LTLIA"), "ltlia");
  assert.equal(classifyGroup("SE"), "opbaleq");
  assert.equal(classifyGroup("LABEXP"), "opex");
  assert.equal(classifyGroup("VEHEXP"), "opex");
  assert.equal(classifyGroup("MARKET"), "opex");
  assert.equal(classifyGroup("FREIGHT"), "frtout");
  assert.equal(classifyGroup("OI"), "oi");
  assert.equal(naturalBalance("REV"), "credit");
  assert.equal(naturalBalance("CURLIA"), "credit");
  assert.equal(naturalBalance("LTLIA"), "credit");
  assert.equal(naturalBalance("SE"), "credit");
  assert.equal(naturalBalance("CURASTS"), "debit");
  const pl = groupCodes(defaultPlLayout());
  const bs = groupCodes(defaultBsLayout());
  ["REV", "LABEXP", "VEHEXP", "MARKET", "FREIGHT", "TAX", "OPE", "OE", "GAE"].forEach(function (code) {
    assert.equal(pl.indexOf(code) >= 0, true, code);
  });
  ["CURASTS", "FIXASTS", "OTHASTS", "CURLIA", "LTLIA", "SE"].forEach(function (code) {
    assert.equal(bs.indexOf(code) >= 0, true, code);
  });
});

test("budget vs actual copy is insufficient data when there is no budget", function () {
  assert.equal(GL_INSUFFICIENT_DATA, "insufficient data");
  assert.equal(budgetEmptyMessage("empty"), "insufficient data");
  assert.equal(packageBudgetMissingMessage(2026, 12), "insufficient data");
  assert.equal(packageBudgetEmptyLinesMessage("FY26", 2026), "insufficient data");
  assert.equal(packageBudgetNotFoundMessage("missing", 2026), "insufficient data");
});

test("COA banner text is exact and shown from every GL page layout", function () {
  assert.equal(GL_ALIGN_BANNER, "GLs do not align please use single tenant");
  const banner = read("app/components/GlAlignBanner.tsx");
  const copy = read("app/lib/glCopy.ts");
  const layout = read("app/gl-dash/layout.tsx");
  const alignRoute = read("app/api/gl/alignment/route.ts");
  assert.match(copy, /GLs do not align please use single tenant/);
  assert.match(banner, /GL_ALIGN_BANNER/);
  assert.match(layout, /GlAlignBanner/);
  assert.match(alignRoute, /requireGlRead/);
  assert.match(alignRoute, /loadCoaAlignment/);
});

test("converted GL routes use TenantScope helpers and are on the lint allowlist", function () {
  const files = [
    "app/api/gl/overview/route.ts",
    "app/api/gl/ratios/route.ts",
    "app/api/gl/raw/route.ts",
    "app/api/gl/statements/route.ts",
    "app/api/gl/cash-flow/route.ts",
    "app/api/gl/financial-reporting/route.ts",
    "app/api/gl/budgets/route.ts",
    "app/api/gl/budgets/[id]/route.ts",
    "app/api/gl/budgets/import/route.ts",
    "app/api/gl/budgets/template/route.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.match(src, /requireGlRead|requireGlWrite/, files[i]);
    assert.doesNotMatch(src, /requireApiTenant\(/, files[i]);
    assert.doesNotMatch(src, /requireApiSessionTenant/, files[i]);
  }
  const allowlist = read("app/lib/tenant-scope.lint.test.ts");
  for (let i = 0; i < files.length; i++) {
    assert.equal(allowlist.indexOf('"' + files[i] + '"') >= 0, true, files[i]);
  }
  const store = read("app/lib/glBudget/store.ts");
  const glLib = read("app/lib/glLib.ts");
  assert.match(store, /ANY\(\$\{tags\}::text\[\]\)/);
  assert.match(glLib, /ANY\(\$\{tags\}::text\[\]\)/);
  assert.doesNotMatch(store, /IS NULL OR/);
  assert.doesNotMatch(glLib, /IS NULL OR/);
});

test("requireGlRead 403s a tampered tenant param; requireGlWrite 400s combined", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const tamper = await requireGlRead(req("/api/gl/overview", "tenant=yb"));
  assert.equal(tamper.ok, false);
  if (!tamper.ok) {
    assert.equal(tamper.response.status, 403);
    const body = await tamper.response.json();
    assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
  }
  const combined = await requireGlRead(req("/api/gl/overview"));
  assert.equal(combined.ok, true);
  if (combined.ok) {
    assert.equal(combined.scope.mode, "combined");
    assert.deepEqual(combined.load.tenantTags, ["bf", "cpg"]);
  }
  const write = await requireGlWrite(req("/api/gl/budgets"));
  assert.equal(write.ok, false);
  if (!write.ok) {
    assert.equal(write.response.status, 400);
    const body = await write.response.json();
    assert.equal(body.error, PICK_ONE_TENANT);
  }
  const single = await requireGlWrite(req("/api/gl/budgets", "tenant=cpg"));
  assert.equal(single.ok, true);
});

test("combined budget actuals load only the owning tenant", function () {
  const combined = glLoadScopeFrom(buildTenantScope({ tenants: [CPG, BF], mode: "combined" }));
  assert.equal(combined.mode, "combined");
  assert.deepEqual(combined.tenantTags, ["bf", "cpg"]);
  const cpgBudget = glLoadScopeForBudget(combined, { tenantId: CPG_ID, scope: { company: "cpg" } });
  assert.equal(cpgBudget.mode, "single");
  assert.deepEqual(cpgBudget.tenantTags, ["cpg"]);
  assert.deepEqual(cpgBudget.tenantIds, [CPG_ID]);
  const bfBudget = glLoadScopeForBudget(combined, { tenantId: BF_ID, scope: { company: "bf" } });
  assert.equal(bfBudget.mode, "single");
  assert.deepEqual(bfBudget.tenantTags, ["bf"]);
  assert.deepEqual(bfBudget.tenantIds, [BF_ID]);
  const store = read("app/lib/glBudget/store.ts");
  const detail = read("app/api/gl/budgets/[id]/route.ts");
  assert.match(store, /glLoadScopeForBudget\(scope, budget\)/);
  assert.match(store, /loadGlPeriods\(year \|\| null, 2, owner\)/);
  assert.match(detail, /attachActuals\(scoped\.load, budget/);
});

test("combined statement load still unions layouts and budgets", function () {
  const load = read("app/lib/glStatementLoad.ts");
  assert.match(load, /resolveCombinedStatementLayout/);
  assert.match(load, /loadCombinedStatementBudget/);
  assert.match(load, /fanOutCashFlowStatements/);
  const banner = read("app/components/GlAlignBanner.tsx");
  assert.match(banner, /pathname === "\/gl-dash\/cash-flow"/);
});

test("combined cf layout GET is 200 with empty layouts, not 400", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const layout = await import("../api/gl/statements/layout/route");
  const combined = await layout.GET(req("/api/gl/statements/layout", "kind=cf"));
  assert.equal(combined.status, 200);
  const body = await combined.json();
  assert.equal(body.error, undefined);
  assert.equal(body.kind, "cf");
  assert.equal(body.active, null);
  assert.deepEqual(body.layouts, []);
  assert.equal(body.customer && body.customer.displayLabel, ALL_TENANTS_LABEL);
  const src = read("app/api/gl/statements/layout/route.ts");
  assert.match(src, /scoped\.load\.mode === "combined"/);
  assert.match(src, /layouts: \[\]/);
  const write = await layout.PUT(req("/api/gl/statements/layout", "kind=cf"));
  assert.equal(write.status, 400);
});

test("Wave 3 owns nte_glb IS-row dedupe and the tenant-scoped group join", function () {
  const glLib = read("app/lib/glLib.ts");
  const store = read("app/lib/glBudget/store.ts");
  assert.match(glLib, /dedupeGlBalanceRows/);
  assert.match(glLib, /SELECT DISTINCT ON \(TRIM\(tenant_id::text\), LOWER\(TRIM\(group_code\)\)\)/);
  assert.match(store, /SELECT DISTINCT ON \(TRIM\(tenant_id::text\), LOWER\(TRIM\(group_code\)\)\)/);
  assert.match(glLib, /TRIM\(g\.tenant_id\) = TRIM\(b\.tenant_id::text\)/);
  assert.match(store, /TRIM\(g\.tenant_id\) = TRIM\(b\.tenant_id::text\)/);
  assert.match(glLib, /ANY\(\$\{tags\}::text\[\]\)/);
  assert.match(store, /ANY\(\$\{tags\}::text\[\]\)/);
  assert.match(glLib, /ILIKE '%trial balance%'/);
  assert.match(store, /ILIKE '%trial balance%'/);
  assert.doesNotMatch(glLib, /DISTINCT ON \(TRIM\(b\.tenant_id/);
});

test("Saved-for / budgets customer uses the active tenant or combined label", function () {
  const cpg = glScopeCustomer(buildTenantScope({ tenants: [CPG], mode: "single" }));
  assert.equal(cpg.companyTag, "cpg");
  assert.equal(cpg.displayLabel, "CPG");
  const combined = glScopeCustomer(buildTenantScope({ tenants: [CPG, BF], mode: "combined" }));
  assert.equal(combined.displayLabel, ALL_TENANTS_LABEL);
  assert.equal(combined.companyTag, "");
  const layout = read("app/api/gl/statements/layout/route.ts");
  const budgets = read("app/api/gl/budgets/route.ts");
  assert.match(layout, /glScopeCustomer\(scoped\.scope\)/);
  assert.match(budgets, /glScopeCustomer\(scoped\.scope\)/);
  assert.doesNotMatch(layout, /customerFrom\(scoped\.tenant\)/);
});
