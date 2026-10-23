import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { CrmBookScope } from "../auth/crmAcl";
import { crmScopeSeesAll, scopeCrmOpportunities } from "../auth/crmAcl";
import {
  ASK_OPEN_DEALS_CAP,
  compactOpenOppsDashForAsk,
  isAskCrmOpenOppsDash,
  markAskCrmOpenOppsDash,
} from "../crm/askMike";
import type { CrmOpportunity } from "../crm/opportunityModel";
import { formatCrmMoney } from "../crm/opportunityModel";
import { buildOpenOpportunitiesDash } from "../crm/opportunitiesDash";
import {
  applyAskSalesFinalAnswer,
  answerUsesOnlyToolGrounding,
  toolMoneyValues,
} from "./salesAnswer";
import { openaiAskTools } from "../askTools";
import { crmAskRequireTenant } from "../crm/askTools";
import { suggestAskTools } from "../askEval";
import {
  ASK_CRM_UNAVAILABLE,
  askSessionHasCrmProduct,
  crmPipelineIntent,
  hasAskCrmOpenOppsDashProvenance,
  isAskCrmPipelineQuestion,
  LOCKED_EMPTY_CRM_SCOPE,
  renderAskCrmPipeline,
  renderAskCrmPipelineFromPayloads,
  resolveAskCrmActor,
  setAskCrmScopeLoadersForTests,
  shapeAskCrmPipelineBook,
} from "./crmPipelineAnswer";

const OPEN = 246400;
const WEIGHTED = 163230;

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

/** Same open / weighted figures the CRM dashboard showed for the reported book. */
function dashboardBookOpps(): CrmOpportunity[] {
  return [
    opp({
      id: "d1",
      name: "Acme Upgrade",
      stage: "Quote",
      amount: 120000,
      owner: "H",
      nteCustomerId: "1001",
      closeDate: "2026-11-01",
    }),
    opp({
      id: "d2",
      name: "Beta Switchgear",
      stage: "Quote",
      amount: 80000,
      owner: "H",
      nteCustomerId: "1002",
      closeDate: "2026-11-15",
    }),
    opp({
      id: "d3",
      name: "Delta Retrofit",
      stage: "Quote",
      amount: 27900,
      owner: "H",
      nteCustomerId: "1003",
      closeDate: "2026-12-01",
    }),
    opp({
      id: "d4",
      name: "Gamma Lead",
      stage: "Lead",
      amount: 10000,
      owner: "H",
      nteCustomerId: "1004",
      closeDate: "2026-12-20",
    }),
    opp({
      id: "d5",
      name: "Epsilon Follow-up",
      stage: "Lead",
      amount: 8500,
      owner: "H",
      nteCustomerId: "1005",
    }),
  ];
}

function otherOwnerOpp(): CrmOpportunity {
  return opp({
    id: "zz",
    name: "Secret Other Book Deal",
    stage: "Quote",
    amount: 999999,
    owner: "ZZ",
    nteCustomerId: "9999",
  });
}

function otherTenantLeak() {
  return {
    history: [
      { role: "user", content: "YTD sales", tenantId: "sup" },
      { role: "assistant", content: "YTD total $2,146,770.07 from Mark Fields." },
    ],
    leak: { names: ["Mark Fields"], amounts: [2146770.07] },
  };
}

