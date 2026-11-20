import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CrmOpportunity } from "./opportunityModel";
import {
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_OPPORTUNITIES_HREF,
  CRM_STALE_DAYS_PARAM,
  CRM_STALE_PARAM,
  crmOpportunitiesDashHref,
  crmOpportunitiesHref,
} from "./opportunityRoutes";
import {
  DEFAULT_STALE_DAYS,
  filterStaleOpportunities,
  idleDaysSince,
  isStaleOpenOpportunity,
  markStaleOpportunities,
  parseStaleDays,
  parseStaleOnly,
  resolveLastActivityAt,
  staleBadgeLabel,
  staleBadgeTitle,
  staleDaysFromParams,
  staleEmptyCopy,
  staleFilterHint,
  staleOnlyFromParams,
} from "./stalePipeline";

const here = dirname(fileURLToPath(import.meta.url));

function opp(partial: Partial<CrmOpportunity> & { id: string }): CrmOpportunity {
  return {
    nteCustomerId: "c1",
    accountName: "Acme",
    accountHref: "/crm/accounts/c1",
    contactId: "",
    name: "Forklift",
    stage: "Lead",
    stageRaw: "Lead",
    amount: 1000,
    closeDate: "2026-10-01",
    probability: null,
    owner: "Pat",
    notes: "",
    lostReason: "",
    nextAction: "",
    nextActionDue: "",
    quoteCount: 0,
    createdAt: "2026-08-01T12:00:00.000Z",
    updatedAt: "2026-08-01T12:00:00.000Z",
    ...partial,
  };
}

test("stale days default to 14 and clamp 1–365", function () {
  assert.equal(DEFAULT_STALE_DAYS, 14);
  assert.equal(CRM_STALE_PARAM, "stale");
  assert.equal(CRM_STALE_DAYS_PARAM, "staleDays");
  assert.equal(parseStaleDays(undefined), 14);
  assert.equal(parseStaleDays(""), 14);
  assert.equal(parseStaleDays("nope"), 14);
  assert.equal(parseStaleDays("21"), 21);
  assert.equal(parseStaleDays(7), 7);
  assert.equal(parseStaleDays("0"), 14);
  assert.equal(parseStaleDays("-3"), 14);
  assert.equal(parseStaleDays("400"), 365);
  assert.equal(parseStaleDays("14.9"), 14);
  assert.equal(parseStaleOnly("1"), true);
  assert.equal(parseStaleOnly("true"), true);
  assert.equal(parseStaleOnly("stale"), true);
  assert.equal(parseStaleOnly("0"), false);
  assert.equal(parseStaleOnly(""), false);
  assert.equal(staleOnlyFromParams({ stale: ["1"] }), true);
  assert.equal(staleDaysFromParams({ staleDays: ["21"] }), 21);
  assert.equal(staleDaysFromParams({}), 14);
});

test("last activity prefers crm_activities created_at, else opportunity created_at", function () {
  const fromActivity = resolveLastActivityAt({
    lastActivityAt: "2026-09-10T15:00:00.000Z",
    createdAt: "2026-08-01T12:00:00.000Z",
  });
  assert.equal(fromActivity.lastActivityAt, "2026-09-10T15:00:00.000Z");
  assert.equal(fromActivity.lastActivitySource, "activity");
  const fromCreated = resolveLastActivityAt({ lastActivityAt: "", createdAt: "2026-08-01T12:00:00.000Z" });
  assert.equal(fromCreated.lastActivityAt, "2026-08-01T12:00:00.000Z");
  assert.equal(fromCreated.lastActivitySource, "created");
  const missing = resolveLastActivityAt({ lastActivityAt: "  ", createdAt: "" });
  assert.equal(missing.lastActivityAt, "");
  assert.equal(missing.lastActivitySource, "created");
});

test("idle days use America/New_York calendar dates like CRM #2 Today", function () {
  assert.equal(idleDaysSince("2026-09-04T16:00:00.000Z", "2026-09-18"), 14);
  assert.equal(idleDaysSince("2026-09-05T16:00:00.000Z", "2026-09-18"), 13);
  assert.equal(idleDaysSince("2026-09-18T16:00:00.000Z", "2026-09-18"), 0);
  assert.equal(idleDaysSince("2026-09-18T03:30:00.000Z", "2026-09-18"), 1);
  assert.equal(idleDaysSince("", "2026-09-18"), null);
});

