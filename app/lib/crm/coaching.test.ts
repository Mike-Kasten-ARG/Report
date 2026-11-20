import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canViewCrmManagerExceptions, resolveCrmBookScope } from "../auth/crmRoles";
import type { CrmOpportunity } from "./opportunityModel";
import { markStaleOpportunities } from "./stalePipeline";
import {
  CRM_COACHING_API,
  CRM_COACHING_HREF,
  buildCrmCoaching,
  canViewCrmCoaching,
  coachingEmptyCopy,
  compactCrmCoachingForAsk,
  followUpCompliance,
  pastNextAction,
  salespersonInManagerBook,
  salespeopleInManagerBook,
} from "./coachingModel";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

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
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "",
    ...partial,
  };
}

test("manager and master can view coaching; salesperson cannot", function () {
  assert.equal(canViewCrmCoaching({ role: "manager" }), true);
  assert.equal(canViewCrmCoaching({ role: "master" }), true);
  assert.equal(canViewCrmCoaching({ role: "salesperson" }), false);
  assert.equal(canViewCrmCoaching(null), false);
  assert.equal(canViewCrmCoaching(resolveCrmBookScope({ isMaster: true })), true);
  assert.equal(
    canViewCrmCoaching(resolveCrmBookScope({ isMaster: false, rows: [{ slsman: "H", role: "manager" }] })),
    true
  );
  assert.equal(canViewCrmCoaching(resolveCrmBookScope({ rows: [{ slsman: "CT", role: "salesperson" }] })), false);
  assert.equal(canViewCrmCoaching({ role: "manager" }), canViewCrmManagerExceptions({ role: "manager" }));
});

test("team manager book keeps only matching salesperson codes", function () {
  const people = [
    { userId: "u-h", username: "pat", slsman: ["H"] },
    { userId: "u-ct", username: "lee", slsman: ["CT"] },
  ];
  const team = resolveCrmBookScope({ rows: [{ slsman: "H", role: "manager" }] });
  assert.equal(salespersonInManagerBook(people[0], team), true);
  assert.equal(salespersonInManagerBook(people[1], team), false);
  assert.deepEqual(
    salespeopleInManagerBook(people, team).map(function (row) {
      return row.username;
    }),
    ["pat"]
  );
  const full = resolveCrmBookScope({ rows: [{ slsman: "*", role: "manager" }] });
  assert.equal(salespeopleInManagerBook(people, full).length, 2);
});

test("past next-action is open deals with a due date before as-of", function () {
  assert.equal(pastNextAction({ nextActionDue: "2026-09-10", stage: "Lead", asOf: "2026-09-18" }), true);
  assert.equal(pastNextAction({ nextActionDue: "2026-09-18", stage: "Quote", asOf: "2026-09-18" }), false);
  assert.equal(pastNextAction({ nextActionDue: "2026-09-20", stage: "Lead", asOf: "2026-09-18" }), false);
  assert.equal(pastNextAction({ nextActionDue: "2026-09-10", stage: "Won", asOf: "2026-09-18" }), false);
  assert.equal(pastNextAction({ nextActionDue: "", stage: "Lead", asOf: "2026-09-18" }), false);
});

test("follow-up compliance is on-time (today + upcoming) ÷ all due items", function () {
  const stats = followUpCompliance([{ due: "overdue" }, { due: "today" }, { due: "upcoming" }, { due: "overdue" }]);
  assert.equal(stats.overdue, 2);
  assert.equal(stats.dueToday, 1);
  assert.equal(stats.upcoming, 1);
  assert.equal(stats.onTime, 2);
  assert.equal(stats.total, 4);
  assert.equal(stats.compliancePct, 50);
  assert.equal(followUpCompliance([]).compliancePct, null);
});