function salespersonScope(): CrmBookScope {
  return { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001", "1002", "1003", "1004", "1005"] };
}

function markedDash(opps: CrmOpportunity[], now?: Date) {
  return markAskCrmOpenOppsDash(
    compactOpenOppsDashForAsk(buildOpenOpportunitiesDash(opps, now || new Date("2026-10-23T16:00:00.000Z")))
  );
}

const CODER1_PROBE: Array<[string, string, ReturnType<typeof crmPipelineIntent>]> = [
  ["P", "What's my sales pipeline?", "open"],
  ["P", "How big is the pipeline?", "open"],
  ["P", "Show me open opportunities", "open"],
  ["P", "What deals are in Quote stage?", "by_stage"],
  ["P", "Pipeline by rep", "by_owner"],
  ["P", "Deals by owner", "by_owner"],
  ["P", "Which opportunities are overdue for follow-up?", "overdue_followups"],
  ["P", "Biggest deals this quarter", "top_deals"],
  ["P", "How much weighted pipeline does CT have?", "weighted"],
  ["P", "What's in the CRM pipeline for CPG?", "open"],
  ["P", "Show my opportunities by stage", "by_stage"],
  ["P", "Top 5 opportunities", "top_deals"],
  ["N", "Sales by customer this month", null],
  ["N", "Who owes us money? AR over 90", null],
  ["N", "Backorders by rep", null],
  ["N", "What's the order backlog?", null],
  ["N", "Open quotes by customer", null],
  ["N", "Margin pipeline for Q4", null],
  ["N", "Top customers by revenue", null],
  ["N", "Which customers are overdue?", null],
  ["N", "Pipeline of purchase orders", null],
  ["N", "Deal of the day pricing on SKU 123", null],
  ["N", "Revenue by stage of production", null],
  ["N", "Who is the owner of account 1001?", null],
  ["P2", "How many deals are open?", "open"],
  ["P2", "Pipeline breakdown for Tim", "by_owner"],
  ["P2", "Show the deal list sorted by size", "top_deals"],
  ["P2", "Largest opportunities by rep", "by_owner"],
  ["P2", "Sales pipeline by stage", "by_stage"],
  ["N2", "How do I add a deal in the CRM?", null],
  ["N2", "What is a sales pipeline?", null],
  ["N2", "Did we close the Acme deal?", null],
  ["N2", "Total sales pipeline vs last year sales", null],
  ["N2", "Which CRM accounts haven't ordered in 90 days?", null],
  ["N2", "Log a call on the CPG Pump deal", null],
  ["N2", "Sales by rep in the pipeline report", null],
  ["P3", "What is our open pipeline worth?", "open"],
  ["P3", "Weighted pipeline by owner", "by_owner"],
  ["P3", "Which deals have overdue follow-ups?", "overdue_followups"],
  ["P3", "Show open deals by stage", "by_stage"],
  ["P3", "What's the total pipeline in the CRM?", "open"],
  ["N3", "Update the stage on the Midwest Valve deal", null],
  ["N3", "Explain what weighted pipeline means", null],
  ["N3", "Create a new opportunity for Acme", null],
  ["N3", "Pipeline of open purchase orders by vendor", null],
  ["N3", "Sales by rep pipeline comparison", null],
  ["N3", "Is the Johnson deal still open?", null],
];

test("Coder 1 probe set is 47/47 for crmPipelineIntent and BI tool routing", function () {
  assert.equal(CODER1_PROBE.length, 47);
  let pass = 0;
  for (let i = 0; i < CODER1_PROBE.length; i++) {
    const kind = CODER1_PROBE[i][0];
    const q = CODER1_PROBE[i][1];
    const intent = CODER1_PROBE[i][2];
    const wantHit = kind.charAt(0) === "P";
    assert.equal(crmPipelineIntent(q), intent, q);
    assert.equal(isAskCrmPipelineQuestion(q), wantHit, q);
    const tools = suggestAskTools(q);
    if (wantHit) {
      assert.ok(tools.indexOf("get_crm_open_opps_dash") >= 0, q + " → " + tools.join(","));
    } else {
      assert.equal(tools.indexOf("get_crm_open_opps_dash"), -1, q + " → " + tools.join(","));
    }
    pass += 1;
  }
  assert.equal(pass, 47);
  assert.equal(crmPipelineIntent("What is a sales pipeline?"), null);
  assert.equal(crmPipelineIntent("purchase orders by vendor"), null);
  assert.equal(crmPipelineIntent("Pipeline of open purchase orders by vendor"), null);
});

test("pipeline detector still covers Ask Mike CRM follow-ups and leaves BI questions alone", function () {
  const hits = [
    "What is my open pipeline?",
    "what is my open pipeline",
    "What is on the open opportunities dash — open $, weighted pipeline, aging, and conversion?",
    "weighted pipeline",
    "show me the open deals",
    "break down the open deals",
    "the weighted pipeline",
  ];
  for (let i = 0; i < hits.length; i++) {
    assert.equal(isAskCrmPipelineQuestion(hits[i]), true, hits[i]);
  }
  const misses = [
    "What is YTD GP% on invoices?",
    "How much is open on POs?",
    "What is fill rate and the backorder picture?",
    "sales today",
    "How is follow-up compliance on coaching?",
    "break that down",
    "the deals",
    "the weighted",
    "which quotes expire?",
    "What is a sales pipeline?",
    "purchase orders by vendor",
  ];
  for (let i = 0; i < misses.length; i++) {
    assert.equal(isAskCrmPipelineQuestion(misses[i]), false, misses[i]);
  }
});

test("Ask Mike open/weighted figures match Manager Dashboard math for the same book", function () {
  const now = new Date("2026-10-23T16:00:00.000Z");
  const opps = dashboardBookOpps();
  const dash = buildOpenOpportunitiesDash(opps, now);
  assert.equal(dash.totalOpen.amount, OPEN);
  assert.equal(dash.weightedPipeline.amount, WEIGHTED);
  const compact = compactOpenOppsDashForAsk(dash);
  assert.equal(isAskCrmOpenOppsDash(compact), false);
  assert.equal(isAskCrmOpenOppsDash({ ...compact }), false);
  const marked = markAskCrmOpenOppsDash(compact);
  assert.equal(isAskCrmOpenOppsDash(marked), true);
  assert.equal(isAskCrmOpenOppsDash({ ...marked }), false);
  assert.equal(compact.totalOpen.amount, OPEN);
  assert.equal(compact.weightedPipeline, WEIGHTED);
  const harvested = toolMoneyValues([marked]);
  assert.equal(harvested.indexOf(OPEN) >= 0, true, "open $ must be harvestable for #430");
  assert.equal(harvested.indexOf(WEIGHTED) >= 0, true, "weighted $ must be harvestable for #430");
  assert.equal(harvested.indexOf(18500) >= 0, true, "Lead stage $ via openByStage");
  assert.equal(harvested.indexOf(227900) >= 0, true, "Quote stage $ via openByStage");

  const answer = renderAskCrmPipelineFromPayloads([marked]);
  assert.ok(answer);
  assert.match(answer, new RegExp(formatCrmMoney(OPEN).replace(/[$.]/g, "\\$&")));
  assert.match(answer, new RegExp(formatCrmMoney(WEIGHTED).replace(/[$.]/g, "\\$&")));
  assert.match(answer, /Acme Upgrade/);
  assert.match(answer, /Beta Switchgear/);
  assert.match(answer, /\/crm\/opportunities\/dash/);
  assert.equal(answerUsesOnlyToolGrounding(answer, [marked]), true);
});

test("salesperson scope keeps only the signed-in book — same filter as the dash", function () {
  const now = new Date("2026-10-23T16:00:00.000Z");
  const scopedOpps = dashboardBookOpps();
  const leaked = scopedOpps.concat([otherOwnerOpp()]);
  const scopedDash = buildOpenOpportunitiesDash(scopedOpps, now);
  const allDash = buildOpenOpportunitiesDash(leaked, now);
  assert.equal(scopedDash.totalOpen.amount, OPEN);
  assert.ok(allDash.totalOpen.amount > OPEN);

  const scopedAnswer = renderAskCrmPipelineFromPayloads([markAskCrmOpenOppsDash(compactOpenOppsDashForAsk(scopedDash))], {
    scope: salespersonScope(),
  });
  const mixedCompact = markAskCrmOpenOppsDash(compactOpenOppsDashForAsk(allDash));
  const filtered = renderAskCrmPipelineFromPayloads([mixedCompact], { scope: salespersonScope() });
  assert.ok(scopedAnswer);
  assert.ok(filtered);
  assert.match(scopedAnswer, /\$246,400/);
  assert.match(scopedAnswer, /\$163,230/);
  assert.doesNotMatch(scopedAnswer, /Secret Other Book Deal/);
  assert.doesNotMatch(scopedAnswer, /999,999/);
  assert.doesNotMatch(filtered, /Secret Other Book Deal/);
  assert.doesNotMatch(filtered, /\$999,999/);
  assert.match(filtered, /\$246,400/);
  assert.match(filtered, /\$163,230/);
});

test("#430 leak guard: other-tenant names and figures never enter a pipeline answer", function () {
  const dash = markedDash(dashboardBookOpps());
  const invented =
    "Open pipeline looks like $2,146,770.07 from Mark Fields, which is about 2.1M.";
  const extra = Object.assign({ crmScope: salespersonScope() }, otherTenantLeak());
  const answer = applyAskSalesFinalAnswer(
    "What is my open pipeline?",
    invented,
    null,
    [dash],
    undefined,
    extra
  );
  assert.match(answer, /\$246,400/);
  assert.match(answer, /\$163,230/);
  assert.doesNotMatch(answer, /Mark Fields/);
  assert.doesNotMatch(answer, /2,146,770/);
  assert.doesNotMatch(answer, /2\.1M/);
  assert.equal(answerUsesOnlyToolGrounding(invented, [dash], extra), false);
  assert.equal(answerUsesOnlyToolGrounding(answer, [dash], extra), true);
});

test("follow-up pipeline questions reuse the dash book, not chat history", function () {
  const dash = markedDash(dashboardBookOpps());
  const extra = Object.assign({ crmScope: salespersonScope() }, otherTenantLeak());
  const followUps = ["show me the open deals", "break down the open deals", "the weighted pipeline"];
  for (let i = 0; i < followUps.length; i++) {
    const answer = applyAskSalesFinalAnswer(followUps[i], "Mark Fields still has 2,146,770.07", null, [dash], undefined, extra);
    assert.match(answer, /\$246,400/, followUps[i]);
    assert.match(answer, /Acme Upgrade/, followUps[i]);
    assert.doesNotMatch(answer, /Mark Fields/, followUps[i]);
  }
});

test("shapeAskCrmPipelineBook ignores a second tenant's payload when the dash book is present", function () {
  const ours = markedDash(dashboardBookOpps());
  const theirs = markedDash(
    buildOpenOpportunitiesDash(
      [
        opp({
          id: "sup-1",
          name: "Mark Fields Mega",
          stage: "Quote",
          amount: 2146770.07,
          owner: "MF",
        }),
      ],
      new Date("2026-10-23T16:00:00.000Z")
    )
  );
  const book = shapeAskCrmPipelineBook([ours, theirs]);
  assert.ok(book);
  assert.equal(book.openAmount, OPEN);
  assert.equal(book.weightedAmount, WEIGHTED);
  const answer = renderAskCrmPipeline(book);
  assert.doesNotMatch(answer, /Mark Fields/);
  assert.doesNotMatch(answer, /2,146,770/);
});

test("run.ts answers CRM pipeline from the dash tool without a model rewrite", function () {
  const src = readFileSync("app/lib/ask/run.ts", "utf8");
  assert.match(src, /isAskCrmPipelineQuestion/);
  assert.match(src, /get_crm_open_opps_dash/);
  assert.match(src, /crmScope:\s*crmScope/);
  assert.match(src, /finishAskResult/);
  assert.match(src, /before the OpenAI key check/);
  assert.match(src, /markAskCrmOpenOppsDash/);
  assert.match(src, /resolveCrmTenantId/);
  assert.match(src, /resolveAskCrmActor/);
  assert.match(src, /briefOwnerUserId/);
  assert.match(src, /allowCrm:\s*actor\.allowCrmTools/);
  assert.match(src, /crmProductAllowed:\s*actor\.productAllowed/);
  assert.match(src, /ASK_CRM_UNAVAILABLE/);
  assert.match(src, /session \? session\.tenantId : input\.tenantId/);
  assert.doesNotMatch(src, /crmScope = null/);
  assert.doesNotMatch(src, /crmSurface && isAskCrmPipelineQuestion/);
  const pipelineIdx = src.indexOf("if (isAskCrmPipelineQuestion(question))");
  const keyIdx = src.indexOf("if (!apiKey)");
  assert.ok(pipelineIdx >= 0 && keyIdx >= 0 && pipelineIdx < keyIdx);
  const sales = readFileSync("app/lib/ask/salesAnswer.ts", "utf8");
  assert.match(sales, /weightedPipeline:\s*true/);
  assert.match(sales, /isAskCrmPipelineQuestion\(question\) && extra && extra.crmScope/);
  assert.match(sales, /NEST_KEYS\[key\] \|\| Array\.isArray/);
  assert.match(sales, /key === "openByStage"/);
  assert.match(sales, /hasAskCrmOpenOppsDashProvenance/);
  assert.match(sales, /\[A-Z\]\[a-z\]\+\\s\+\[A-Z\]\[a-z\]\+/);
  assert.doesNotMatch(sales, /if \(rendered\) return rendered/);
  assert.doesNotMatch(
    sales,
    /if \(row\[key\] != null && typeof row\[key\] === "object"\) collectMoneyValues/
  );
  const tools = readFileSync("app/lib/crm/askTools.ts", "utf8");
  const filterIdx = tools.indexOf("scopeCrmOpportunities(loaded.opportunities");
  const dashIdx = tools.indexOf("buildOpenOpportunitiesDash(scoped)");
  assert.ok(filterIdx >= 0 && dashIdx > filterIdx);
  assert.match(tools, /markAskCrmOpenOppsDash\(compactOpenOppsDashForAsk/);
  const askMike = readFileSync("app/lib/crm/askMike.ts", "utf8");
  assert.match(askMike, /Symbol\("ask\.crm\.openOppsDash"\)/);
  assert.doesNotMatch(askMike, /Symbol\.for\(/);
  assert.match(askMike, /enumerable:\s*false/);
  assert.doesNotMatch(askMike, /return markAskCrmOpenOppsDash\(\{/);
  const biTools = openaiAskTools();
  const biNames = biTools.map(function (row) {
    return row.function.name;
  });
  assert.ok(biNames.indexOf("get_crm_open_opps_dash") >= 0);
  assert.ok(biNames.indexOf("get_crm_coaching") >= 0);
  assert.equal(
    biNames.filter(function (name) {
      return name.indexOf("get_crm_") === 0;
    }).length,
    2
  );
});

test("server dash scope filter keeps full-book totals when the out-of-scope deal is past position 24", function () {
  const now = new Date("2026-10-23T16:00:00.000Z");
  const inScope: ReturnType<typeof dashboardBookOpps> = [];
  for (let i = 0; i < 30; i++) {
    inScope.push(
      opp({
        id: "in-" + String(i),
        name: "In Scope " + String(i),
        stage: "Quote",
        amount: 1000,
        owner: "H",
        nteCustomerId: "1001",
      })
    );
  }
  const mixed = inScope.concat([otherOwnerOpp()]);
  assert.equal(mixed.length, 31);
  const leakDash = buildOpenOpportunitiesDash(mixed, now);
  assert.equal(leakDash.totalOpen.count, 31);
  assert.equal(leakDash.totalOpen.amount, 1029999);
  assert.equal(leakDash.weightedPipeline.amount, 720999.3);

  const scoped = scopeCrmOpportunities(mixed, salespersonScope());
  const dash = buildOpenOpportunitiesDash(scoped, now);
  const compact = compactOpenOppsDashForAsk(dash);
  assert.equal(dash.totalOpen.count, 30);
  assert.equal(dash.totalOpen.amount, 30000);
  assert.equal(dash.weightedPipeline.amount, 21000);
  assert.equal(compact.totalOpen.count, 30);
  assert.equal(compact.totalOpen.amount, 30000);
  assert.equal(compact.weightedPipeline, 21000);
  assert.equal(compact.deals.length, ASK_OPEN_DEALS_CAP);
  assert.equal(
    compact.deals.some(function (deal) {
      return deal.name === "Secret Other Book Deal";
    }),
    false
  );
  const harvested = toolMoneyValues([compact]);
  assert.equal(harvested.indexOf(999999) >= 0, false);
  assert.equal(harvested.indexOf(1029999) >= 0, false);

  const answer = renderAskCrmPipelineFromPayloads([markAskCrmOpenOppsDash(compact)], {
    scope: salespersonScope(),
  });
  assert.ok(answer);
  assert.match(answer, /\$30,000/);
  assert.match(answer, /\$21,000/);
  assert.match(answer, /30 open deals/);
  assert.doesNotMatch(answer, /Secret Other Book Deal/);
  assert.doesNotMatch(answer, /999,999/);
});

test("Inform owner codes do not trip the sales name guard on a live pipeline answer", function () {
  const now = new Date("2026-10-23T16:00:00.000Z");
  const opps = dashboardBookOpps();
  opps[opps.length - 1] = opp({
    id: "d5",
    name: "Epsilon Follow-up",
    stage: "Lead",
    amount: 8500,
    owner: "Sb",
    nteCustomerId: "1005",
  });
  const compact = markAskCrmOpenOppsDash(compactOpenOppsDashForAsk(buildOpenOpportunitiesDash(opps, now)));
  assert.equal(isAskCrmOpenOppsDash(compact), true);
  assert.equal(isAskCrmOpenOppsDash({ ...compact }), false);
  const rendered = renderAskCrmPipelineFromPayloads([compact]);
  assert.ok(rendered);
  assert.match(rendered, / · Sb/);
  assert.match(rendered, /Same figures as Manager Dashboard/);
  const answer = applyAskSalesFinalAnswer("What is my open pipeline?", "", null, [compact], undefined, {
    crmScope: salespersonScope(),
  });
  assert.match(answer, /\$246,400/);
  assert.match(answer, /\$163,230/);
  assert.doesNotMatch(answer, /I do not have a complete answer/);
});

test("shape-only dash payload without provenance or scope is guarded and rejected", function () {
  const fake = {
    data: {
      deals: [{ name: "OtherTenant Megadeal", amount: 777777, owner: "Mark Fields", stage: "Quote" }],
      totalOpen: { count: 1, amount: 777777 },
      weightedPipeline: 777777,
    },
  };
  const leak = { names: ["Mark Fields"], amounts: [777777] };
  assert.equal(hasAskCrmOpenOppsDashProvenance([fake]), false);
  const noMarker = applyAskSalesFinalAnswer(
    "What is my open pipeline?",
    "",
    null,
    [fake],
    undefined,
    { leak: leak, crmScope: salespersonScope() }
  );
  assert.match(noMarker, /I do not have a complete answer/);
  assert.doesNotMatch(noMarker, /777,777/);
  assert.doesNotMatch(noMarker, /Mark Fields/);
  assert.doesNotMatch(noMarker, /OtherTenant/);

  const marked = markAskCrmOpenOppsDash(
    compactOpenOppsDashForAsk(
      buildOpenOpportunitiesDash(dashboardBookOpps(), new Date("2026-10-23T16:00:00.000Z"))
    )
  );
  const cloned = JSON.parse(JSON.stringify(marked));
  assert.equal(hasAskCrmOpenOppsDashProvenance([cloned]), false);
  assert.equal(hasAskCrmOpenOppsDashProvenance([marked]), true);
  const nullScope = applyAskSalesFinalAnswer(
    "What is my open pipeline?",
    "Open pipeline is $777,777 from Mark Fields.",
    null,
    [marked],
    undefined,
    { leak: leak, crmScope: null }
  );
  assert.match(nullScope, /I do not have a complete answer/);
  assert.doesNotMatch(nullScope, /777,777/);
  assert.doesNotMatch(nullScope, /Mark Fields/);
  assert.doesNotMatch(nullScope, /OtherTenant/);
});

test("salesperson scope drops deals with no owner or customer instead of leaking them", function () {
  const now = new Date("2026-10-23T16:00:00.000Z");
  const orphan = opp({
    id: "orphan",
    name: "Orphan Deal",
    stage: "Quote",
    amount: 50000,
    owner: "",
    nteCustomerId: "",
  });
  const compact = markAskCrmOpenOppsDash(
    compactOpenOppsDashForAsk(buildOpenOpportunitiesDash(dashboardBookOpps().concat([orphan]), now))
  );
  const answer = renderAskCrmPipelineFromPayloads([compact], { scope: salespersonScope() });
  assert.ok(answer);
  assert.match(answer, /\$246,400/);
  assert.match(answer, /\$163,230/);
  assert.doesNotMatch(answer, /Orphan Deal/);
  assert.doesNotMatch(answer, /\$50,000/);
});

test("CRM product entitlement denies no-session and BI-only logins", function () {
  assert.equal(askSessionHasCrmProduct({}), false);
  assert.equal(askSessionHasCrmProduct({ sessionTenant: null }), false);
  assert.equal(askSessionHasCrmProduct({ sessionTenant: null, isMaster: false }), false);
  assert.equal(askSessionHasCrmProduct({ isMaster: true }), false);
  assert.equal(
    askSessionHasCrmProduct({
      sessionTenant: { isMaster: false, username: "pat", allowedProducts: ["bi"] },
    }),
    false
  );
  assert.equal(
    askSessionHasCrmProduct({
      sessionTenant: { isMaster: false, username: "pat", allowedProducts: ["bi", "crm"] },
    }),
    true
  );
  assert.equal(
    askSessionHasCrmProduct({
      sessionTenant: { isMaster: false, forceDemo: true, username: "Demo", allowedProducts: [] },
    }),
    true
  );
  assert.match(ASK_CRM_UNAVAILABLE, /CRM is not available for this login/);
  const src = readFileSync("app/lib/ask/run.ts", "utf8");
  assert.match(src, /if \(!actor\.productAllowed\)/);
  assert.match(src, /answer: ASK_CRM_UNAVAILABLE/);
  const access = readFileSync("app/lib/ask/crmPipelineAnswer.ts", "utf8");
  assert.match(access, /if \(!session\) return false/);
  assert.doesNotMatch(access, /return !!input\.isMaster/);
  const sendMail = readFileSync("app/lib/askSchedules/sendMail.ts", "utf8");
  assert.match(sendMail, /briefOwnerUserId:\s*job\.userId/);
  const customBrief = readFileSync("app/lib/briefing/customBrief.ts", "utf8");
  assert.match(customBrief, /briefOwnerUserId:\s*opts\.ownerUserId/);
  assert.match(customBrief, /sessionTenant:\s*opts\.sessionTenant/);
  assert.match(access, /userCanActivateTenant/);
});

test("Ask Mike client matcher stays off server CRM auth", function () {
  const evalSrc = readFileSync("app/lib/askEval.ts", "utf8");
  assert.match(evalSrc, /from "\.\/ask\/crmPipelineIntent"/);
  assert.doesNotMatch(evalSrc, /from "\.\/ask\/crmPipelineAnswer"/);
  const intent = readFileSync("app/lib/ask/crmPipelineIntent.ts", "utf8");
  assert.doesNotMatch(intent, /from ["'][^"']*accountsAuth["']/);
  assert.doesNotMatch(intent, /from ["']next\/headers["']/);
  assert.doesNotMatch(intent, /findUserById|userCanActivateTenant/);
});

test("on-screen custom brief passes the viewer session", function () {
  const route = readFileSync("app/api/executive-overview/custom/route.ts", "utf8");
  assert.match(route, /sessionTenant:\s*scoped\.tenant/);
  assert.match(route, /salesmanScope:\s*scoped\.tenant\.salesmanScope/);
  assert.match(route, /ownerUserId:\s*settings\.customBriefUserId/);
  const runner = readFileSync("app/lib/briefing/customBrief.ts", "utf8");
  assert.match(runner, /sessionTenant:\s*opts\.sessionTenant/);
  assert.match(runner, /briefOwnerUserId:\s*opts\.ownerUserId/);
});

test("scope lookup throw fails closed and never sees a teammate deal", async function () {
  try {
    setAskCrmScopeLoadersForTests({
      resolveScope: async function () {
        throw new Error("scope lookup failed");
      },
    });
    const actor = await resolveAskCrmActor({
      sessionTenant: {
        userId: "u-sales",
        username: "pat",
        isMaster: false,
        allowedProducts: ["bi", "crm"],
        tenantId: "t1",
      },
    });
    assert.deepEqual(actor.crmScope, LOCKED_EMPTY_CRM_SCOPE);
    assert.equal(actor.allowCrmTools, false);
    assert.equal(actor.productAllowed, true);
    assert.equal(crmScopeSeesAll(actor.crmScope), false);
    assert.match(String(actor.denyReason || ""), /complete answer/);

    const missing = crmAskRequireTenant({
      companyTag: "yb",
      tenantId: "t1",
      scope: null,
      crmProductAllowed: true,
    });
    assert.equal(missing.ok, false);
    assert.match(String(missing.error || ""), /CRM book is not available/);

    const now = new Date("2026-10-23T16:00:00.000Z");
    const compact = markAskCrmOpenOppsDash(
      compactOpenOppsDashForAsk(buildOpenOpportunitiesDash(dashboardBookOpps().concat([otherOwnerOpp()]), now))
    );
    const answer = renderAskCrmPipelineFromPayloads([compact], { scope: actor.crmScope });
    assert.ok(answer);
    assert.doesNotMatch(answer, /Secret Other Book Deal/);
    assert.doesNotMatch(answer, /999,999/);
    assert.doesNotMatch(answer, /\$246,400/);
    const leakAnswer = applyAskSalesFinalAnswer(
      "What is my open pipeline?",
      "Open pipeline is $500,000 from Other Rep.",
      null,
      [compact],
      undefined,
      { leak: { names: ["Other Rep"], amounts: [500000] }, crmScope: actor.crmScope }
    );
    assert.doesNotMatch(leakAnswer, /500,000/);
    assert.doesNotMatch(leakAnswer, /Other Rep/);
    assert.doesNotMatch(leakAnswer, /Secret Other Book Deal/);
  } finally {
    setAskCrmScopeLoadersForTests(null);
  }
});

test("brief owner scope resolves from the owner user record", async function () {
  try {
    let seenUserId = "";
    let seenMaster = false;
    setAskCrmScopeLoadersForTests({
      loadBriefOwner: async function (opts) {
        assert.equal(opts.userId, "owner-master");
        return {
          userId: "owner-master",
          username: "boss",
          isMaster: true,
          forceDemo: false,
          allowedProducts: null,
        };
      },
      canActivateTenant: async function () {
        return true;
      },
      resolveScope: async function (opts) {
        seenUserId = String(opts.userId || "");
        seenMaster = !!opts.isMaster;
        return { role: "master", salesmanKeys: null, customerNums: null };
      },
    });
    const actor = await resolveAskCrmActor({
      briefOwnerUserId: "owner-master",
      tenantId: "t1",
      companyTag: "yb",
    });
    assert.equal(seenUserId, "owner-master");
    assert.equal(seenMaster, true);
    assert.equal(actor.identity && actor.identity.userId, "owner-master");
    assert.equal(actor.identity && actor.identity.isMaster, true);
    assert.equal(actor.crmScope.role, "master");
    assert.equal(actor.productAllowed, true);
    assert.equal(actor.allowCrmTools, true);
    assert.equal(crmScopeSeesAll(actor.crmScope), true);

    setAskCrmScopeLoadersForTests({
      loadBriefOwner: async function () {
        return {
          userId: "owner-rep",
          username: "pat",
          isMaster: false,
          forceDemo: false,
          allowedProducts: ["crm"],
        };
      },
      canActivateTenant: async function () {
        return true;
      },
      resolveScope: async function (opts) {
        assert.equal(opts.userId, "owner-rep");
        assert.equal(opts.isMaster, false);
        return salespersonScope();
      },
    });
    const rep = await resolveAskCrmActor({
      briefOwnerUserId: "owner-rep",
      tenantId: "t1",
    });
    assert.equal(rep.crmScope.role, "salesperson");
    assert.deepEqual(rep.crmScope.salesmanKeys, ["H"]);
    assert.equal(rep.allowCrmTools, true);
    assert.equal(crmScopeSeesAll(rep.crmScope), false);
  } finally {
    setAskCrmScopeLoadersForTests(null);
  }
});

test("brief owner lookup miss or throw denies CRM pipeline", async function () {
  try {
    const missing = await resolveAskCrmActor({ tenantId: "t1" });
    assert.equal(missing.identity, null);
    assert.deepEqual(missing.crmScope, LOCKED_EMPTY_CRM_SCOPE);
    assert.equal(missing.productAllowed, false);
    assert.equal(missing.allowCrmTools, false);
    assert.equal(missing.denyReason, ASK_CRM_UNAVAILABLE);
    assert.equal(crmScopeSeesAll(missing.crmScope), false);

    setAskCrmScopeLoadersForTests({
      loadBriefOwner: async function () {
        throw new Error("owner lookup failed");
      },
    });
    const threw = await resolveAskCrmActor({
      briefOwnerUserId: "owner-missing",
      tenantId: "t1",
    });
    assert.equal(threw.allowCrmTools, false);
    assert.equal(threw.productAllowed, false);
    assert.deepEqual(threw.crmScope, LOCKED_EMPTY_CRM_SCOPE);
    assert.equal(threw.denyReason, ASK_CRM_UNAVAILABLE);

    setAskCrmScopeLoadersForTests({
      loadBriefOwner: async function () {
        return null;
      },
    });
    const gone = await resolveAskCrmActor({
      briefOwnerUserId: "owner-gone",
      tenantId: "t1",
    });
    assert.equal(gone.allowCrmTools, false);
    assert.equal(gone.productAllowed, false);
    assert.deepEqual(gone.crmScope, LOCKED_EMPTY_CRM_SCOPE);

    let resolved = false;
    setAskCrmScopeLoadersForTests({
      loadBriefOwner: async function () {
        return {
          userId: "outsider",
          username: "other",
          isMaster: true,
          forceDemo: false,
          allowedProducts: null,
        };
      },
      canActivateTenant: async function (opts) {
        assert.equal(opts.userId, "outsider");
        assert.equal(opts.tenantId, "t1");
        return false;
      },
      resolveScope: async function () {
        resolved = true;
        return { role: "master", salesmanKeys: null, customerNums: null };
      },
    });
    const outsider = await resolveAskCrmActor({
      briefOwnerUserId: "outsider",
      tenantId: "t1",
    });
    assert.equal(outsider.allowCrmTools, false);
    assert.equal(outsider.productAllowed, false);
    assert.deepEqual(outsider.crmScope, LOCKED_EMPTY_CRM_SCOPE);
    assert.equal(outsider.denyReason, ASK_CRM_UNAVAILABLE);
    assert.equal(resolved, false);

    setAskCrmScopeLoadersForTests({
      loadBriefOwner: async function () {
        return {
          userId: "owner-err",
          username: "boss",
          isMaster: true,
          forceDemo: false,
          allowedProducts: null,
        };
      },
      canActivateTenant: async function () {
        throw new Error("membership lookup failed");
      },
    });
    const membershipThrow = await resolveAskCrmActor({
      briefOwnerUserId: "owner-err",
      tenantId: "t1",
    });
    assert.equal(membershipThrow.allowCrmTools, false);
    assert.deepEqual(membershipThrow.crmScope, LOCKED_EMPTY_CRM_SCOPE);
  } finally {
    setAskCrmScopeLoadersForTests(null);
  }
});

test("non-CRM user model path drops and denies CRM tools", async function () {
  try {
    const denied = openaiAskTools({ allowCrm: false });
    const deniedNames = denied.map(function (row) {
      return row.function.name;
    });
    assert.equal(
      deniedNames.filter(function (name) {
        return name.indexOf("get_crm_") === 0;
      }).length,
      0
    );
    assert.equal(openaiAskTools({ surface: "crm", allowCrm: false }).length, 0);

    const gated = crmAskRequireTenant({
      companyTag: "yb",
      tenantId: "t1",
      scope: { role: "master", salesmanKeys: null, customerNums: null },
      crmProductAllowed: false,
    });
    assert.equal(gated.ok, false);
    assert.match(String(gated.error || ""), /CRM is not available for this login/);

    setAskCrmScopeLoadersForTests({
      resolveScope: async function () {
        return { role: "master", salesmanKeys: null, customerNums: null };
      },
    });
    const actor = await resolveAskCrmActor({
      sessionTenant: {
        userId: "u-bi",
        username: "pat",
        isMaster: false,
        allowedProducts: ["bi"],
        tenantId: "t1",
      },
    });
    assert.equal(actor.productAllowed, false);
    assert.equal(actor.allowCrmTools, false);
    assert.equal(actor.denyReason, ASK_CRM_UNAVAILABLE);
    const run = readFileSync("app/lib/ask/run.ts", "utf8");
    assert.match(run, /allowCrm:\s*actor\.allowCrmTools/);
    assert.match(run, /get_crm_.*&& !actor\.allowCrmTools/);
  } finally {
    setAskCrmScopeLoadersForTests(null);
  }
});