test("open opp is stale at N idle days; Won/Lost never stale", function () {
  const asOf = "2026-09-18";
  assert.equal(
    isStaleOpenOpportunity({
      stage: "Lead",
      lastActivityAt: "2026-09-04T16:00:00.000Z",
      createdAt: "2026-08-01T12:00:00.000Z",
      days: 14,
      asOf: asOf,
    }),
    true
  );
  assert.equal(
    isStaleOpenOpportunity({
      stage: "Quote",
      lastActivityAt: "2026-09-05T16:00:00.000Z",
      createdAt: "2026-08-01T12:00:00.000Z",
      days: 14,
      asOf: asOf,
    }),
    false
  );
  assert.equal(
    isStaleOpenOpportunity({
      stage: "Lead",
      lastActivityAt: "",
      createdAt: "2026-08-01T12:00:00.000Z",
      days: 14,
      asOf: asOf,
    }),
    true
  );
  assert.equal(
    isStaleOpenOpportunity({
      stage: "Lead",
      lastActivityAt: "2026-09-10T16:00:00.000Z",
      createdAt: "2026-08-01T12:00:00.000Z",
      days: 7,
      asOf: asOf,
    }),
    true
  );
  assert.equal(
    isStaleOpenOpportunity({
      stage: "Won",
      lastActivityAt: "2026-08-01T12:00:00.000Z",
      createdAt: "2026-08-01T12:00:00.000Z",
      days: 14,
      asOf: asOf,
    }),
    false
  );
  assert.equal(
    isStaleOpenOpportunity({
      stage: "Lost",
      lastActivityAt: "",
      createdAt: "2026-08-01T12:00:00.000Z",
      days: 14,
      asOf: asOf,
    }),
    false
  );
  assert.equal(
    isStaleOpenOpportunity({
      stage: "Lead",
      lastActivityAt: "",
      createdAt: "",
      days: 14,
      asOf: asOf,
    }),
    true
  );
});

test("mark + filter stale-only keeps recent activity off the stale list", function () {
  const rows = [
    opp({ id: "stale", stage: "Lead", createdAt: "2026-08-01T12:00:00.000Z" }),
    opp({ id: "fresh", stage: "Quote", createdAt: "2026-08-01T12:00:00.000Z" }),
    opp({ id: "won", stage: "Won", createdAt: "2026-08-01T12:00:00.000Z" }),
  ];
  const marked = markStaleOpportunities(rows, {
    lastActivityById: {
      stale: "2026-09-01T15:00:00.000Z",
      fresh: "2026-09-16T15:00:00.000Z",
    },
    days: 14,
    asOf: "2026-09-18",
  });
  assert.equal(marked[0].stale, true);
  assert.equal(marked[0].lastActivitySource, "activity");
  assert.equal(marked[0].idleDays, 17);
  assert.equal(marked[1].stale, false);
  assert.equal(marked[1].idleDays, 2);
  assert.equal(marked[2].stale, false);
  const only = filterStaleOpportunities(marked, true);
  assert.deepEqual(
    only.map(function (row) {
      return row.id;
    }),
    ["stale"]
  );
  assert.equal(filterStaleOpportunities(marked, false).length, 3);
  assert.match(staleBadgeLabel(marked[0]), /Stale · 17d/);
  assert.match(staleBadgeTitle(marked[0]), /Last call, email, or note/);
  assert.match(staleEmptyCopy(), /idle/i);
  assert.match(staleFilterHint(14), /14 days/);
  assert.doesNotMatch(staleFilterHint(14), /commission/i);
});

test("opportunity hrefs carry stale + staleDays query params", function () {
  assert.equal(crmOpportunitiesHref({ stale: true }), CRM_OPPORTUNITIES_HREF + "?stale=1");
  assert.equal(crmOpportunitiesHref({ stale: true, staleDays: 14 }), CRM_OPPORTUNITIES_HREF + "?stale=1");
  assert.equal(crmOpportunitiesHref({ q: "acme", stale: true, staleDays: 21 }), "/crm/opportunities?q=acme&stale=1&staleDays=21");
  assert.equal(crmOpportunitiesHref({ staleDays: 21 }), "/crm/opportunities?staleDays=21");
  assert.equal(crmOpportunitiesDashHref({ stale: true, staleDays: 30 }), CRM_OPPORTUNITIES_DASH_HREF + "?stale=1&staleDays=30");
  assert.equal(crmOpportunitiesDashHref({}), CRM_OPPORTUNITIES_DASH_HREF);
});

