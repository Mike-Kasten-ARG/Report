/**
 * B12 review M10: combined Cash Flow route = sum of singles,
 * common as-of month (M1), missing/failed tenant banners (M2).
 */
import assert from "node:assert/strict";
import { after, afterEach, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";
import { fanOutCashFlowStatements } from "../../lib/glCashFlowCombined";
import type { GlPeriod } from "../../lib/glLib";
import { requireGlRead } from "../../lib/glScope";
import {
  catalogReportingPeriods,
  parseStatementPeriodQuery,
  resolveReportingPeriod,
  setResolveStatementPeriodForTests,
} from "../../lib/glStatement/periodAdapter";
import { loadStatementPackage } from "../../lib/glStatementLoad";
import { setTenantScopeReadersForTests } from "../../lib/tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const SUP_ID = "33333333-3333-3333-3333-333333333333";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };
const SUP = { id: SUP_ID, tag: "sup", name: "SUP" };

function period(
  partial: Partial<GlPeriod> & { glNum: string; groupCode: string; statement: "IS" | "BS" | "Other" }
): GlPeriod {
  return {
    glNum: partial.glNum,
    glDesc: partial.glDesc || partial.glNum,
    groupCode: partial.groupCode,
    groupDesc: partial.groupDesc || partial.groupCode,
    reports: partial.reports || "",
    statement: partial.statement,
    fiscalYear: partial.fiscalYear || "26",
    period: partial.period || 12,
    endDate: partial.endDate || "2026-12-31",
    endBal: partial.endBal == null ? 0 : partial.endBal,
    amount: partial.amount == null ? 0 : partial.amount,
  };
}

function cpgBooks() {
  return [
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", period: 9, endDate: "2026-09-30", amount: 20 }),
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 9, endDate: "2026-09-30", endBal: 120 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", period: 12, endDate: "2026-12-31", amount: 20 }),
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 12, endDate: "2026-12-31", endBal: 140 }),
  ];
}

function bfBooks() {
  return [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 50 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", period: 9, endDate: "2026-09-30", amount: 20 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 9, endDate: "2026-09-30", endBal: 70 }),
  ];
}

const books: Record<string, GlPeriod[]> = {
  [CPG_ID]: cpgBooks(),
  [BF_ID]: bfBooks(),
  [SUP_ID]: [],
};

const throwTenants: Record<string, boolean> = {};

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
    allowedTenantIds: [CPG_ID, BF_ID, SUP_ID],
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

afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  setResolveStatementPeriodForTests(null);
  books[CPG_ID] = cpgBooks();
  books[BF_ID] = bfBooks();
  books[SUP_ID] = [];
  Object.keys(throwTenants).forEach(function (id) {
    delete throwTenants[id];
  });
});

after(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  setResolveStatementPeriodForTests(null);
});

function installPeriodHook() {
  setResolveStatementPeriodForTests(async function (request, load) {
    const id = load.primaryId;
    if (throwTenants[id]) throw new Error("tenant down");
    const periods = (books[id] || []).slice();
    const query = parseStatementPeriodQuery(request);
    const catalog = catalogReportingPeriods(periods);
    const period = resolveReportingPeriod(catalog, query, { periods: periods });
    return {
      query: query,
      catalog: catalog,
      period: period,
      periods: periods,
    };
  });
}

function julyFyBooks() {
  return [
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 12, endDate: "2026-06-30", endBal: 80 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "27", period: 1, endDate: "2026-07-31", amount: 10 }),
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "27", period: 1, endDate: "2026-07-31", endBal: 90 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "27", period: 7, endDate: "2027-01-31", amount: 110 }),
    period({ glNum: "11100000", groupCode: "B CASH", statement: "BS", fiscalYear: "27", period: 7, endDate: "2027-01-31", endBal: 200 }),
  ];
}

function priorYearOnlyBooks() {
  return [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 50 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "25", period: 12, endDate: "2025-12-31", amount: 5 }),
  ];
}

