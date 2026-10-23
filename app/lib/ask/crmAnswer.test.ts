import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { suggestAskTools } from "../askEval";
import type { CrmBookScope } from "../auth/crmRoles";
import { salesmanKeysMatch } from "../auth/crmRoles";
import { buildOpenOpportunitiesDash } from "../crm/opportunitiesDash";
import { mergeOpenOpportunityRows } from "../crm/opportunitiesDash";
import { formatCrmMoney } from "../crm/opportunityModel";
import type { CrmOpportunity } from "../crm/opportunityModel";
import { CRM_YB_TENANT_ID } from "../crm/accountsRoutes";
import type { SessionTenant } from "../auth/sessionTenant";
import type { TenantScope } from "../tenant-scope";
import { applyAskSalesFinalAnswer } from "./salesAnswer";
import { crmPipelineIntent, isAskCrmPipelineQuestion, renderAskCrmPipeline } from "./crmAnswer";
import { loadAskCrmPipeline, setAskCrmPipelineLoadersForTests } from "./crmPipelineLoad";

const CPG = { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" };
const BF = { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" };
const NOW = new Date("2026-10-20T16:00:00.000Z");

const ADMIN: CrmBookScope = { role: "master", salesmanKeys: null, customerNums: null };
const REP: CrmBookScope = { role: "salesperson", salesmanKeys: ["CT"], customerNums: ["1001"] };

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

const CPG_DEALS: CrmOpportunity[] = [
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
  opp({
    id: "c3",
    name: "Won already",
    stage: "Won",
    amount: 9000,
    owner: "CT",
    closeDate: "2026-10-02",
  }),
];

const BF_DEALS: CrmOpportunity[] = [
  opp({
    id: "b1",
    name: "BF Filter",
    stage: "Quote",
    amount: 80000,
    owner: "18",
    closeDate: "2026-09-01",
  }),
];

function dealsFor(tenantId: string, scope?: CrmBookScope | null) {
  const rows = tenantId === BF.id ? BF_DEALS.slice() : CPG_DEALS.slice();
  if (!scope || (scope.salesmanKeys == null && scope.customerNums == null)) return rows;
  return rows.filter(function (row) {
    if (scope.salesmanKeys && salesmanKeysMatch(row.owner, scope.salesmanKeys)) return true;
    if (scope.customerNums) {
      const nums = scope.customerNums;
      const needle = String(row.nteCustomerId || "").trim();
      for (let i = 0; i < nums.length; i++) {
        if (String(nums[i]) === needle) return true;
      }
    }
    return false;
  });
}

function scope(mode: "single" | "combined", tags: string[]): TenantScope {
  const tenants = tags.map(function (tag) {
    return tag === "bf" ? BF : CPG;
  });
  const salesmanByTenant: Record<string, string[] | null> = {};
  for (let i = 0; i < tags.length; i++) salesmanByTenant[tags[i]] = null;
  return {
    mode: mode,
    tenants: tenants,
    tenantIds: tenants.map(function (row) {
      return row.id;
    }),
    tenantTags: tags.slice(),
    salesmanByTenant: salesmanByTenant,
    demo: false,
    cacheKey: tags.join(","),
    primary: tenants[0],
  };
}

function sessionUser(partial: Partial<SessionTenant> & Pick<SessionTenant, "allowedProducts">): SessionTenant {
  const products = partial.allowedProducts;
  return {
    userId: "u1",
    username: "ct",
    isMaster: false,
    tenantId: CPG.id,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: CPG.id,
    allowedTenantIds: [CPG.id],
    allowedTabs: null,
    productsByTenant: { [CPG.id]: products || ["bi"] },
    userType: "salesman",
    slsmanCodes: ["CT"],
    salesmanScope: { mode: "forced", userType: "salesman", assignedCodes: ["CT"] },
    ...partial,
    allowedProducts: products,
  };
}

function dashApiOutput(tenantId: string, book: CrmBookScope, now = NOW) {
  return buildOpenOpportunitiesDash(dealsFor(tenantId, book), now);
}

function assertAnswerMatchesDash(
  answer: string,
  dash: ReturnType<typeof buildOpenOpportunitiesDash>,
  extras?: { exclusions?: string[] }
) {
  assert.doesNotMatch(answer, /I do not have a complete answer from the dashboards/);
  assert.ok(answer.indexOf(formatCrmMoney(dash.totalOpen.amount)) >= 0, "open $ " + dash.totalOpen.amount);
  assert.ok(
    answer.indexOf(formatCrmMoney(dash.weightedPipeline.amount)) >= 0,
    "weighted $ " + dash.weightedPipeline.amount
  );
  assert.ok(answer.indexOf(String(dash.totalOpen.count)) >= 0, "open count");
  const exclusions = extras && extras.exclusions ? extras.exclusions : [];
  for (let i = 0; i < exclusions.length; i++) {
    assert.ok(answer.indexOf(exclusions[i]) >= 0, exclusions[i]);
  }
}

afterEach(function () {
  setAskCrmPipelineLoadersForTests(null);
});

test("pipeline intents are table-driven against the probe and stay off BI questions", function () {
  const rows: Array<[string, ReturnType<typeof crmPipelineIntent>]> = [
    ["What's my sales pipeline?", "open"],
    ["How big is the pipeline?", "open"],
    ["Show me open opportunities", "open"],
    ["What deals are in Quote stage?", "by_stage"],
    ["Pipeline by rep", "by_owner"],
    ["Deals by owner", "by_owner"],
    ["Which opportunities are overdue for follow-up?", "overdue_followups"],
    ["Biggest deals this quarter", "top_deals"],
    ["How much weighted pipeline does CT have?", "weighted"],
    ["What's in the CRM pipeline for CPG?", "open"],
    ["Show my opportunities by stage", "by_stage"],
    ["Top 5 opportunities", "top_deals"],
    ["Sales by customer this month", null],
    ["Who owes us money? AR over 90", null],
    ["Backorders by rep", null],
    ["What's the order backlog?", null],
    ["Open quotes by customer", null],
    ["Margin pipeline for Q4", null],
    ["Top customers by revenue", null],
    ["Which customers are overdue?", null],
    ["Pipeline of purchase orders", null],
    ["Deal of the day pricing on SKU 123", null],
    ["Revenue by stage of production", null],
    ["Who is the owner of account 1001?", null],
    ["How many deals are open?", "open"],
    ["Pipeline breakdown for Tim", "by_owner"],
    ["Show the deal list sorted by size", "top_deals"],
    ["Largest opportunities by rep", "by_owner"],
    ["Sales pipeline by stage", "by_stage"],
    ["How do I add a deal in the CRM?", null],
    ["What is a sales pipeline?", null],
    ["Explain what weighted pipeline means", null],
    ["Did we close the Acme deal?", null],
    ["Total sales pipeline vs last year sales", null],
    ["Which CRM accounts haven't ordered in 90 days?", null],
    ["Log a call on the CPG Pump deal", null],
    ["Sales by rep in the pipeline report", null],
    ["What is my open pipeline?", "open"],
    ["What is our weighted pipeline?", "weighted"],
    ["Break down the pipeline by owner", "by_owner"],
    ["Pipeline breakdown by stage", "by_stage"],
    ["Which overdue follow-ups are on my pipeline?", "overdue_followups"],
    ["What are the top deals on the open pipeline?", "top_deals"],
    ["What is on the open opportunities dash — open $, weighted pipeline, aging, and conversion?", "weighted"],
    ["What did we sell YTD?", null],
    ["What are collections overdue follow-ups on the calendar?", null],
    ["What are sales by rep?", null],
    ["Show margin by rep this year", null],
    ["Gross profit by rep", null],
    ["Show invoices by owner", null],
    ["AR aging by rep", null],
    ["Open orders by rep", null],
    ["What's in the open order pipeline?", null],
    ["What is the pipeline of open quotes?", null],
    ["Who are the top opportunities to upsell?", null],
  ];
  for (let i = 0; i < rows.length; i++) {
    const q = rows[i][0];
    const intent = rows[i][1];
    assert.equal(crmPipelineIntent(q), intent, q);
    assert.equal(isAskCrmPipelineQuestion(q), intent != null, q);
    const tools = suggestAskTools(q);
    if (intent) {
      assert.ok(tools.indexOf("get_crm_open_opps_dash") >= 0, q + " → " + tools.join(","));
      assert.equal(tools.indexOf("get_executive_overview"), -1, q);
      assert.equal(tools.indexOf("get_sales"), -1, q);
    } else {
      assert.equal(tools.indexOf("get_crm_open_opps_dash"), -1, q + " → " + tools.join(","));
    }
  }
});

test("admin / rep-locked / All answers use the same figures as the dashboard API load", async function () {
  const loadDash = async function (opts: { tenantId: string; scope?: CrmBookScope | null; now?: Date }) {
    const opportunities = dealsFor(opts.tenantId, opts.scope || ADMIN);
    return {
      dash: buildOpenOpportunitiesDash(opportunities, opts.now || NOW),
      opportunities: opportunities,
      source: { env: "test" },
    };
  };
  setAskCrmPipelineLoadersForTests({
    loadDash: loadDash,
    listFollowUps: async function () {
      return {
        asOf: "2026-10-20",
        timezone: "America/New_York",
        due: "overdue",
        followUps: [],
        overdue: [],
        dueToday: [],
        upcoming: [],
      };
    },
    resolveBook: async function (opts) {
      return opts.tenantId === CPG.id ? ADMIN : ADMIN;
    },
    narrowCrmScope: async function (_session, tenantScope) {
      return { scope: tenantScope, excluded: [] };
    },
  });

  const adminDash = dashApiOutput(CPG.id, ADMIN);
  const adminLoaded = await loadAskCrmPipeline({
    tenantScope: scope("single", ["cpg"]),
    tenantId: CPG.id,
    companyTag: "cpg",
    crmScope: ADMIN,
    isMaster: true,
    now: NOW,
    loaders: {},
  });
  assert.equal(adminLoaded.ok, true);
  if (!adminLoaded.ok) return;
  assert.equal(adminLoaded.book.dash.totalOpen.amount, adminDash.totalOpen.amount);
  assert.equal(adminLoaded.book.dash.weightedPipeline.amount, adminDash.weightedPipeline.amount);
  const adminAnswer = renderAskCrmPipeline("What is my open pipeline?", adminLoaded.book);
  assertAnswerMatchesDash(adminAnswer, adminDash);
  assert.ok(adminAnswer.indexOf("CPG Pump") >= 0);
  assert.ok(adminAnswer.indexOf("CPG Lead") >= 0);

  const repDash = dashApiOutput(CPG.id, REP);
  const repLoaded = await loadAskCrmPipeline({
    tenantScope: scope("single", ["cpg"]),
    tenantId: CPG.id,
    companyTag: "cpg",
    crmScope: REP,
    sessionTenant: sessionUser({ allowedProducts: ["bi", "crm"] }),
    now: NOW,
  });
  assert.equal(repLoaded.ok, true);
  if (!repLoaded.ok) return;
  assert.equal(repLoaded.book.dash.totalOpen.amount, repDash.totalOpen.amount);
  assert.equal(repLoaded.book.dash.weightedPipeline.amount, repDash.weightedPipeline.amount);
  assert.ok(repDash.totalOpen.amount < adminDash.totalOpen.amount);
  const repAnswer = renderAskCrmPipeline("What is my open pipeline?", repLoaded.book);
  assertAnswerMatchesDash(repAnswer, repDash);
  assert.ok(repAnswer.indexOf("CPG Pump") >= 0);
  assert.equal(repAnswer.indexOf("CPG Lead"), -1);

  const cpgDash = dashApiOutput(CPG.id, ADMIN);
  const bfDash = dashApiOutput(BF.id, ADMIN);
  const allMerged = mergeOpenOpportunityRows(
    [
      { tenantLabel: "CPG", opportunities: dealsFor(CPG.id, ADMIN) },
      { tenantLabel: "BF", opportunities: dealsFor(BF.id, ADMIN) },
    ],
    NOW
  );
  assert.equal(allMerged.totalOpen.amount, cpgDash.totalOpen.amount + bfDash.totalOpen.amount);
  assert.equal(
    allMerged.weightedPipeline.amount,
    Math.round((cpgDash.weightedPipeline.amount + bfDash.weightedPipeline.amount) * 100) / 100
  );
  const allLoaded = await loadAskCrmPipeline({
    tenantScope: scope("combined", ["cpg", "bf"]),
    isMaster: true,
    now: NOW,
    loaders: {
      resolveBook: async function () {
        return ADMIN;
      },
    },
  });
  assert.equal(allLoaded.ok, true);
  if (!allLoaded.ok) return;
  assert.equal(allLoaded.book.dash.totalOpen.amount, allMerged.totalOpen.amount);
  assert.equal(allLoaded.book.dash.weightedPipeline.amount, allMerged.weightedPipeline.amount);
  const allAnswer = renderAskCrmPipeline("What is my open pipeline?", allLoaded.book);
  assertAnswerMatchesDash(allAnswer, allMerged);
  assert.ok(allAnswer.indexOf("CPG") >= 0);
  assert.ok(allAnswer.indexOf("BF") >= 0);
  assert.equal(allAnswer.indexOf("SUP"), -1);
});

test("CRM-off tenants are excluded with a note and never leak deals", async function () {
  setAskCrmPipelineLoadersForTests({
    loadDash: async function (opts) {
      const opportunities = dealsFor(opts.tenantId, ADMIN);
      return {
        dash: buildOpenOpportunitiesDash(opportunities, NOW),
        opportunities: opportunities,
        source: { env: "test" },
      };
    },
    listFollowUps: async function () {
      return {
        asOf: "2026-10-20",
        timezone: "America/New_York",
        due: "overdue",
        followUps: [],
        overdue: [],
        dueToday: [],
        upcoming: [],
      };
    },
    resolveBook: async function () {
      return ADMIN;
    },
    narrowCrmScope: async function (_session, tenantScope) {
      const kept = tenantScope.tenants.filter(function (row) {
        return row.tag !== "bf";
      });
      return {
        scope: scope("single", ["cpg"]),
        excluded: kept.length
          ? [
              {
                id: BF.id,
                tag: "bf",
                name: "BF",
                productId: "crm",
                productLabel: "CRM",
              },
            ]
          : [],
      };
    },
  });
  const loaded = await loadAskCrmPipeline({
    tenantScope: scope("combined", ["cpg", "bf"]),
    isMaster: true,
    now: NOW,
  });
  assert.equal(loaded.ok, true);
  if (!loaded.ok) return;
  const cpgDash = dashApiOutput(CPG.id, ADMIN);
  assert.equal(loaded.book.dash.totalOpen.amount, cpgDash.totalOpen.amount);
  assert.equal(loaded.book.dash.openOpportunities.some(function (row) {
    return row.id === "b1";
  }), false);
  const answer = renderAskCrmPipeline("What is my open pipeline?", loaded.book);
  assertAnswerMatchesDash(answer, cpgDash, { exclusions: ["BF excluded: no CRM access"] });
});

test("Ask requires the same per-user CRM product as /dash", async function () {
  const seen: string[] = [];
  setAskCrmPipelineLoadersForTests({
    loadDash: async function (opts) {
      seen.push(opts.tenantId);
      return {
        dash: buildOpenOpportunitiesDash(dealsFor(opts.tenantId, ADMIN), NOW),
        opportunities: dealsFor(opts.tenantId, ADMIN),
        source: { env: "test" },
      };
    },
    listFollowUps: async function () {
      return {
        asOf: "2026-10-20",
        timezone: "America/New_York",
        due: "overdue",
        followUps: [],
        overdue: [],
        dueToday: [],
        upcoming: [],
      };
    },
    resolveBook: async function () {
      return ADMIN;
    },
    narrowCrmScope: async function (_session, tenantScope) {
      return { scope: tenantScope, excluded: [] };
    },
  });
  const denied = await loadAskCrmPipeline({
    tenantScope: scope("single", ["cpg"]),
    sessionTenant: sessionUser({ allowedProducts: ["bi"] }),
    now: NOW,
  });
  assert.equal(denied.ok, false);
  if (denied.ok) return;
  assert.match(denied.error, /CRM is not available/);
  assert.equal(seen.length, 0);

  const noSession = await loadAskCrmPipeline({
    tenantScope: scope("single", ["cpg"]),
    tenantId: CPG.id,
    companyTag: "cpg",
    now: NOW,
  });
  assert.equal(noSession.ok, false);
  if (noSession.ok) return;
  assert.match(noSession.error, /CRM is not available/);
  assert.equal(seen.length, 0);

  const allowed = await loadAskCrmPipeline({
    tenantScope: scope("single", ["cpg"]),
    sessionTenant: sessionUser({ allowedProducts: ["bi", "crm"] }),
    now: NOW,
  });
  assert.equal(allowed.ok, true);
  assert.ok(seen.indexOf(CPG.id) >= 0);
});

test("Ask resolves the CRM tenant the same way /dash does (session + YB fallback)", async function () {
  const seen: string[] = [];
  setAskCrmPipelineLoadersForTests({
    loadDash: async function (opts) {
      seen.push(opts.tenantId);
      return {
        dash: buildOpenOpportunitiesDash([], NOW),
        opportunities: [],
        source: { env: "test" },
      };
    },
    listFollowUps: async function () {
      return {
        asOf: "2026-10-20",
        timezone: "America/New_York",
        due: "overdue",
        followUps: [],
        overdue: [],
        dueToday: [],
        upcoming: [],
      };
    },
    resolveBook: async function () {
      return ADMIN;
    },
    narrowCrmScope: async function (_session, tenantScope) {
      return { scope: tenantScope, excluded: [] };
    },
  });
  const fallback = await loadAskCrmPipeline({
    tenantScope: scope("single", ["cpg"]),
    sessionTenant: sessionUser({
      allowedProducts: ["bi", "crm"],
      tenantId: "",
      tenantCompanyTag: "",
    }),
    now: NOW,
  });
  assert.equal(fallback.ok, true);
  assert.deepEqual(seen, [CRM_YB_TENANT_ID]);
});

test("overdue follow-ups and top deals quote dashboard aging + deal rows", function () {
  const dash = dashApiOutput(CPG.id, ADMIN);
  const overdue = dash.aging.filter(function (row) {
    return row.id === "overdue";
  })[0];
  const followAnswer = renderAskCrmPipeline("Which overdue follow-ups are on my pipeline?", {
    dash: dash,
    followUps: [
      {
        id: "f1",
        tenantId: CPG.id,
        accountCustNum: "1001",
        accountId: "1001",
        nteCustomerId: "1001",
        account_id: "1001",
        opportunityId: "c1",
        type: "call",
        body: "Call Acme",
        followUpAt: "2026-10-01",
        follow_up_at: "2026-10-01",
        date: "2026-10-01",
        createdBy: "CT",
        createdAt: "2026-09-01",
        href: "/crm/today",
        kind: "call",
        label: "Call",
        due: "overdue",
        title: "Call Acme",
        opportunityName: "CPG Pump",
      },
    ],
    exclusions: [],
  });
  assert.ok(followAnswer.indexOf(formatCrmMoney(overdue.amount)) >= 0);
  assert.ok(followAnswer.indexOf("Call Acme") >= 0);
  assert.doesNotMatch(followAnswer, /I do not have a complete answer/);

  const top = renderAskCrmPipeline("What are the top deals on the open pipeline?", {
    dash: dash,
    followUps: [],
    exclusions: [],
  });
  assert.ok(top.indexOf("CPG Pump") >= 0);
  assert.ok(top.indexOf(formatCrmMoney(200000)) >= 0);
});

test("sales-answer guard does not replace a CRM pipeline answer", function () {
  const dash = dashApiOutput(CPG.id, ADMIN);
  const answer = applyAskSalesFinalAnswer(
    "What is my open pipeline?",
    "I do not have a complete answer from the dashboards.",
    null,
    [{ dash: dash, followUps: [], excludedTenants: [] }]
  );
  assertAnswerMatchesDash(answer, dash);
});

test("shared dash loader is what the dashboard API and CRM ask tool call", function () {
  const root = process.cwd();
  const dashRoute = readFileSync(join(root, "app/api/crm/opportunities/dash/route.ts"), "utf8");
  const askTools = readFileSync(join(root, "app/lib/crm/askTools.ts"), "utf8");
  const run = readFileSync(join(root, "app/lib/ask/run.ts"), "utf8");
  const evalSrc = readFileSync(join(root, "app/lib/askEval.ts"), "utf8");
  assert.match(dashRoute, /loadOpenOpportunitiesDash/);
  assert.doesNotMatch(dashRoute, /listCrmOpportunities/);
  assert.match(askTools, /loadOpenOpportunitiesDash/);
  assert.match(run, /isAskCrmPipelineQuestion/);
  assert.match(run, /loadAskCrmPipeline/);
  assert.match(run, /renderAskCrmPipeline/);
  assert.match(run, /resolveCrmTenantId/);
  const load = readFileSync(join(root, "app/lib/ask/crmPipelineLoad.ts"), "utf8");
  assert.match(load, /canAccessProduct/);
  assert.match(load, /resolveCrmTenantId/);
  assert.match(load, /if \(!session\) return !!input\.isMaster && canAccessProduct/);
  const askRoute = readFileSync(join(root, "app/api/ask/route.ts"), "utf8");
  assert.match(askRoute, /sessionTenant: gated\.tenant/);
  assert.match(askRoute, /isMaster: gated\.tenant \? gated\.tenant\.isMaster : false/);
  assert.match(evalSrc, /isAskCrmPipelineQuestion/);
  assert.match(evalSrc, /get_crm_open_opps_dash/);
});

test("loadOpenOpportunitiesDash reuses listCrmOpportunities + buildOpenOpportunitiesDash", async function () {
  const src = readFileSync(join(process.cwd(), "app/lib/crm/opportunitiesDashLoad.ts"), "utf8");
  assert.match(src, /listCrmOpportunities/);
  assert.match(src, /buildOpenOpportunitiesDash/);
  assert.match(src, /CRM_OPEN_OPPS_DASH_LIMIT = 500/);
  assert.doesNotMatch(src, /SELECT /);
});