test("coaching payload: conversion, coverage without targets, stale, compliance, leaderboard", function () {
  const asOf = "2026-09-18";
  const now = new Date("2026-09-18T16:00:00.000Z");
  const marked = markStaleOpportunities(
    [
      opp({
        id: "1",
        name: "Quiet lead",
        stage: "Lead",
        amount: 1000,
        owner: "H",
        createdAt: "2026-08-01T00:00:00.000Z",
        nextAction: "Call",
        nextActionDue: "2026-09-10",
      }),
      opp({
        id: "2",
        name: "Live quote",
        stage: "Quote",
        amount: 4000,
        owner: "H",
        probability: 50,
        createdAt: "2026-09-15T00:00:00.000Z",
        nextActionDue: "2026-09-20",
      }),
      opp({
        id: "3",
        name: "Won deal",
        stage: "Won",
        amount: 8000,
        owner: "H",
        closeDate: "2026-09-10",
        createdAt: "2026-08-01T00:00:00.000Z",
      }),
      opp({
        id: "4",
        name: "Lost deal",
        stage: "Lost",
        amount: 2000,
        owner: "CT",
        closeDate: "2026-09-08",
        createdAt: "2026-08-01T00:00:00.000Z",
      }),
    ],
    { lastActivityById: { "2": "2026-09-16T12:00:00.000Z" }, days: 14, asOf: asOf }
  );
  const payload = buildCrmCoaching({
    opportunities: marked,
    followUps: [
      {
        id: "f1",
        tenantId: "t",
        accountCustNum: "1001",
        accountId: "1001",
        nteCustomerId: "1001",
        account_id: "1001",
        opportunityId: "1",
        type: "call",
        body: "Call back",
        followUpAt: "2026-09-10T12:00:00.000Z",
        follow_up_at: "2026-09-10T12:00:00.000Z",
        date: "2026-09-10",
        createdBy: "pat",
        createdAt: "2026-09-01T00:00:00.000Z",
        href: "/crm/opportunities/1",
        kind: "call",
        label: "Call",
        due: "overdue",
      },
      {
        id: "f2",
        tenantId: "t",
        accountCustNum: "1002",
        accountId: "1002",
        nteCustomerId: "1002",
        account_id: "1002",
        opportunityId: "2",
        type: "email",
        body: "Send quote",
        followUpAt: "2026-09-18T12:00:00.000Z",
        follow_up_at: "2026-09-18T12:00:00.000Z",
        date: "2026-09-18",
        createdBy: "pat",
        createdAt: "2026-09-01T00:00:00.000Z",
        href: "/crm/opportunities/2",
        kind: "email",
        label: "Email",
        due: "today",
      },
    ],
    salespeople: [
      { userId: "u-h", username: "pat", slsman: ["H"] },
      { userId: "u-ct", username: "lee", slsman: ["CT"] },
    ],
    scope: resolveCrmBookScope({ rows: [{ slsman: "H", role: "manager" }, { slsman: "CT", role: "manager" }] }),
    staleDays: 14,
    asOf: asOf,
    now: now,
  });

  assert.equal(payload.hasTargets, false);
  assert.equal(payload.scopeMode, "team");
  assert.equal(payload.conversion.leads, 4);
  assert.equal(payload.conversion.quoteReached, 2);
  assert.equal(payload.conversion.won, 1);
  assert.equal(payload.conversion.quoteOfLeadsPct, 50);
  assert.equal(payload.conversion.wonOfLeadsPct, 25);
  assert.equal(payload.conversion.wonMtd.count, 1);
  assert.equal(payload.conversion.funnel.lead.count, 1);
  assert.equal(payload.conversion.funnel.quote.count, 1);
  assert.equal(payload.conversion.funnel.won.amount, 8000);
  assert.equal(payload.coverage.open.amount, 5000);
  assert.match(payload.coverage.note, /No quota or capacity table/);
  assert.equal(payload.stale.idleCount, 1);
  assert.equal(payload.stale.pastNextActionCount, 1);
  assert.equal(payload.stale.needsAttentionCount, 1);
  assert.equal(payload.stale.opportunities[0].id, "1");
  assert.equal(payload.stale.opportunities[0].pastNextAction, true);
  assert.equal(payload.followUps.overdue, 1);
  assert.equal(payload.followUps.onTime, 1);
  assert.equal(payload.followUps.compliancePct, 50);
  assert.equal(payload.salespeople[0].username, "pat");
  assert.equal(payload.salespeople[0].wonMtdAmount, 8000);
  assert.equal(payload.salespeople[0].winRatePct, 100);
  assert.equal(payload.salespeople[0].staleCount, 1);
  assert.equal(payload.salespeople[0].overdueFollowUps, 1);
  const lee = payload.salespeople.filter(function (row) {
    return row.username === "lee";
  })[0];
  assert.ok(lee);
  assert.equal(lee.lostMtdCount, 1);
  assert.equal(lee.winRatePct, 0);

  const compact = compactCrmCoachingForAsk(payload);
  assert.equal(compact.href, "/crm/coaching");
  assert.equal(compact.coverage.hasTargets, false);
  assert.equal(compact.followUps.compliancePct, 50);
  assert.equal(compact.salespeople[0].username, "pat");
  assert.match(payload.identityNote, /canonical rep/);
  assert.equal(payload.salespeople.length, 2);
});