test("cash-flow GET without a month returns a to-date as-of label", async function () {
  installReaders([CPG]);
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "cpg", allowedTenantIds: [CPG_ID] }) };
  });
  const route = await import("./cash-flow/route");
  const singleRes = await route.GET(req("/api/gl/cash-flow", "year=2026&tenant=cpg"));
  assert.equal(singleRes.status, 200);
  const single = await singleRes.json();
  assert.match(String(single.asOfLabel || ""), /\(to date\)/);
  assert.match(String((single.comparisons && single.comparisons.legend) || ""), /\(to date\)/);

  installReaders([CPG, BF]);
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const combinedRes = await route.GET(req("/api/gl/cash-flow", "year=2026"));
  assert.equal(combinedRes.status, 200);
  const combined = await combinedRes.json();
  assert.equal(combined.combined, true);
  assert.match(String(combined.asOfLabel || ""), /\(to date\)/);
  assert.match(String((combined.comparisons && combined.comparisons.legend) || ""), /\(to date\)/);
});

test("combined cash-flow GET begin/end cash equals the sum of CPG and BF singles", async function () {
  installReaders();
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./cash-flow/route");
  const combinedRes = await route.GET(req("/api/gl/cash-flow", "year=2026&month=9"));
  assert.equal(combinedRes.status, 200);
  const combined = await combinedRes.json();
  assert.equal(combined.combined, true);
  assert.equal(combined.glAlignBanner, null);
  assert.ok(combined.beginCash !== 0);
  assert.ok(combined.endCash !== 0);

  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "cpg", allowedTenantIds: [CPG_ID] }) };
  });
  installReaders([CPG]);
  const cpgRes = await route.GET(req("/api/gl/cash-flow", "year=2026&month=9&tenant=cpg"));
  const cpg = await cpgRes.json();

  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "bf", tenantId: BF_ID, tenantCompanyTag: "bf", allowedTenantIds: [BF_ID] }) };
  });
  installReaders([BF]);
  const bfRes = await route.GET(req("/api/gl/cash-flow", "year=2026&month=9&tenant=bf"));
  const bf = await bfRes.json();

  assert.equal(combined.beginCash, cpg.beginCash + bf.beginCash);
  assert.equal(combined.endCash, cpg.endCash + bf.endCash);
});

