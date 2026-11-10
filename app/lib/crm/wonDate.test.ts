import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCrmSalesHome } from "./home";
import { buildOpenOpportunitiesDash } from "./opportunitiesDash";
import { buildCrmCoaching } from "./coachingModel";
import { markStaleOpportunities } from "./stalePipeline";
import type { CrmOpportunity } from "./opportunityModel";
import { asCrmDateColumn, parseDateField, textField } from "./opportunityModel";
import { mapOpportunity } from "./opportunities";
import {
  applyOpportunityWonAt,
  crmWonNyDate,
  crmWonNyMonth,
  OPPORTUNITY_WON_DATE_FALLBACK,
  opportunityWonMonth,
  opportunityWonOn,
  wonAtByOpportunityId,
} from "./wonDate";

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
    actualCloseDate: "",
    ...partial,
  } as CrmOpportunity;
}

/** Mutant B: expected close used instead of the win date. */
function opportunityWonOnMutantExpectedClose(row: { closeDate?: string | null; wonAt?: string | null }): string {
  if (row.closeDate) return String(row.closeDate).slice(0, 10);
  return String(row.wonAt || "").slice(0, 10);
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
  assert.equal(opportunityWonMonth(electric), "2026-09");
  assert.notEqual(opportunityWonMonth(electric), "2026-10");
  assert.match(OPPORTUNITY_WON_DATE_FALLBACK, /expected close/);

  const dash = buildOpenOpportunitiesDash([electric], OCTOBER);
  assert.equal(dash.month, "2026-10");
  assert.equal(dash.wonMtd.count, 0);
  assert.equal(dash.wonMtd.amount, 0);

  const september = buildOpenOpportunitiesDash([electric], new Date("2026-09-30T16:00:00.000Z"));
  assert.equal(september.wonMtd.count, 1);
  assert.equal(september.wonMtd.amount, 42000);

  const home = buildCrmSalesHome({ opportunities: [electric], now: OCTOBER });
  assert.equal(home.monthLabel, "October");
  assert.equal(home.wonAmountLabel, "$0");

  const homeSep = buildCrmSalesHome({
    opportunities: [electric],
    now: new Date("2026-09-22T16:00:00.000Z"),
  });
  assert.equal(homeSep.wonAmountLabel, "$42,000");

  const coaching = buildCrmCoaching({
    opportunities: markStaleOpportunities([electric], { days: 14, asOf: "2026-10-23" }),
    followUps: [],
    salespeople: [],
    asOf: "2026-10-23",
    now: OCTOBER,
  });
  assert.equal(coaching.conversion.wonMtd.count, 0);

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

test("latest opportunity.won wins; ET 02:30Z is the previous NY day", function () {
  assert.equal(crmWonNyDate("2026-09-23T02:30:00.000Z"), "2026-09-22");
  assert.equal(crmWonNyMonth("2026-09-23T02:30:00.000Z"), "2026-09");
  const map = wonAtByOpportunityId([
    {
      eventType: "opportunity.won",
      entityType: "opportunity",
      entityId: "mr-electric",
      createdAt: "2026-08-01T12:00:00.000Z",
    },
    {
      eventType: "opportunity.won",
      entityType: "opportunity",
      entityId: "mr-electric",
      createdAt: "2026-09-23T02:30:00.000Z",
    },
  ]);
  assert.equal(map["mr-electric"], "2026-09-22");
  const attached = applyOpportunityWonAt(
    [opp({ id: "mr-electric", stage: "Won", name: "M.R. ELECTRIC", wonAt: "", closeDate: "2026-10-18" })],
    map
  )[0];
  assert.equal(attached.wonAt, "2026-09-22");
  assert.equal(opportunityWonMonth(attached), "2026-09");
});

test("mutant: expected close instead of win date puts the Sep 22 win in October", function () {
  const electric = opp({
    id: "mr-electric",
    stage: "Won",
    name: "M.R. ELECTRIC",
    wonAt: "2026-09-22",
    closeDate: "2026-10-18",
  });
  assert.equal(opportunityWonOnMutantExpectedClose(electric).slice(0, 7), "2026-10");
  assert.equal(opportunityWonMonth(electric), "2026-09");
  assert.notEqual(opportunityWonOnMutantExpectedClose(electric).slice(0, 7), opportunityWonMonth(electric));
});

test("without a win event, monthly wins fall back to expected close", function () {
  const noAudit = opp({
    id: "no-event",
    stage: "Won",
    name: "No audit",
    wonAt: "",
    closeDate: "2026-10-18",
  });
  assert.equal(opportunityWonOn(noAudit), "2026-10-18");
  const dash = buildOpenOpportunitiesDash([noAudit], OCTOBER);
  assert.equal(dash.wonMtd.count, 1);
  assert.equal(dash.wonMtd.amount, 42000);
});

test("actual_close_date timestamps bucket in New York, not UTC", function () {
  const lateEt = opp({
    id: "ny-stamp",
    stage: "Won",
    name: "NY stamp",
    wonAt: "",
    actualCloseDate: "2026-11-01T03:30:00.000Z",
    closeDate: "2026-11-18",
  });
  assert.equal(parseDateField("2026-11-01T03:30:00.000Z"), "2026-11-01");
  assert.equal(opportunityWonOn(lateEt), "2026-10-31");
  assert.equal(opportunityWonMonth(lateEt), "2026-10");
  const dateOnly = opp({
    id: "date-only",
    stage: "Won",
    name: "Date only",
    wonAt: "",
    actualCloseDate: "2026-09-05",
    closeDate: "2026-10-18",
  });
  assert.equal(opportunityWonOn(dateOnly), "2026-09-05");
});

test("no event, with actual_close_date set: buckets by actual_close_date", function () {
  const actual = opp({
    id: "actual-close",
    stage: "Won",
    name: "Actual close",
    wonAt: "",
    actualCloseDate: "2026-09-05",
    closeDate: "2026-10-18",
  });
  assert.equal(opportunityWonOn(actual), "2026-09-05");
  assert.equal(opportunityWonMonth(actual), "2026-09");
  assert.equal(opportunityWonOn(actual, {}), "2026-09-05");
  const dash = buildOpenOpportunitiesDash([actual], new Date("2026-09-30T16:00:00.000Z"));
  assert.equal(dash.wonMtd.count, 1);
  assert.equal(dash.wonMtd.amount, 42000);
  const oct = buildOpenOpportunitiesDash([actual], OCTOBER);
  assert.equal(oct.wonMtd.count, 0);
});

test("no event and no actual_close_date: buckets by closeDate", function () {
  const expected = opp({
    id: "expected-close",
    stage: "Won",
    name: "Expected close",
    wonAt: "",
    actualCloseDate: "",
    closeDate: "2026-10-18",
  });
  assert.equal(opportunityWonOn(expected), "2026-10-18");
  assert.equal(opportunityWonMonth(expected), "2026-10");
  assert.equal(opportunityWonOn(expected, {}), "2026-10-18");
});

test("an event present beats actual_close_date", function () {
  const row = opp({
    id: "event-beats-actual",
    stage: "Won",
    name: "Event wins",
    wonAt: "2026-09-22",
    actualCloseDate: "2026-08-01",
    closeDate: "2026-10-18",
  });
  assert.equal(opportunityWonOn(row), "2026-09-22");
  assert.equal(opportunityWonMonth(row), "2026-09");
  assert.equal(opportunityWonOn(row, { "event-beats-actual": "2026-09-22" }), "2026-09-22");
  const attached = applyOpportunityWonAt([row], { "event-beats-actual": "2026-09-22" })[0];
  assert.equal(attached.wonAt, "2026-09-22");
  assert.equal(attached.actualCloseDate, "2026-08-01");
  assert.equal(opportunityWonMonth(attached), "2026-09");
});

/** Mutant: skip actual_close_date and jump to expected close. */
function opportunityWonOnMutantSkipActualClose(row: {
  wonAt?: string | null;
  actualCloseDate?: string | null;
  closeDate?: string | null;
}): string {
  if (row.wonAt) return String(row.wonAt).slice(0, 10);
  return String(row.closeDate || "").slice(0, 10);
}

test("mutant: skipping actual_close_date puts a Sep actual close in October", function () {
  const row = opp({
    id: "skip-actual",
    stage: "Won",
    name: "Skip actual",
    wonAt: "",
    actualCloseDate: "2026-09-05",
    closeDate: "2026-10-18",
  });
  assert.equal(opportunityWonOnMutantSkipActualClose(row).slice(0, 7), "2026-10");
  assert.equal(opportunityWonMonth(row), "2026-09");
  assert.notEqual(opportunityWonOnMutantSkipActualClose(row).slice(0, 7), opportunityWonMonth(row));
});

test("every won-by-month call site uses opportunityWonMonth from wonDate", function () {
  const home = readFileSync(join(here, "home.ts"), "utf8");
  const dash = readFileSync(join(here, "opportunitiesDash.ts"), "utf8");
  const coaching = readFileSync(join(here, "coachingModel.ts"), "utf8");
  const loaders = readFileSync(join(here, "opportunities.ts"), "utf8");
  const audit = readFileSync(join(here, "audit.ts"), "utf8");
  assert.match(home, /opportunityWonMonth/);
  assert.match(dash, /opportunityWonMonth/);
  assert.match(coaching, /opportunityWonMonth/);
  assert.match(loaders, /applyOpportunityWonAt|listCrmOpportunityWonDates/);
  assert.match(loaders, /listCrmOpportunityWonDates\(opts\.tenantId,\s*ids\)/);
  assert.match(loaders, /ident\(col\) \+ "::text AS "/);
  assert.match(loaders, /sqlOrNull\(cols\.actualCloseDate, "o", "actual_close_date"\)/);
  assert.match(loaders, /actualCloseDate:\s*asCrmDateColumn\(row\.actual_close_date\)/);
  assert.match(loaders, /closeDate:\s*asCrmDateColumn\(row\.close_date\)/);
  assert.match(loaders, /wonAt:\s*textField\(row\.won_at\)/);
  assert.doesNotMatch(loaders, /wonAt:\s*asCrmDateColumn\(row\.won_at\)/);
  assert.match(audit, /DISTINCT ON/);
  assert.match(audit, /ident\(createdCol\)\} DESC/);
  assert.match(audit, /ANY\(\$/);
  assert.match(audit, /::text\[\]/);
  assert.match(audit, /\[crm-won-dates\]/);
  assert.doesNotMatch(home, /function closedOn/);
  assert.doesNotMatch(dash, /function closedOnDate/);
});

test("cross-month re-win: latest opportunity.won wins over a stale won_at column", function () {
  const stale = opp({
    id: "mr-electric",
    stage: "Won",
    name: "M.R. ELECTRIC",
    wonAt: "2026-08-15",
    closeDate: "2026-10-18",
  });
  const map = { "mr-electric": "2026-09-22" };
  assert.equal(opportunityWonOn(stale, map), "2026-09-22");
  assert.equal(opportunityWonMonth(stale, map), "2026-09");
  assert.equal(opportunityWonOn(stale, {}), "2026-10-18");
  const attached = applyOpportunityWonAt([stale], map)[0];
  assert.equal(attached.wonAt, "2026-09-22");
  assert.equal(opportunityWonOn(attached), "2026-09-22");
  assert.equal(opportunityWonMonth(attached), "2026-09");
  const cleared = applyOpportunityWonAt([stale], {})[0];
  assert.equal(cleared.wonAt, "");
  assert.equal(opportunityWonOn(cleared), "2026-10-18");

  function mutantKeepStaleColumn(
    rows: typeof stale[],
    wonAtById: Record<string, string>
  ) {
    return rows.map(function (row) {
      if (row.wonAt) return row;
      return Object.assign({}, row, { wonAt: wonAtById[row.id] || "" });
    });
  }
  const mutant = mutantKeepStaleColumn([stale], map)[0];
  assert.equal(opportunityWonMonth(mutant), "2026-08");
  assert.notEqual(opportunityWonMonth(mutant), opportunityWonMonth(attached));
});

test("NY month boundaries and Mar/Nov DST shifts bucket by America/New_York", function () {
  assert.equal(crmWonNyDate("2026-10-31T23:30:00-04:00"), "2026-10-31");
  assert.equal(crmWonNyMonth("2026-10-31T23:30:00-04:00"), "2026-10");
  assert.equal(crmWonNyDate("2026-11-01T00:30:00-04:00"), "2026-11-01");
  assert.equal(crmWonNyMonth("2026-11-01T00:30:00-04:00"), "2026-11");
  assert.equal(crmWonNyDate("2026-11-01T03:30:00.000Z"), "2026-10-31");
  assert.equal(crmWonNyDate("2026-11-01T04:30:00.000Z"), "2026-11-01");

  assert.equal(crmWonNyDate("2026-03-08T01:30:00-05:00"), "2026-03-08");
  assert.equal(crmWonNyDate("2026-03-08T03:30:00-04:00"), "2026-03-08");
  assert.equal(crmWonNyDate("2026-03-08T06:30:00.000Z"), "2026-03-08");
  assert.equal(crmWonNyDate("2026-03-08T07:30:00.000Z"), "2026-03-08");
  assert.equal(crmWonNyDate("2026-03-07T23:30:00-05:00"), "2026-03-07");
  assert.equal(crmWonNyMonth("2026-03-07T23:30:00-05:00"), "2026-03");

  assert.equal(crmWonNyDate("2026-11-01T01:30:00-04:00"), "2026-11-01");
  assert.equal(crmWonNyDate("2026-11-01T01:30:00-05:00"), "2026-11-01");
  assert.equal(crmWonNyDate("2026-11-01T02:30:00-05:00"), "2026-11-01");
  assert.equal(crmWonNyMonth("2026-10-31T23:30:00-04:00"), "2026-10");
  assert.notEqual(crmWonNyMonth("2026-10-31T23:30:00-04:00"), crmWonNyMonth("2026-11-01T00:30:00-04:00"));
});

function mappedWin(row: Record<string, unknown>): CrmOpportunity {
  const mapped = mapOpportunity(row);
  assert.ok(mapped);
  return mapped;
}

test("Neon DATE at UTC midnight through mapOpportunity stays in September", function () {
  const midnight = new Date("2026-09-01T00:00:00Z");
  const fromDate = mappedWin({
    id: "neon-date",
    stage: "Won",
    actual_close_date: midnight,
    close_date: "2026-10-18",
  });
  assert.equal(fromDate.actualCloseDate, "2026-09-01");
  assert.equal(opportunityWonOn(fromDate), "2026-09-01");
  assert.equal(opportunityWonMonth(fromDate), "2026-09");

  const fromString = mappedWin({
    id: "date-string",
    stage: "Won",
    actual_close_date: "2026-09-01",
    close_date: "2026-10-18",
  });
  assert.equal(fromString.actualCloseDate, "2026-09-01");
  assert.equal(opportunityWonOn(fromString), "2026-09-01");
  assert.equal(opportunityWonMonth(fromString), "2026-09");

  const fromStamp = mappedWin({
    id: "timestamptz",
    stage: "Won",
    actual_close_date: "2026-11-01T03:30:00Z",
    close_date: "2026-11-18",
  });
  assert.equal(fromStamp.actualCloseDate, "2026-11-01T03:30:00Z");
  assert.equal(opportunityWonOn(fromStamp), "2026-10-31");
  assert.equal(opportunityWonMonth(fromStamp), "2026-10");

  const closeMidnight = mappedWin({
    id: "close-midnight",
    stage: "Won",
    close_date: new Date("2026-09-01T00:00:00Z"),
  });
  assert.equal(closeMidnight.closeDate, "2026-09-01");
  assert.equal(opportunityWonMonth(closeMidnight), "2026-09");
});

test("won_at timestamptz at UTC midnight buckets in New York, not as a DATE", function () {
  const fromWonAt = mappedWin({
    id: "won-at-midnight",
    stage: "Won",
    won_at: new Date("2026-11-01T00:00:00Z"),
    close_date: "2026-11-18",
  });
  assert.equal(fromWonAt.wonAt, "2026-11-01T00:00:00.000Z");
  assert.equal(opportunityWonOn(fromWonAt), "2026-10-31");
  assert.equal(opportunityWonMonth(fromWonAt), "2026-10");
});

/** Mutant: textField(Date) → ISO Z, then crmWonNyDate NY-shifts to the previous day. */
function mapOpportunityMutantDropMidnight(row: Record<string, unknown>): CrmOpportunity {
  return {
    id: String(row.id || ""),
    nteCustomerId: "",
    accountName: "",
    accountHref: null,
    contactId: "",
    name: "Mutant",
    stage: "Won",
    stageRaw: "Won",
    amount: 42000,
    closeDate: parseDateField(row.close_date),
    probability: null,
    owner: "",
    notes: "",
    lostReason: "",
    nextAction: "",
    nextActionDue: "",
    quoteCount: 0,
    createdAt: "",
    updatedAt: "",
    wonAt: parseDateField(row.won_at),
    actualCloseDate: textField(row.actual_close_date),
  };
}

test("mutant: dropping UTC-midnight handling puts a Sep 1 DATE in August", function () {
  const row = {
    id: "midnight-mutant",
    stage: "Won",
    actual_close_date: new Date("2026-09-01T00:00:00Z"),
    close_date: "2026-10-18",
  };
  const mutant = mapOpportunityMutantDropMidnight(row);
  const real = mappedWin(row);
  assert.equal(textField(row.actual_close_date), "2026-09-01T00:00:00.000Z");
  assert.equal(crmWonNyDate(mutant.actualCloseDate || ""), "2026-08-31");
  assert.equal(opportunityWonMonth(mutant), "2026-08");
  assert.equal(opportunityWonMonth(real), "2026-09");
  assert.notEqual(opportunityWonMonth(mutant), opportunityWonMonth(real));
  assert.equal(asCrmDateColumn(row.actual_close_date), "2026-09-01");
});