test("same crm_user_salesman user rolls CT + H owners into one leaderboard row", function () {
  const asOf = "2026-09-18";
  const now = new Date("2026-09-18T16:00:00.000Z");
  const marked = markStaleOpportunities(
    [
      opp({
        id: "1",
        name: "H open",
        stage: "Lead",
        amount: 1000,
        owner: "H",
        createdAt: "2026-09-15T00:00:00.000Z",
      }),
      opp({
        id: "2",
        name: "CT won",
        stage: "Won",
        amount: 5000,
        owner: "CT",
        closeDate: "2026-09-10",
        createdAt: "2026-08-01T00:00:00.000Z",
      }),
      opp({
        id: "3",
        name: "CT open",
        stage: "Quote",
        amount: 2000,
        owner: "ct",
        probability: 50,
        createdAt: "2026-09-16T00:00:00.000Z",
      }),
    ],
    { lastActivityById: { "1": "2026-09-16T12:00:00.000Z", "3": "2026-09-16T12:00:00.000Z" }, days: 14, asOf: asOf }
  );
  const payload = buildCrmCoaching({
    opportunities: marked,
    followUps: [],
    salespeople: [{ userId: "u-chris", username: "chris", slsman: ["CT", "H"] }],
    scope: resolveCrmBookScope({ isMaster: true }),
    staleDays: 14,
    asOf: asOf,
    now: now,
  });
  assert.equal(payload.salespeople.length, 1);
  assert.equal(payload.salespeople[0].username, "chris");
  assert.deepEqual(payload.salespeople[0].slsman, ["CT", "H"]);
  assert.equal(payload.salespeople[0].wonMtdAmount, 5000);
  assert.equal(payload.salespeople[0].openAmount, 3000);
  assert.equal(payload.salespeople[0].openCount, 2);
  assert.equal(payload.coverage.byOwner.length, 1);
  assert.equal(payload.coverage.byOwner[0].amount, 3000);
});

test("seeded yb / CT / H aliases roll up even across split identity rows", function () {
  const asOf = "2026-09-18";
  const now = new Date("2026-09-18T16:00:00.000Z");
  const marked = markStaleOpportunities(
    [
      opp({
        id: "1",
        name: "yb lead",
        stage: "Lead",
        amount: 1200,
        owner: "yb",
        createdAt: "2026-09-15T00:00:00.000Z",
      }),
      opp({
        id: "2",
        name: "CT won",
        stage: "Won",
        amount: 4000,
        owner: "CT",
        closeDate: "2026-09-08",
        createdAt: "2026-08-01T00:00:00.000Z",
      }),
      opp({
        id: "3",
        name: "H quote",
        stage: "Quote",
        amount: 2500,
        owner: "H",
        probability: 40,
        createdAt: "2026-09-16T00:00:00.000Z",
      }),
    ],
    { lastActivityById: { "1": "2026-09-16T12:00:00.000Z", "3": "2026-09-16T12:00:00.000Z" }, days: 14, asOf: asOf }
  );
  const payload = buildCrmCoaching({
    opportunities: marked,
    followUps: [
      {
        id: "f-yb",
        tenantId: "t",
        accountCustNum: "1001",
        accountId: "1001",
        nteCustomerId: "1001",
        account_id: "1001",
        opportunityId: "1",
        type: "call",
        body: "Follow",
        followUpAt: "2026-09-10T12:00:00.000Z",
        follow_up_at: "2026-09-10T12:00:00.000Z",
        date: "2026-09-10",
        createdBy: "yb",
        createdAt: "2026-09-01T00:00:00.000Z",
        href: "/crm/opportunities/1",
        kind: "call",
        label: "Call",
        due: "overdue",
      },
    ],
    salespeople: [
      { userId: "u-yb", username: "yb", slsman: ["yb"] },
      { userId: "u-ct", username: "ct-login", slsman: ["CT"] },
      { userId: "u-h", username: "h-login", slsman: ["H"] },
    ],
    tenantCompanyTag: "yb",
    staleDays: 14,
    asOf: asOf,
    now: now,
  });
  assert.equal(payload.salespeople.length, 1);
  assert.equal(payload.salespeople[0].owner, "CT");
  assert.equal(payload.salespeople[0].wonMtdAmount, 4000);
  assert.equal(payload.salespeople[0].openAmount, 3700);
  assert.equal(payload.salespeople[0].overdueFollowUps, 1);
  assert.equal(payload.coverage.byOwner.length, 1);
  assert.equal(payload.coverage.byOwner[0].owner, "CT");
  assert.equal(payload.coverage.byOwner[0].count, 2);
});