test("combined cash-flow aligns mismatched months to the earliest common latest", async function () {
  installReaders();
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./cash-flow/route");
  const res = await route.GET(req("/api/gl/cash-flow", "year=2026&month=12"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.asOf, "2026-09");
  assert.match(String(body.monthAlignBanner || ""), /Combined uses 2026-09/);
  assert.equal(body.beginCash, 150);
  assert.equal(body.endCash, 190);
});

test("combined cash-flow names a missing tenant instead of dropping it silently", async function () {
  installReaders([CPG, BF, SUP]);
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./cash-flow/route");
  const res = await route.GET(req("/api/gl/cash-flow", "year=2026&month=12"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.ok(body.missingTenants && body.missingTenants.indexOf("sup") >= 0);
  assert.match(String(body.partialBanner || ""), /No cash flow data: SUP/);
  assert.equal(body.beginCash, 150);
  assert.equal(body.endCash, 190);
});

test("combined cash-flow names a failed tenant via allSettled", async function () {
  installReaders([CPG, BF]);
  throwTenants[BF_ID] = true;
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./cash-flow/route");
  const res = await route.GET(req("/api/gl/cash-flow", "year=2026&month=12"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.ok(body.failedTenants && body.failedTenants.indexOf("bf") >= 0);
  assert.match(String(body.partialBanner || ""), /Failed to load: BF/);
  assert.equal(body.beginCash, 100);
  assert.equal(body.endCash, 140);
});

test("fiscal year/month converts to calendar before cash flow (FY starts July)", async function () {
  books[CPG_ID] = julyFyBooks();
  installReaders([CPG]);
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session({ tenantSelection: "cpg", allowedTenantIds: [CPG_ID] }) };
  });
  const route = await import("./cash-flow/route");
  const res = await route.GET(req("/api/gl/cash-flow", "year=2027&month=1&tenant=cpg"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.asOf, "2026-07");
  assert.equal(body.year, 2026);
  assert.equal(body.endCash, 90);
  assert.notEqual(body.asOf, "2027-01");
  assert.notEqual(body.endCash, 200);
  books[CPG_ID] = cpgBooks();
});

test("combined cash-flow uses each tenant's own converted period", async function () {
  books[CPG_ID] = julyFyBooks();
  books[BF_ID] = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 12, endDate: "2026-06-30", endBal: 40 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "27", period: 1, endDate: "2026-07-31", amount: 15 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "27", period: 1, endDate: "2026-07-31", endBal: 55 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "27", period: 7, endDate: "2027-01-31", amount: 245 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "27", period: 7, endDate: "2027-01-31", endBal: 300 }),
  ];
  installReaders([CPG, BF]);
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./cash-flow/route");
  const res = await route.GET(req("/api/gl/cash-flow", "year=2027&month=1"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.asOf, "2026-07");
  assert.equal(body.endCash, 145);
  assert.notEqual(body.asOf, "2027-01");
  assert.notEqual(body.endCash, 500);
});

test("a tenant with no current-year rows is missing and does not pull combined back a year", async function () {
  books[BF_ID] = priorYearOnlyBooks();
  installReaders();
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./cash-flow/route");
  const res = await route.GET(req("/api/gl/cash-flow", "year=2026&month=12"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(String(body.asOf).slice(0, 4), "2026");
  assert.ok(body.missingTenants && body.missingTenants.indexOf("bf") >= 0);
  assert.match(String(body.partialBanner || ""), /No cash flow data: BF/);
  assert.equal(body.beginCash, 100);
  assert.equal(body.endCash, 140);
  books[BF_ID] = bfBooks();
});

test("every tenant failing returns 500 with a partial banner, not 404", async function () {
  installReaders();
  throwTenants[CPG_ID] = true;
  throwTenants[BF_ID] = true;
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const route = await import("./cash-flow/route");
  const res = await route.GET(req("/api/gl/cash-flow", "year=2026&month=12"));
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.notEqual(body.error, "No GL periods available for a cash flow statement.");
  assert.match(String(body.partialBanner || body.error || ""), /Failed to load/);
  assert.ok(body.failedTenants && body.failedTenants.indexOf("cpg") >= 0);
  assert.ok(body.failedTenants && body.failedTenants.indexOf("bf") >= 0);
});

test("PDF package cash flow equals the combined cash-flow route", async function () {
  installReaders();
  installPeriodHook();
  setSessionAuthForTests(async function () {
    return { user: session() };
  });
  const request = req("/api/gl/cash-flow", "year=2026&month=9");
  const route = await import("./cash-flow/route");
  const combinedRes = await route.GET(request);
  const combined = await combinedRes.json();
  const scoped = await requireGlRead(request);
  assert.equal(scoped.ok, true);
  if (!scoped.ok) return;
  const pack = await loadStatementPackage({ request: request, load: scoped.load });
  assert.ok(pack.cashFlow);
  assert.equal(pack.cashFlow && pack.cashFlow.beginCash, combined.beginCash);
  assert.equal(pack.cashFlow && pack.cashFlow.endCash, combined.endCash);
  assert.equal(pack.cashFlow && pack.cashFlow.operating, combined.operating);
  assert.equal(pack.cashFlow && pack.cashFlow.asOf, combined.asOf);
});

test("fan-out allSettled keeps the successful tenant when one load rejects", async function () {
  const fan = await fanOutCashFlowStatements({
    load: {
      tenantTags: ["cpg", "bf"],
      tenantIds: [CPG_ID, BF_ID],
      cacheKey: "all",
      mode: "combined",
      primaryId: CPG_ID,
      primaryTag: "cpg",
    },
    year: 2026,
    month: 12,
    loadPeriods: async function (slice) {
      if (slice.primaryId === BF_ID) throw new Error("bf down");
      return cpgBooks();
    },
  });
  assert.equal(fan.parts.length, 1);
  assert.deepEqual(fan.failedTenants, ["bf"]);
  assert.match(String(fan.partialBanner), /Failed to load: BF/);
});
