/**
 * Route-level: Ask Mike pipeline answers must quote the same figures as
 * GET /api/crm/opportunities/dash for admin, rep-locked, and All.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import type { CrmBookScope } from "../auth/crmRoles";
import { salesmanKeysMatch } from "../auth/crmRoles";
import { formatCrmMoney } from "../crm/opportunityModel";
import type { CrmOpportunity } from "../crm/opportunityModel";
import type { TenantScope } from "../tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const NOW = new Date("2026-10-20T16:00:00.000Z");
const ADMIN: CrmBookScope = { role: "master", salesmanKeys: null, customerNums: null };
const REP: CrmBookScope = { role: "salesperson", salesmanKeys: ["CT"], customerNums: ["1001"] };

type SessionKind = "admin" | "rep" | "all";
let sessionKind: SessionKind = "admin";

function opp(
  partial: Partial<CrmOpportunity> & Pick<CrmOpportunity, "id" | "name" | "stage">
): CrmOpportunity {
  return {
    nteCustomerId: "",
    accountName: "",
    accountHref: null,
    contactId: "",
    stageRaw: partial.stage,
    amount: null,
    closeDate: "",
    probability: null,
    owner: "",
    notes: "",
    lostReason: "",
    nextAction: "",
    nextActionDue: "",
    quoteCount: 0,
    createdAt: "",
    updatedAt: "",
    ...partial,
  };
}

const DEALS: Record<string, CrmOpportunity[]> = {
  [CPG_ID]: [
    opp({
      id: "c1",
      name: "CPG Pump",
      stage: "Quote",
      amount: 200000,
      owner: "CT",
      nteCustomerId: "1001",
      closeDate: "2026-11-01",
    }),
    opp({
      id: "c2",
      name: "CPG Lead",
      stage: "Lead",
      amount: 46400,
      owner: "H",
      nteCustomerId: "2002",
      createdAt: "2026-09-01",
    }),
  ],
  [BF_ID]: [
    opp({
      id: "b1",
      name: "BF Filter",
      stage: "Quote",
      amount: 80000,
      owner: "18",
      closeDate: "2026-11-15",
    }),
  ],
};

function filterDeals(tenantId: string, book: CrmBookScope) {
  const rows = (DEALS[tenantId] || []).slice();
  if (book.salesmanKeys == null && book.customerNums == null) return rows;
  return rows.filter(function (row) {
    if (book.salesmanKeys && salesmanKeysMatch(row.owner, book.salesmanKeys)) return true;
    if (book.customerNums && book.customerNums.indexOf(String(row.nteCustomerId || "")) >= 0) return true;
    return false;
  });
}

function tenantScope(kind: SessionKind): TenantScope {
  const tenants =
    kind === "all"
      ? [
          { id: CPG_ID, tag: "cpg", name: "CPG" },
          { id: BF_ID, tag: "bf", name: "BF" },
        ]
      : [{ id: CPG_ID, tag: "cpg", name: "CPG" }];
  const tags = tenants.map(function (row) {
    return row.tag;
  });
  const salesmanByTenant: Record<string, string[] | null> = {};
  for (let i = 0; i < tags.length; i++) salesmanByTenant[tags[i]] = null;
  return {
    mode: tenants.length > 1 ? "combined" : "single",
    tenants: tenants,
    tenantIds: tenants.map(function (row) {
      return row.id;
    }),
    tenantTags: tags,
    salesmanByTenant: salesmanByTenant,
    demo: false,
    cacheKey: tags.join(","),
    primary: tenants[0],
  };
}

function bookFor(kind: SessionKind): CrmBookScope {
  return kind === "rep" ? REP : ADMIN;
}

mock.module(new URL("../crm/opportunities.ts", import.meta.url).href, {
  namedExports: {
    listCrmOpportunities: async function (opts: { tenantId: string; scope?: CrmBookScope | null }) {
      const book = opts.scope || bookFor(sessionKind);
      const opportunities = filterDeals(opts.tenantId, book);
      return {
        opportunities: opportunities,
        pipeline: { totals: { count: opportunities.length, amount: 0 } },
        source: { env: "CRM_DATABASE_URL" },
      };
    },
    listCrmQuotes: async function () {
      return { quotes: [], source: { summary: {} } };
    },
  },
});

mock.module(new URL("../crm/accountsAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCrmAccountsApi: async function () {
      return {
        ok: true,
        tenantId: CPG_ID,
        userId: "u1",
        username: sessionKind === "rep" ? "ct" : "admin",
        isMaster: sessionKind !== "rep",
        scope: bookFor(sessionKind),
      };
    },
    resolveSessionCrmScope: async function () {
      return bookFor(sessionKind);
    },
    crmScopePayload: function (scope: CrmBookScope) {
      return scope;
    },
  },
});

mock.module(new URL("../demo/session.ts", import.meta.url).href, {
  namedExports: {
    sessionDemoEnabled: async function () {
      return false;
    },
    demoJson: function (data: unknown, init?: ResponseInit) {
      return Response.json(data, init);
    },
    demoPayload: async function (data: unknown) {
      return data;
    },
  },
});

let GET: () => Promise<Response>;
let loadOpenOpportunitiesDash: (typeof import("./crm/opportunitiesDashLoad"))["loadOpenOpportunitiesDash"];
let buildOpenOpportunitiesDash: (typeof import("./crm/opportunitiesDash"))["buildOpenOpportunitiesDash"];
let runAskQuestion: (typeof import("./ask/run"))["runAskQuestion"];
let setAskCrmPipelineLoadersForTests: (typeof import("./ask/crmPipelineLoad"))["setAskCrmPipelineLoadersForTests"];

before(async function () {
  GET = (await import("../../api/crm/opportunities/dash/route.ts")).GET;
  loadOpenOpportunitiesDash = (await import("../crm/opportunitiesDashLoad.ts")).loadOpenOpportunitiesDash;
  buildOpenOpportunitiesDash = (await import("../crm/opportunitiesDash.ts")).buildOpenOpportunitiesDash;
  runAskQuestion = (await import("./run.ts")).runAskQuestion;
  setAskCrmPipelineLoadersForTests = (await import("./crmPipelineLoad.ts")).setAskCrmPipelineLoadersForTests;
});

afterEach(function () {
  sessionKind = "admin";
  setAskCrmPipelineLoadersForTests(null);
});

async function dashApiJson() {
  const res = await GET();
  assert.equal(res.status, 200);
  return res.json() as Promise<{ dash: ReturnType<typeof buildOpenOpportunitiesDash> }>;
}

async function askPipeline(kind: SessionKind, question = "What is my open pipeline?") {
  sessionKind = kind;
  const result = await runAskQuestion({
    request: new Request("https://local.invalid/api/ask"),
    companyTag: kind === "all" ? null : "cpg",
    tenantScope: tenantScope(kind),
    sessionTenant: {
      userId: "u1",
      username: kind === "rep" ? "ct" : "admin",
      isMaster: kind !== "rep",
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: kind === "all" ? "all" : CPG_ID,
      allowedTenantIds: kind === "all" ? [CPG_ID, BF_ID] : [CPG_ID],
      allowedTabs: null,
      allowedProducts: ["bi", "crm"],
      productsByTenant: {
        [CPG_ID]: ["bi", "crm"],
        [BF_ID]: ["bi", "crm"],
      },
      userType: kind === "rep" ? "salesman" : "tenant_admin",
      slsmanCodes: kind === "rep" ? ["CT"] : [],
      salesmanScope: { mode: kind === "rep" ? "forced" : "unrestricted", codes: kind === "rep" ? ["CT"] : [] },
    },
    question: question,
    isMaster: kind !== "rep",
    tenantId: kind === "all" ? "" : CPG_ID,
  });
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error(result.error);
  return result;
}

test("admin Ask Mike open pipeline matches dashboard API figures", async function () {
  sessionKind = "admin";
  const api = await dashApiJson();
  const ask = await askPipeline("admin");
  assert.equal(ask.tools.indexOf("get_crm_open_opps_dash") >= 0, true);
  assert.ok(ask.answer.indexOf(formatCrmMoney(api.dash.totalOpen.amount)) >= 0);
  assert.ok(ask.answer.indexOf(formatCrmMoney(api.dash.weightedPipeline.amount)) >= 0);
  assert.ok(ask.answer.indexOf("CPG Pump") >= 0);
  assert.ok(ask.answer.indexOf("CPG Lead") >= 0);
  assert.doesNotMatch(ask.answer, /I do not have a complete answer/);
});

test("rep-locked Ask Mike open pipeline matches that user's dashboard API figures", async function () {
  sessionKind = "rep";
  const api = await dashApiJson();
  const adminApi = buildOpenOpportunitiesDash(filterDeals(CPG_ID, ADMIN), NOW);
  assert.ok(api.dash.totalOpen.amount < adminApi.totalOpen.amount);
  const ask = await askPipeline("rep");
  assert.ok(ask.answer.indexOf(formatCrmMoney(api.dash.totalOpen.amount)) >= 0);
  assert.ok(ask.answer.indexOf(formatCrmMoney(api.dash.weightedPipeline.amount)) >= 0);
  assert.ok(ask.answer.indexOf("CPG Pump") >= 0);
  assert.equal(ask.answer.indexOf("CPG Lead"), -1);
});

test("All scope Ask Mike pipeline equals the sum of each tenant's dashboard API load", async function () {
  sessionKind = "all";
  const cpg = await loadOpenOpportunitiesDash({ tenantId: CPG_ID, scope: ADMIN, now: NOW });
  const bf = await loadOpenOpportunitiesDash({ tenantId: BF_ID, scope: ADMIN, now: NOW });
  const ask = await askPipeline("all");
  const open = cpg.dash.totalOpen.amount + bf.dash.totalOpen.amount;
  const weighted = Math.round((cpg.dash.weightedPipeline.amount + bf.dash.weightedPipeline.amount) * 100) / 100;
  assert.ok(ask.answer.indexOf(formatCrmMoney(open)) >= 0);
  assert.ok(ask.answer.indexOf(formatCrmMoney(weighted)) >= 0);
  assert.ok(ask.answer.indexOf("CPG") >= 0);
  assert.ok(ask.answer.indexOf("BF") >= 0);
  assert.doesNotMatch(ask.answer, /I do not have a complete answer/);
});

test("sales / order / quote questions do not hijack the CRM pipeline short-circuit", async function () {
  sessionKind = "admin";
  const result = await runAskQuestion({
    request: new Request("https://local.invalid/api/ask"),
    companyTag: "cpg",
    tenantScope: tenantScope("admin"),
    sessionTenant: {
      userId: "u1",
      username: "admin",
      isMaster: true,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
      allowedTabs: null,
      allowedProducts: ["bi", "crm"],
      productsByTenant: { [CPG_ID]: ["bi", "crm"] },
      userType: "tenant_admin",
      slsmanCodes: [],
      salesmanScope: { mode: "unrestricted", codes: [] },
    },
    question: "What are sales by rep?",
    isMaster: true,
    tenantId: CPG_ID,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 503);
});

test("Ask refuses CRM pipeline when the user does not have the CRM product", async function () {
  sessionKind = "rep";
  const result = await runAskQuestion({
    request: new Request("https://local.invalid/api/ask"),
    companyTag: "cpg",
    tenantScope: tenantScope("rep"),
    sessionTenant: {
      userId: "u1",
      username: "ct",
      isMaster: false,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      productsByTenant: { [CPG_ID]: ["bi"] },
      userType: "salesman",
      slsmanCodes: ["CT"],
      salesmanScope: { mode: "forced", codes: ["CT"] },
    },
    question: "What is my open pipeline?",
    isMaster: false,
    tenantId: CPG_ID,
  });
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error(result.error);
  assert.match(result.answer, /CRM is not available/);
  assert.equal(result.answer.indexOf("CPG Pump"), -1);
});

test("pipeline breakdown and overdue-follow-up questions stay on CRM dash figures", async function () {
  sessionKind = "admin";
  const api = await dashApiJson();
  const byOwner = await askPipeline("admin", "Break down the pipeline by owner");
  assert.ok(byOwner.answer.indexOf(formatCrmMoney(api.dash.byOwner[0].amount)) >= 0);
  const byStage = await askPipeline("admin", "Pipeline breakdown by stage");
  assert.ok(byStage.answer.indexOf(formatCrmMoney(api.dash.openByStage.Quote.amount)) >= 0);
  const top = await askPipeline("admin", "What are the top deals on the open pipeline?");
  assert.ok(top.answer.indexOf("CPG Pump") >= 0);
  const follow = await askPipeline("admin", "Which overdue follow-ups are on my pipeline?");
  const overdue = api.dash.aging.filter(function (row) {
    return row.id === "overdue";
  })[0];
  assert.ok(follow.answer.indexOf(formatCrmMoney(overdue.amount)) >= 0);
});