test("empty book copy and salesperson gate copy stay off pay language", function () {
  const empty = buildCrmCoaching({ opportunities: [], followUps: [], salespeople: [], asOf: "2026-09-18" });
  assert.equal(empty.empty, true);
  assert.deepEqual(empty.emptyCopy, coachingEmptyCopy("empty-book"));
  assert.match(coachingEmptyCopy("no-book").title, /Managers coach/);
  assert.doesNotMatch(coachingEmptyCopy("no-book").body, /commission|SPIF|payout/i);
});

test("coaching route, API, and UI reuse book-scoped crm_* — no NTE ALTER, no header nav tab", function () {
  const model = read("app/lib/crm/coachingModel.ts");
  const load = read("app/lib/crm/coachingLoad.ts");
  const identity = read("app/lib/crm/salespersonIdentity.ts");
  const api = read("app/api/crm/coaching/route.ts");
  const page = read("app/crm/coaching/page.tsx");
  const ui = read("app/components/crm/CrmCoachingWorkspace.tsx");
  const nav = read("app/lib/crm/nav.ts");
  const home = read("app/crm/page.tsx");
  const salesmanAdmin = read("app/master-settings/crm-salesman/page.tsx");
  const blob = model + load + identity + api + page + ui;
  assert.equal(CRM_COACHING_HREF, "/crm/coaching");
  assert.equal(CRM_COACHING_API, "/api/crm/coaching");
  assert.match(api, /requireCrmCoachingApi/);
  assert.match(api, /Manager or master only|canViewCrmCoaching|requireCrmCoachingApi/);
  assert.match(load, /listCrmOpportunities/);
  assert.match(load, /crmPageError/);
  assert.match(load, /Failed to load coaching workspace/);
  assert.doesNotMatch(load, /crmErrorText/);
  assert.match(load, /listCrmTodayFollowUps/);
  assert.match(load, /attachStalePipeline/);
  assert.match(load, /scope:\s*opts\.scope/);
  assert.match(load, /crm_user_salesman/);
  assert.match(load, /coachingIdentityTenantTag/);
  assert.match(identity, /CRM_REP_IDENTITY_SEEDS/);
  assert.match(identity, /planUserMappings \/ replaceUserCrmSalesman/);
  assert.match(identity, /Do not dual-write/);
  assert.match(salesmanAdmin, /salespersonIdentity/);
  assert.match(page, /canViewCrmCoaching/);
  assert.match(ui, /Pipeline coverage/);
  assert.match(ui, /Follow-up compliance/);
  assert.match(ui, /Performance by salesperson/);
  assert.match(home, /showCoaching: showManagerExceptions/);
  assert.match(nav, /CRM_COACHING_HREF = "\/crm\/coaching"/);
  assert.doesNotMatch(nav, /id: "coaching"/);
  assert.doesNotMatch(blob, /commission|SPIF|payout/i);
  assert.doesNotMatch(blob, /ALTER TABLE/i);
  assert.doesNotMatch(blob, /CREATE TABLE/i);
  assert.doesNotMatch(blob, /Hermes/i);
  assert.doesNotMatch(identity, /ASK_MIKE_ADMIN_NAV/);
  assert.doesNotMatch(load, /FROM public\.nte_/);
  assert.doesNotMatch(api, /FROM public\.nte_/);
});
