import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCrmSalesHome } from "./home";
import {
  applyOpportunityWonAt,
  OPPORTUNITY_WON_DATE_FALLBACK,
  opportunityWonOn,
  wonAtByOpportunityId,
} from "./opportunityWinDate";
import { buildOpenOpportunitiesDash } from "./opportunitiesDash";
import type { CrmOpportunity } from "./opportunityModel";
import { buildCrmCoaching } from "./coachingModel";
import { markStaleOpportunities } from "./stalePipeline";

const here = dirname(fileURLToPath(import.meta.url));
const OCTOBER = new Date("2026-10-23T16:00:00.000Z");

function opp(partial: Partial<CrmOpportunity> & Pick<CrmOpportunity, "id" | "stage" | "name">): CrmOpportunity {
  return {
    nteCustomerId: "c1",
    accountName: "M.R. ELECTRIC",
    accountHref: "/crm/accounts/c1",
    contactId: "",
    stageRaw: partial.stage,
    amount: 42000,
    closeDate: "2026-10-18",
    probability: null,
    owner: "Sb",
    notes: "",
    lostReason: "",
    nextAction: "",
    nextActionDue: "",
    quoteCount: 0,
    createdAt: "2026-08-01",
    updatedAt: "2026-09-22",
    wonAt: "",
    ...partial,
  };
}

/** Mutant B: expected close used instead of the win date. */
function opportunityWonOnMutantExpectedClose(row: {
  wonAt?: string | null;
  closeDate?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
}): string {
  if (row.closeDate) return String(row.closeDate).slice(0, 10);
  if (row.updatedAt) return String(row.updatedAt).slice(0, 10);
  return String(row.createdAt || "").slice(0, 10);
}

test("a Sep 22 win with expected close Oct 18 counts in September, not October", function () {
  const electric = opp({
    id: "mr-electric",
    stage: "Won",
    name: "M.R. ELECTRIC",
    wonAt: "2026-09-22",
    closeDate: "2026-10-18",
    amount: 42000,
  });
  assert.equal(opportunityWonOn(electric), "2026-09-22");
  assert.equal(opportunityWonOn(electric).slice(0, 7), "2026-09");
  assert.notEqual(opportunityWonOn(electric).slice(0, 7), "2026-10");
  assert.match(OPPORTUNITY_WON_DATE_FALLBACK, /expected close/);

  const fromAudit = applyOpportunityWonAt(
    [opp({ id: "mr-electric", stage: "Won", name: "M.R. ELECTRIC", wonAt: "", closeDate: "2026-10-18" })],
    wonAtByOpportunityId([
      {
        eventType: "opportunity.won",
        entityType: "opportunity",
        entityId: "mr-electric",
        createdAt: "2026-09-22T14:10:00.000Z",
      },
    ])
  )[0];
  assert.equal(fromAudit.wonAt, "2026-09-22");

  const dash = buildOpenOpportunitiesDash([electric], OCTOBER);
  assert.equal(dash.month, "2026-10");
  assert.equal(dash.wonMtd.count, 0);
  assert.equal(dash.wonMtd.amount, 0);

  const september = buildOpenOpportunitiesDash([electric], new Date("2026-09-30T16:00:00.000Z"));
  assert.equal(september.wonMtd.count, 1);
  assert.equal(september.wonMtd.amount, 42000);

  const home = buildCrmSalesHome({
    opportunities: [electric],
    now: OCTOBER,
  });
  assert.equal(home.monthLabel, "October");
  assert.equal(home.wonAmountLabel, "$0");
  assert.equal(home.wonCountLabel, "0 deals");

  const homeSep = buildCrmSalesHome({
    opportunities: [electric],
    now: new Date("2026-09-22T16:00:00.000Z"),
  });
  assert.equal(homeSep.wonAmountLabel, "$42,000");
  assert.equal(homeSep.wonCountLabel, "1 deal");

  const coaching = buildCrmCoaching({
    opportunities: markStaleOpportunities([electric], { days: 14, asOf: "2026-10-23" }),
    followUps: [],
    salespeople: [],
    asOf: "2026-10-23",
    now: OCTOBER,
  });
  assert.equal(coaching.conversion.wonMtd.count, 0);
  assert.equal(coaching.conversion.wonMtd.amount, 0);
  assert.equal(coaching.salespeople[0] && coaching.salespeople[0].wonMtdAmount, 0);

  const coachingSep = buildCrmCoaching({
    opportunities: markStaleOpportunities([electric], { days: 14, asOf: "2026-09-22" }),
    followUps: [],
    salespeople: [],
    asOf: "2026-09-22",
    now: new Date("2026-09-22T16:00:00.000Z"),
  });
  assert.equal(coachingSep.conversion.wonMtd.count, 1);
  assert.equal(coachingSep.conversion.wonMtd.amount, 42000);
});

test("mutant: expected close instead of win date puts the Sep 22 win in October", function () {
  const electric = opp({
    id: "mr-electric",
    stage: "Won",
    name: "M.R. ELECTRIC",
    wonAt: "2026-09-22",
    closeDate: "2026-10-18",
    amount: 42000,
  });
  assert.equal(opportunityWonOnMutantExpectedClose(electric).slice(0, 7), "2026-10");
  assert.equal(opportunityWonOn(electric).slice(0, 7), "2026-09");
  assert.notEqual(
    opportunityWonOnMutantExpectedClose(electric).slice(0, 7),
    opportunityWonOn(electric).slice(0, 7)
  );
});

test("without a win event, monthly wins fall back to expected close", function () {
  const noAudit = opp({
    id: "no-event",
    stage: "Won",
    name: "No audit",
    wonAt: "",
    closeDate: "2026-10-18",
    updatedAt: "",
    createdAt: "2026-08-01",
  });
  assert.equal(opportunityWonOn(noAudit), "2026-10-18");
  const dash = buildOpenOpportunitiesDash([noAudit], OCTOBER);
  assert.equal(dash.wonMtd.count, 1);
  assert.equal(dash.wonMtd.amount, 42000);
});

test("every won-by-month call site uses opportunityWonOn, not expected close first", function () {
  const home = readFileSync(join(here, "home.ts"), "utf8");
  const dash = readFileSync(join(here, "opportunitiesDash.ts"), "utf8");
  const coaching = readFileSync(join(here, "coachingModel.ts"), "utf8");
  const loaders = readFileSync(join(here, "opportunities.ts"), "utf8");
  const audit = readFileSync(join(here, "audit.ts"), "utf8");
  assert.match(home, /opportunityWonOn/);
  assert.match(dash, /opportunityWonOn/);
  assert.match(coaching, /opportunityWonOn/);
  assert.match(loaders, /applyOpportunityWonAt|listCrmOpportunityWonDates/);
  assert.match(audit, /listCrmOpportunityWonDates/);
  assert.doesNotMatch(home, /function closedOn/);
  assert.doesNotMatch(dash, /function closedOnDate/);
  assert.doesNotMatch(coaching, /function closedOnDate/);
});
