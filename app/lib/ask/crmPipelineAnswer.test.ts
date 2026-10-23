import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { CrmBookScope } from "../auth/crmAcl";
import { scopeCrmOpportunities } from "../auth/crmAcl";
import { ASK_OPEN_DEALS_CAP, compactOpenOppsDashForAsk, isAskCrmOpenOppsDash } from "../crm/askMike";
import type { CrmOpportunity } from "../crm/opportunityModel";
import { formatCrmMoney } from "../crm/opportunityModel";
import { buildOpenOpportunitiesDash } from "../crm/opportunitiesDash";
import {
  applyAskSalesFinalAnswer,
  answerUsesOnlyToolGrounding,
  toolMoneyValues,
} from "./salesAnswer";
import {
  hasAskCrmOpenOppsDashProvenance,
  isAskCrmPipelineQuestion,
  renderAskCrmPipeline,
  renderAskCrmPipelineFromPayloads,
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

test("pipeline detector covers open / weighted / follow-ups and leaves BI questions alone", function () {
  const hits = [
    "What is my open pipeline?",
    "what is my open pipeline",
    "What is on the open opportunities dash — open $, weighted pipeline, aging, and conversion?",
    "weighted pipeline",
    "which deals are in the pipeline?",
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
  assert.equal(compact.totalOpen.amount, OPEN);
  assert.equal(compact.weightedPipeline, WEIGHTED);
  const harvested = toolMoneyValues([compact]);
  assert.equal(harvested.indexOf(OPEN) >= 0, true, "open $ must be harvestable for #430");
  assert.equal(harvested.indexOf(WEIGHTED) >= 0, true, "weighted $ must be harvestable for #430");
  assert.equal(harvested.indexOf(18500) >= 0, true, "Lead stage $ via openByStage");
  assert.equal(harvested.indexOf(227900) >= 0, true, "Quote stage $ via openByStage");

  const answer = renderAskCrmPipelineFromPayloads([compact]);
  assert.ok(answer);
  assert.match(answer, new RegExp(formatCrmMoney(OPEN).replace(/[$.]/g, "\\$&")));
  assert.match(answer, new RegExp(formatCrmMoney(WEIGHTED).replace(/[$.]/g, "\\$&")));
  assert.match(answer, /Acme Upgrade/);
  assert.match(answer, /Beta Switchgear/);
  assert.match(answer, /\/crm\/opportunities\/dash/);
  assert.equal(answerUsesOnlyToolGrounding(answer, [compact]), true);
});

test("salesperson scope keeps only the signed-in book — same filter as the dash", function () {
  const now = new Date("2026-10-23T16:00:00.000Z");
  const scopedOpps = dashboardBookOpps();
  const leaked = scopedOpps.concat([otherOwnerOpp()]);
  const scopedDash = buildOpenOpportunitiesDash(scopedOpps, now);
  const allDash = buildOpenOpportunitiesDash(leaked, now);
  assert.equal(scopedDash.totalOpen.amount, OPEN);
  assert.ok(allDash.totalOpen.amount > OPEN);

  const scopedAnswer = renderAskCrmPipelineFromPayloads([compactOpenOppsDashForAsk(scopedDash)], {
    scope: salespersonScope(),
  });
  const mixedCompact = compactOpenOppsDashForAsk(allDash);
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
  const dash = compactOpenOppsDashForAsk(
    buildOpenOpportunitiesDash(dashboardBookOpps(), new Date("2026-10-23T16:00:00.000Z"))
  );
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
  const dash = compactOpenOppsDashForAsk(
    buildOpenOpportunitiesDash(dashboardBookOpps(), new Date("2026-10-23T16:00:00.000Z"))
  );
  const extra = Object.assign({ crmScope: salespersonScope() }, otherTenantLeak());
  const followUps = ["which deals are in the pipeline?", "show me the open deals", "break down the open deals"];
  for (let i = 0; i < followUps.length; i++) {
    const answer = applyAskSalesFinalAnswer(followUps[i], "Mark Fields still has 2,146,770.07", null, [dash], undefined, extra);
    assert.match(answer, /\$246,400/, followUps[i]);
    assert.match(answer, /Acme Upgrade/, followUps[i]);
    assert.doesNotMatch(answer, /Mark Fields/, followUps[i]);
  }
});

test("shapeAskCrmPipelineBook ignores a second tenant's payload when the dash book is present", function () {
  const ours = compactOpenOppsDashForAsk(
    buildOpenOpportunitiesDash(dashboardBookOpps(), new Date("2026-10-23T16:00:00.000Z"))
  );
  const theirs = compactOpenOppsDashForAsk(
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
  const pipelineIdx = src.indexOf("crmSurface && isAskCrmPipelineQuestion");
  const keyIdx = src.indexOf("if (!apiKey)");
  assert.ok(pipelineIdx >= 0 && keyIdx >= 0 && pipelineIdx < keyIdx);
  const sales = readFileSync("app/lib/ask/salesAnswer.ts", "utf8");
  assert.match(sales, /weightedPipeline:\s*true/);
  assert.match(sales, /isAskCrmPipelineQuestion/);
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

  const answer = renderAskCrmPipelineFromPayloads([compact], { scope: salespersonScope() });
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
  const compact = compactOpenOppsDashForAsk(buildOpenOpportunitiesDash(opps, now));
  assert.equal(isAskCrmOpenOppsDash(compact), true);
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
    "which deals are in the pipeline?",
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

  const marked = compactOpenOppsDashForAsk(
    buildOpenOpportunitiesDash(dashboardBookOpps(), new Date("2026-10-23T16:00:00.000Z"))
  );
  const cloned = JSON.parse(JSON.stringify(marked));
  assert.equal(hasAskCrmOpenOppsDashProvenance([cloned]), false);
  const nullScope = applyAskSalesFinalAnswer(
    "which deals are in the pipeline?",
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
  const compact = compactOpenOppsDashForAsk(buildOpenOpportunitiesDash(dashboardBookOpps().concat([orphan]), now));
  const answer = renderAskCrmPipelineFromPayloads([compact], { scope: salespersonScope() });
  assert.ok(answer);
  assert.match(answer, /\$246,400/);
  assert.match(answer, /\$163,230/);
  assert.doesNotMatch(answer, /Orphan Deal/);
  assert.doesNotMatch(answer, /\$50,000/);
});