test("stale pipeline reuses crm_activities last-touch and never invents a second source", function () {
  const model = readFileSync(join(here, "stalePipeline.ts"), "utf8");
  const load = readFileSync(join(here, "stalePipelineLoad.ts"), "utf8");
  const mvp = readFileSync(join(here, "activitiesMvp.ts"), "utf8");
  const page = readFileSync(join(here, "../../crm/opportunities/page.tsx"), "utf8");
  const dash = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  const table = readFileSync(join(here, "../../crm/opportunities/OpenOpportunitiesTable.tsx"), "utf8");
  const filter = readFileSync(join(here, "../../crm/opportunities/StalePipelineFilter.tsx"), "utf8");
  const api = readFileSync(join(here, "../../api/crm/opportunities/route.ts"), "utf8");
  const badge = readFileSync(join(here, "../../components/crm/OpportunityStaleBadge.tsx"), "utf8");
  const help = readFileSync(join(here, "../help/crm/openOpps.ts"), "utf8");

  const cleanedModel = model.replace(/hard rule: no commission[^\n]*/gi, "");
  const routes = readFileSync(join(here, "opportunityRoutes.ts"), "utf8");
  assert.doesNotMatch(routes, /from ["']\.\/stalePipeline["']/);
  assert.match(model, /crm_activities\.created_at/);
  assert.match(model, /call \/ email \/ note/);
  assert.doesNotMatch(model, /from ["']@neondatabase|getCrmSql\(|process\.env\.CRM_DATABASE_URL/);
  assert.doesNotMatch(model, /CREATE TABLE|ALTER TABLE/i);
  assert.doesNotMatch(cleanedModel, /commission/i);
  assert.doesNotMatch(model, /Hermes/i);

  const cleanedLoad = load.replace(/hard rule: no commission[^\n]*/gi, "");
  assert.match(load, /lastActivityAtByOpportunityIds/);
  assert.match(load, /from ["']\.\/activitiesMvp["']/);
  assert.match(load, /scope:\s*opts\.scope/);
  assert.match(load, /scope: CrmBookScope/);
  assert.doesNotMatch(load, /CREATE TABLE|ALTER TABLE/i);
  assert.doesNotMatch(load, /NTE_/);
  assert.doesNotMatch(cleanedLoad, /commission/i);

  assert.match(mvp, /export async function lastActivityAtByOpportunityIds/);
  assert.match(mvp, /MAX\(.+createdAt/);
  assert.match(mvp, /CRM_ACTIVITIES_TABLE/);
  assert.doesNotMatch(mvp, /CREATE TABLE/i);
  assert.doesNotMatch(mvp, /ALTER TABLE/i);

  assert.match(page, /attachStalePipeline/);
  assert.match(page, /StalePipelineFilter/);
  assert.match(page, /scope: ctx\.scope/);
  assert.match(dash, /attachStalePipeline/);
  assert.match(dash, /scope: ctx\.scope/);
  assert.doesNotMatch(dash, /StalePipelineFilter/);
  assert.doesNotMatch(dash, /OpenOpportunitiesTable/);
  assert.match(table, /OpportunityStaleBadge/);
  assert.match(table, /opp-stale-badge|stale/);
  assert.match(filter, /Stale only/);
  assert.match(filter, /Idle days/);
  assert.match(api, /staleDays/);
  assert.match(api, /attachStalePipeline/);
  assert.match(api, /scope: gated\.scope/);
  assert.match(badge, /opp-stale-badge/);
  assert.match(help, /Stale badge/);
  assert.match(help, /call, email, or note/);
  assert.doesNotMatch(help, /Hermes/i);
  assert.doesNotMatch(help, /NTE_/);
  assert.doesNotMatch(help, /commission/i);
});
