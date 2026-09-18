import test from "node:test";
import assert from "node:assert/strict";
import type { CrmOpportunity } from "./opportunityModel";
import {
  DEFAULT_OPEN_STAGE_WEIGHTS,
  agingBucketId,
  buildOpenOpportunitiesDash,
  formatPct,
  openStageWeight,
  weightedAmount,
} from "./opportunitiesDash";

function opp(partial: Partial<CrmOpportunity> & Pick<CrmOpportunity, "id" | "name" | "stage">): CrmOpportunity {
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

test("default weights are Lead 20% / Quote 70% after Qualified was retired", function () {
  assert.equal(DEFAULT_OPEN_STAGE_WEIGHTS.Lead, 20);
  assert.equal(DEFAULT_OPEN_STAGE_WEIGHTS.Quote, 70);
  assert.equal(openStageWeight({ stage: "Lead", probability: null }).weight, 20);
  assert.equal(openStageWeight({ stage: "Quote", probability: null }).weight, 70);
  assert.equal(openStageWeight({ stage: "Quote", probability: 55 }).weight, 55);
  assert.equal(openStageWeight({ stage: "Quote", probability: 55 }).usedProbability, true);
  assert.equal(weightedAmount({ stage: "Lead", probability: null, amount: 1000 }), 200);
  assert.equal(formatPct(12.5), "12.5%");
  assert.equal(formatPct(null), "—");
});

test("open dash KPIs: stages, open $, weighted, won/lost MTD, conversion, aging, owner", function () {
  const now = new Date("2026-09-16T12:00:00.000Z");
  const rows = [
    opp({
      id: "1",
      name: "Lead deal",
      stage: "Lead",
      amount: 1000,
      owner: "Pat",
      createdAt: "2026-09-01",
    }),
    opp({
      id: "2",
      name: "Quoted deal",
      stage: "Quote",
      amount: 4000,
      probability: 50,
      owner: "Pat",
      closeDate: "2026-10-01",
    }),
    opp({
      id: "3",
      name: "Won deal",
      stage: "Won",
      amount: 8000,
      closeDate: "2026-09-10",
      owner: "Sam",
    }),
    opp({
      id: "4",
      name: "Lost deal",
      stage: "Lost",
      amount: 2500,
      updatedAt: "2026-09-05",
      owner: "Sam",
    }),
    opp({
      id: "5",
      name: "Old open",
      stage: "Lead",
      amount: 500,
      createdAt: "2026-01-01",
      owner: "",
    }),
  ];
  const dash = buildOpenOpportunitiesDash(rows, now);
  assert.equal(dash.asOf, "2026-09-16");
  assert.equal(dash.month, "2026-09");
  assert.equal(dash.openByStage.Lead.count, 2);
  assert.equal(dash.openByStage.Lead.amount, 1500);
  assert.equal(dash.openByStage.Quote.count, 1);
  assert.equal(dash.openByStage.Quote.amount, 4000);
  assert.equal(dash.totalOpen.count, 3);
  assert.equal(dash.totalOpen.amount, 5500);
  assert.equal(dash.weightedPipeline.amount, 1000 * 0.2 + 4000 * 0.5 + 500 * 0.2);
  assert.equal(dash.weightedPipeline.usedRowProbability, 1);
  assert.equal(dash.weightedPipeline.usedStageDefault, 2);
  assert.equal(dash.wonMtd.count, 1);
  assert.equal(dash.wonMtd.amount, 8000);
  assert.equal(dash.lostMtd.count, 1);
  assert.equal(dash.lostMtd.amount, 2500);
  assert.equal(dash.conversion.leads, 5);
  assert.equal(dash.conversion.quoteReached, 2);
  assert.equal(dash.conversion.won, 1);
  assert.equal(dash.conversion.quoteOfLeadsPct, 40);
  assert.equal(dash.conversion.wonOfLeadsPct, 20);
  assert.equal(dash.openOpportunities.length, 3);
  assert.equal(dash.byOwner[0].owner, "Pat");
  assert.equal(dash.byOwner[0].count, 2);
  const unassigned = dash.byOwner.filter(function (row) {
    return row.owner === "Unassigned";
  })[0];
  assert.equal(unassigned.count, 1);
  const overdue = dash.aging.filter(function (row) {
    return row.id === "overdue";
  })[0];
  const plus = dash.aging.filter(function (row) {
    return row.id === "d90_plus";
  })[0];
  assert.equal(plus.count, 1);
  assert.equal(agingBucketId({ closeDate: "2026-09-01", createdAt: "" }, "2026-09-16"), "overdue");
  assert.equal(agingBucketId({ closeDate: "2026-09-30", createdAt: "" }, "2026-09-16"), "d0_30");
  assert.ok(overdue);
});

test("won/lost MTD ignores prior months", function () {
  const dash = buildOpenOpportunitiesDash(
    [
      opp({ id: "w", name: "Old win", stage: "Won", amount: 9, closeDate: "2026-08-31" }),
      opp({ id: "l", name: "Old loss", stage: "Lost", amount: 3, createdAt: "2026-07-01" }),
    ],
    new Date("2026-09-16T00:00:00.000Z")
  );
  assert.equal(dash.wonMtd.count, 0);
  assert.equal(dash.lostMtd.count, 0);
  assert.equal(dash.totalOpen.count, 0);
});
