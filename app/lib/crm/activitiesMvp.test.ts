import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CRM_NAV } from "./nav";
import {
  CRM_ACTIVITIES_TABLE,
  CRM_ACTIVITY_TYPES,
  CRM_TODAY_API,
  CRM_TODAY_DUE_FILTERS,
  CRM_TODAY_HREF,
  CRM_TODAY_TZ,
  accountActivitiesApiHref,
  classifyCrmTodayDue,
  compareCrmTodayItems,
  crmActivityComposePlaceholder,
  crmActivityComposeSubmit,
  crmActivityTypeLabel,
  crmFollowUpClientError,
  crmFollowUpHref,
  crmFollowUpHttpStatus,
  crmLocalIsoDate,
  crmMissingColumnError,
  crmNyDateKey,
  followUpDateKey,
  formatCrmDay,
  latestTouchAt,
  mapCrmFollowUpRow,
  nextOpenFollowUpAt,
  opportunityActivitiesApiHref,
  parseCrmActivityType,
  parseCrmTodayDueFilter,
  parseFollowUpAt,
  requireAccountCustNum,
  requireCrmActivityType,
  requireCrmFollowUpBody,
  requireOpportunityId,
  sortFollowUpsNewestFirst,
  splitTodayFollowUps,
  todayEmptyCopy,
  todayItemTitle,
  todaySummaryCopy,
  applyLiveOpportunityStages,
  lookupLiveOpportunityStage,
} from "./activitiesMvpModel";
import { parseCrmFieldFollowUp, todayStageChipValue } from "./fieldPath";
import { parseOpportunityStage } from "./opportunityModel";

const here = dirname(fileURLToPath(import.meta.url));

test("CRM #2 activity types are call | email | note", function () {
  assert.deepEqual(CRM_ACTIVITY_TYPES, ["call", "email", "note"]);
  assert.equal(parseCrmActivityType("call_log"), "call");
  assert.equal(parseCrmActivityType("mail"), "email");
  assert.equal(parseCrmActivityType(""), "note");
  assert.equal(requireCrmActivityType("EMAIL"), "email");
  assert.throws(function () {
    requireCrmActivityType("meeting");
  }, /call, email, or note/);
  assert.equal(crmActivityTypeLabel("call"), "Call");
  assert.match(crmActivityComposePlaceholder("call"), /discuss/i);
  assert.equal(crmActivityComposeSubmit("email"), "Log email");
  assert.equal(requireCrmFollowUpBody("  hi  "), "hi");
  assert.throws(function () {
    requireCrmFollowUpBody("   ");
  }, /required/);
  assert.equal(requireAccountCustNum("  A-1  "), "A-1");
  assert.equal(requireOpportunityId(" opp-9 "), "opp-9");
  assert.throws(function () {
    requireOpportunityId("  ");
  }, /opportunityId is required/);
});

test("follow-up dates parse ISO date or timestamp", function () {
  assert.equal(parseFollowUpAt(""), null);
  assert.equal(parseFollowUpAt("2026-09-18"), "2026-09-18T12:00:00.000Z");
  assert.equal(parseFollowUpAt("2026-09-18T15:30:00.000Z"), "2026-09-18T15:30:00.000Z");
  assert.throws(function () {
    parseFollowUpAt("soon");
  }, /ISO date/);
  assert.equal(followUpDateKey("2026-09-18T15:30:00.000Z"), "2026-09-18");
  assert.match(crmLocalIsoDate(new Date("2026-09-18T16:00:00.000Z")), /^\d{4}-\d{2}-\d{2}$/);
});

test("Today due buckets use America/New_York, including midnight edges", function () {
  assert.equal(CRM_TODAY_TZ, "America/New_York");
  assert.deepEqual(CRM_TODAY_DUE_FILTERS, ["overdue", "today", "upcoming"]);
  assert.equal(parseCrmTodayDueFilter(""), null);
  assert.equal(parseCrmTodayDueFilter("all"), "all");
  assert.equal(parseCrmTodayDueFilter("due_today"), "today");
  assert.equal(parseCrmTodayDueFilter("future"), "upcoming");
  assert.throws(function () {
    parseCrmTodayDueFilter("whenever");
  }, /due must be overdue, today, or upcoming/);

  assert.equal(crmNyDateKey("2026-09-18"), "2026-09-18");
  assert.equal(crmNyDateKey("2026-09-18T03:30:00.000Z"), "2026-09-17");
  assert.equal(crmNyDateKey("2026-09-18T04:00:00.000Z"), "2026-09-18");
  assert.equal(crmNyDateKey("2026-01-15T04:30:00.000Z"), "2026-01-14");
  assert.equal(crmNyDateKey("2026-01-15T05:00:00.000Z"), "2026-01-15");

  assert.equal(classifyCrmTodayDue("2026-09-18T03:30:00.000Z", "2026-09-18"), "overdue");
  assert.equal(classifyCrmTodayDue("2026-09-18T04:00:00.000Z", "2026-09-18"), "today");
  assert.equal(classifyCrmTodayDue("2026-09-19T04:00:00.000Z", "2026-09-18"), "upcoming");
  assert.equal(classifyCrmTodayDue("2026-09-18", "2026-09-18"), "today");
  assert.equal(crmLocalIsoDate(new Date("2026-09-18T16:00:00.000Z")), "2026-09-18");
});

test("Today sort is stable: NY day, follow_up_at, createdAt, id, kind", function () {
  const items = [
    { id: "b", kind: "activity" as const, followUpAt: "2026-09-18T16:00:00.000Z", createdAt: "2026-09-17T12:00:00.000Z" },
    { id: "a", kind: "opportunity" as const, followUpAt: "2026-09-18T16:00:00.000Z", createdAt: "2026-09-17T12:00:00.000Z" },
    { id: "c", kind: "activity" as const, followUpAt: "2026-09-18T12:00:00.000Z", createdAt: "2026-09-18T01:00:00.000Z" },
    { id: "d", kind: "activity" as const, followUpAt: "2026-09-17T20:00:00.000Z", createdAt: "2026-09-16T12:00:00.000Z" },
  ];
  const sorted = items.slice().sort(compareCrmTodayItems);
  assert.deepEqual(
    sorted.map(function (row) {
      return row.id;
    }),
    ["d", "c", "a", "b"]
  );
  assert.equal(compareCrmTodayItems(items[0], items[0]), 0);
});

test("follow-up HTTP status maps missing parents and bad orphans", function () {
  assert.equal(crmFollowUpHttpStatus("Account not found"), 404);
  assert.equal(crmFollowUpHttpStatus("Opportunity not found"), 404);
  assert.equal(crmFollowUpHttpStatus("opportunity does not belong to this account"), 400);
  assert.equal(crmFollowUpHttpStatus("opportunity has no account"), 400);
  assert.equal(crmFollowUpHttpStatus("due must be overdue, today, or upcoming"), 400);
  assert.equal(crmFollowUpHttpStatus("TODO(backend): GRANT SELECT ON public.crm_activities"), 503);
  assert.equal(crmFollowUpClientError("opportunityId is required"), true);
  assert.equal(
    crmFollowUpHttpStatus(
      'null value in column "customerId" violates not-null constraint DETAIL: Fail amount required'
    ),
    500
  );
  assert.equal(
    crmFollowUpClientError(
      'null value in column "customerId" violates not-null constraint DETAIL: Fail amount required'
    ),
    false
  );
});

test("follow-up rows map account_cust_num and opportunity hrefs", function () {
  const account = mapCrmFollowUpRow({
    id: "a1",
    tenant_id: "yb",
    account_cust_num: "1001",
    opportunity_id: null,
    type: "call",
    body: "Left voicemail",
    follow_up_at: "2026-09-18T12:00:00.000Z",
    created_by: "mike",
    created_at: "2026-09-17T12:00:00.000Z",
  });
  assert.equal(account && account.accountCustNum, "1001");
  assert.equal(account && account.accountId, "1001");
  assert.equal(account && account.nteCustomerId, "1001");
  assert.equal(account && account.follow_up_at, "2026-09-18T12:00:00.000Z");
  assert.equal(account && account.type, "call");
  assert.equal(account && account.href, "/crm/accounts/1001");
  const live = account && parseCrmFieldFollowUp(account);
  assert.equal(live && live.accountId, "1001");
  assert.equal(live && live.kind, "call");
  assert.equal(live && live.followUpAt, "2026-09-18");
  const opp = mapCrmFollowUpRow({
    id: "a2",
    customer_id: "1001",
    opportunity_id: "opp-9",
    type: "note",
    body: "Send quote",
    follow_up_at: "2026-09-19",
    created_at: "2026-09-17T12:00:00.000Z",
  });
  assert.equal(opp && opp.accountCustNum, "1001");
  assert.equal(opp && opp.href, "/crm/opportunities/opp-9");
  assert.equal(crmFollowUpHref({ accountCustNum: "1001" }), "/crm/accounts/1001");
  assert.equal(accountActivitiesApiHref("A 1"), "/api/crm/accounts/A%201/activities");
  assert.equal(opportunityActivitiesApiHref("o/1"), "/api/crm/opportunities/o%2F1/activities");
});

test("today list buckets overdue vs due and formats days", function () {
  const asOf = "2026-09-18";
  const overdue = mapCrmFollowUpRow({
    id: "late",
    account_cust_num: "1001",
    type: "call",
    body: "Call back",
    follow_up_at: "2026-09-16T12:00:00.000Z",
    created_at: "2026-09-15T12:00:00.000Z",
  });
  const due = mapCrmFollowUpRow({
    id: "now",
    opportunity_id: "opp-9",
    type: "email",
    body: "Send quote",
    follow_up_at: "2026-09-18T12:00:00.000Z",
    created_at: "2026-09-17T12:00:00.000Z",
  });
  assert.ok(overdue && due);
  const buckets = splitTodayFollowUps(
    [
      { ...overdue, kind: "activity", label: "Call", due: "overdue" },
      { ...due, kind: "opportunity", label: "Next action", due: "today" },
    ],
    asOf
  );
  assert.equal(buckets.overdue.length, 1);
  assert.equal(buckets.dueToday.length, 1);
  assert.equal(todayItemTitle(due), "Follow-up");
  assert.equal(todayItemTitle({ opportunityId: "null", accountCustNum: "undefined" }), "Follow-up");
  assert.equal(
    todayItemTitle({ opportunityId: "opp-9", accountCustNum: "1001", accountName: "Acme HVAC" }),
    "Acme HVAC"
  );
  assert.equal(formatCrmDay("2026-09-18T12:00:00.000Z"), "Sep 18");
  assert.match(todaySummaryCopy({ asOf: asOf, overdue: 1, dueToday: 2 }), /1 overdue/);
  const newest = sortFollowUpsNewestFirst([overdue, due]);
  assert.equal(newest[0].id, "now");
  assert.equal(latestTouchAt([overdue, due]), due.createdAt);
  assert.equal(nextOpenFollowUpAt([overdue, due], asOf), "2026-09-18");
});

test("Today cards take live opportunity stage, not a missing-stage Lead default", function () {
  assert.equal(parseOpportunityStage(""), "Lead");
  assert.equal(todayStageChipValue(""), "");
  assert.equal(todayStageChipValue("Quote"), "Quote");
  const activity = parseCrmFieldFollowUp({
    id: "act-1",
    kind: "activity",
    type: "call",
    body: "Left voicemail",
    opportunityId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
    accountCustNum: "1001",
    follow_up_at: "2026-09-18",
  });
  const nextAction = parseCrmFieldFollowUp({
    id: "opp-next:9",
    kind: "next_action",
    type: "next_action",
    body: "Send revised quote",
    opportunityId: "15F130A1-65A2-45C3-8368-7C6F2ACCA868",
    accountCustNum: "1001",
    follow_up_at: "2026-09-18",
  });
  assert.ok(activity && nextAction);
  assert.equal(activity.stage, "");
  assert.equal(nextAction.stage, "");
  const stamped = applyLiveOpportunityStages([activity, nextAction], {
    "15f130a1-65a2-45c3-8368-7c6f2acca868": "Quote",
  });
  assert.equal(stamped[0].stage, "Quote");
  assert.equal(stamped[1].stage, "Quote");
  assert.equal(lookupLiveOpportunityStage({ "15f130a1-65a2-45c3-8368-7c6f2acca868": "Quote" }, "15F130A1-65A2-45C3-8368-7C6F2ACCA868"), "Quote");
  const kept = applyLiveOpportunityStages([nextAction], {});
  assert.equal(kept[0].stage, "");
  const quoted = parseCrmFieldFollowUp({
    id: "opp-next:9",
    kind: "next_action",
    opportunityId: "opp-9",
    stage: "Quote",
    opp_stage: "Quote",
    follow_up_at: "2026-09-18",
  });
  assert.ok(quoted);
  assert.equal(quoted.stage, "Quote");
  assert.equal(parseOpportunityStage(quoted.stage), "Quote");
  assert.equal(todayStageChipValue(quoted.stage), "Quote");
});

test("Today nav and APIs stay on crm_* follow-ups", function () {
  assert.equal(CRM_TODAY_HREF, "/crm/today");
  assert.equal(CRM_TODAY_API, "/api/crm/today");
  assert.equal(CRM_ACTIVITIES_TABLE, "public.crm_activities");
  assert.equal(
    CRM_NAV.some(function (item) {
      return item.id === "today" && item.path === "/crm/today";
    }),
    true
  );
  assert.equal(CRM_NAV[CRM_NAV.length - 1].id, "audit");
  const empty = todayEmptyCopy();
  assert.match(empty.title, /due today/i);
  assert.doesNotMatch(empty.body, /Collections/i);
  assert.doesNotMatch(empty.body, /Hermes/i);
  assert.doesNotMatch(empty.body, /commission/i);
});

test("missing follow-up columns tell backend to ADD COLUMN on crm_* only", function () {
  const msg = crmMissingColumnError("public.crm_activities", "follow_up_at", "ADD COLUMN follow_up_at timestamptz");
  assert.match(msg, /^TODO\(backend\):/);
  assert.match(msg, /ADD COLUMN follow_up_at on public\.crm_activities/);
  assert.match(msg, /schema\.sql/);
  assert.match(msg, /Do not ALTER NTE_\*/);
  assert.doesNotMatch(msg, /Hermes/i);
  const src = readFileSync(join(here, "activitiesMvp.ts"), "utf8");
  const model = readFileSync(join(here, "activitiesMvpModel.ts"), "utf8");
  const actions = readFileSync(join(here, "activitiesActions.ts"), "utf8");
  assert.doesNotMatch(src, /CREATE TABLE/i);
  assert.doesNotMatch(src, /ALTER TABLE/i);
  assert.doesNotMatch(src, /Hermes/i);
  assert.doesNotMatch(src, /collection/i);
  assert.match(src, /AT TIME ZONE '/);
  assert.match(src, /CRM_TODAY_TZ/);
  assert.match(src, /getCrmAccountByIdOrCustNum/);
  assert.match(src, /getCrmOpportunity/);
  assert.match(src, /requireCrmFollowUpParents/);
  assert.match(src, /opportunity does not belong to this account/);
  assert.doesNotMatch(model, /from ["']@neondatabase|getCrmSql\(|process\.env\.CRM_DATABASE_URL/);
  assert.match(actions, /^"use server";/);
  assert.match(actions, /createCrmFollowUp/);
  assert.match(actions, /listCrmTodayFollowUps/);
  assert.match(actions, /completeCrmFollowUpAction/);
  assert.doesNotMatch(actions, /CREATE TABLE|ALTER TABLE/i);
  const client = readFileSync(join(here, "../../crm/today/CrmTodayClient.tsx"), "utf8");
  assert.match(client, /activitiesMvpModel/);
  assert.match(client, /splitTodayFollowUps/);
  assert.match(client, /CrmTodaySalespersonCard/);
  assert.doesNotMatch(client, /<table/);
  assert.doesNotMatch(client, /from "\.\.\/\.\.\/lib\/crm\/activitiesMvp"/);
  const page = readFileSync(join(here, "../../crm/today/page.tsx"), "utf8");
  assert.match(page, /CrmPageHeader/);
  assert.match(page, /CrmFieldClient|CrmTodayClient/);
  assert.doesNotMatch(page, /listCrmTodayFollowUps/);
  const panel = readFileSync(join(here, "../../components/crm/CrmFollowUpPanel.tsx"), "utf8");
  assert.match(panel, /activitiesMvpModel/);
  assert.match(panel, /activitiesMvpClient/);
  assert.doesNotMatch(panel, /from ["'].*\/activitiesMvp["']/);
  assert.doesNotMatch(panel, /getCrmSql|CRM_DATABASE_URL/);
  const mvpClient = readFileSync(join(here, "activitiesMvpClient.ts"), "utf8");
  assert.match(mvpClient, /accountActivitiesApiHref/);
  assert.match(mvpClient, /opportunityActivitiesApiHref/);
  assert.doesNotMatch(mvpClient, /from ["'].*\/activitiesMvp["']/);
  const accountSlot = readFileSync(join(here, "../../components/crm/AccountActivitySlot.tsx"), "utf8");
  assert.match(accountSlot, /CrmFollowUpPanel/);
  const oppSlot = readFileSync(join(here, "../../components/crm/OppActivitySlot.tsx"), "utf8");
  assert.match(oppSlot, /CrmFollowUpPanel/);
  const oppPage = readFileSync(join(here, "../../crm/opportunities/[id]/page.tsx"), "utf8");
  assert.match(oppPage, /OppActivitySlot/);
  const accountRoute = readFileSync(join(here, "../../api/crm/accounts/[id]/activities/route.ts"), "utf8");
  const oppRoute = readFileSync(join(here, "../../api/crm/opportunities/[id]/activities/route.ts"), "utf8");
  const todayRoute = readFileSync(join(here, "../../api/crm/today/route.ts"), "utf8");
  assert.match(accountRoute, /requireCrmFollowUpAccount/);
  const loadFollowUpAccount = src.slice(
    src.indexOf("async function loadCrmFollowUpAccount"),
    src.indexOf("export async function requireCrmFollowUpAccount")
  );
  assert.match(loadFollowUpAccount, /getCrmAccountByIdOrCustNum/);
  assert.doesNotMatch(loadFollowUpAccount, /getCrmAccount\(/);
  const createFollowUp = src.slice(
    src.indexOf("export async function createCrmFollowUp"),
    src.indexOf("type TodayOpportunityColumns")
  );
  assert.match(createFollowUp, /writeCustNum/);
  assert.match(createFollowUp, /followUpAccountCustNum/);
  assert.match(oppRoute, /loadCrmFollowUpOpportunity/);
  assert.match(oppRoute, /opportunity does not belong to this account/);
  assert.match(todayRoute, /dueToday/);
  assert.match(todayRoute, /timezone/);
  assert.match(todayRoute, /searchParams.get\("date"\)/);
  assert.match(todayRoute, /account_cust_num/);
  assert.match(todayRoute, /accountName/);
  assert.match(todayRoute, /contactName/);
  assert.match(todayRoute, /opportunityName/);
  const schema = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schema, /ADD COLUMN IF NOT EXISTS account_cust_num/);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS follow_up_at/);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS next_action /);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS next_action_due/);
  assert.match(schema, /crm_activities_account_idx/);
  assert.match(schema, /crm_activities_opportunity_idx/);
  assert.doesNotMatch(schema, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(schema, /ADD COLUMN.*nte_/i);
  const nextActionRoute = readFileSync(join(here, "../../api/crm/opportunities/[id]/next-action/route.ts"), "utf8");
  assert.match(nextActionRoute, /export async function PATCH/);
  assert.match(nextActionRoute, /nextActionAt|next_action_at/);
  assert.match(nextActionRoute, /requireStageChangeNextAction/);
  assert.doesNotMatch(nextActionRoute, /CREATE TABLE|ALTER TABLE/i);
  assert.doesNotMatch(nextActionRoute, /NTE_/);
  const mvp = readFileSync(join(here, "activitiesMvp.ts"), "utf8");
  assert.match(mvp, /kind: "next_action"/);
  assert.match(mvp, /dedupeTodayFollowUps/);
  assert.match(mvp, /lastActivityAtByOpportunityIds/);
  assert.match(mvp, /MAX\(/);
  assert.match(mvp, /AS stage/);
  assert.match(mvp, /AS opp_stage/);
  assert.match(mvp, /loadOpportunityStages/);
  assert.match(mvp, /listCrmOpportunityStages/);
  assert.match(mvp, /quoteIdent/);
  assert.match(mvp, /applyLiveOpportunityStages/);
  assert.match(mvp, /parseOpportunityStage/);
  assert.match(mvp, /stampTodaySalespersonLabels/);
  assert.match(mvp, /stampTodayAccountCustNum/);
  assert.doesNotMatch(mvp, /accountCustNum: row\.accountCustNum \|\| accountId/);
  assert.match(mvp, /listCrmOpportunityTodayLabels/);
  assert.match(todayRoute, /stage: row\.stage/);
  assert.match(todayRoute, /opp_stage: row\.stage/);
  assert.match(todayRoute, /activityId: row\.activityId/);
  const hermes = readFileSync(join(here, "../../..", "docs/crm-hermes-sql.md"), "utf8");
  assert.match(hermes, /crm_activities_account_idx/);
  assert.match(hermes, /America\/New_York/);
  assert.match(hermes, /Never ALTER `NTE_\*`/);
  assert.doesNotMatch(hermes, /commission/i);
  assert.match(hermes, /Follow-ups only/);
});

function actionBody(src: string, name: string): string {
  const needle = "export async function " + name;
  const start = src.indexOf(needle);
  assert.equal(start >= 0, true, "missing " + name);
  const next = src.indexOf("\nexport async function ", start + needle.length);
  return src.slice(start, next < 0 ? src.length : next);
}

function objectArg(src: string, fnName: string, occurrence: number): string {
  const needle = fnName + "({";
  let from = 0;
  let found = -1;
  for (let n = 0; n <= occurrence; n++) {
    found = src.indexOf(needle, from);
    assert.equal(found >= 0, true, fnName + " #" + n + " missing");
    from = found + needle.length;
  }
  const brace = src.indexOf("{", found);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(brace, i + 1);
    }
  }
  throw new Error("unclosed " + fnName + " #" + occurrence);
}

function assertCallPassesGatedScope(body: string, fnName: string, occurrence: number, label: string) {
  const arg = objectArg(body, fnName, occurrence);
  assert.match(arg, /(^|[{\s,])scope:\s*gated\.scope([,\s}]|$)/, label);
}

test("each activitiesActions CRM helper call passes gated.scope", function () {
  const actions = readFileSync(join(here, "activitiesActions.ts"), "utf8");
  const listAccount = actionBody(actions, "listAccountFollowUpsAction");
  assertCallPassesGatedScope(listAccount, "requireCrmFollowUpAccount", 0, "listAccountFollowUpsAction requireCrmFollowUpAccount");
  assertCallPassesGatedScope(listAccount, "listCrmFollowUps", 0, "listAccountFollowUpsAction listCrmFollowUps");

  const createAccount = actionBody(actions, "createAccountFollowUpAction");
  assertCallPassesGatedScope(createAccount, "createCrmFollowUp", 0, "createAccountFollowUpAction createCrmFollowUp");

  const listOpp = actionBody(actions, "listOpportunityFollowUpsAction");
  assertCallPassesGatedScope(listOpp, "loadCrmFollowUpOpportunity", 0, "listOpportunityFollowUpsAction loadCrmFollowUpOpportunity");
  assertCallPassesGatedScope(listOpp, "listCrmFollowUps", 0, "listOpportunityFollowUpsAction listCrmFollowUps");

  const createOpp = actionBody(actions, "createOpportunityFollowUpAction");
  assertCallPassesGatedScope(createOpp, "loadCrmFollowUpOpportunity", 0, "createOpportunityFollowUpAction loadCrmFollowUpOpportunity");
  assertCallPassesGatedScope(createOpp, "createCrmFollowUp", 0, "createOpportunityFollowUpAction createCrmFollowUp");

  const complete = actionBody(actions, "completeCrmFollowUpAction");
  assertCallPassesGatedScope(complete, "applyCrmFollowUpWrite", 0, "completeCrmFollowUpAction applyCrmFollowUpWrite");

  const listToday = actionBody(actions, "listCrmTodayFollowUpsAction");
  assertCallPassesGatedScope(listToday, "listCrmTodayFollowUps", 0, "listCrmTodayFollowUpsAction listCrmTodayFollowUps");
});

test("follow-up and prep helpers require scope at the type level", function () {
  const mvp = readFileSync(join(here, "activitiesMvp.ts"), "utf8");
  const prep = readFileSync(join(here, "accountPrepLoad.ts"), "utf8");
  const meeting = readFileSync(join(here, "meetingPrepLoad.ts"), "utf8");
  const store = readFileSync(join(here, "followUpCompleteStore.ts"), "utf8");
  const markers = [
    { src: mvp, needle: "export type ListCrmFollowUpsOpts" },
    { src: mvp, needle: "export async function getCrmFollowUp" },
    { src: mvp, needle: "export async function requireCrmFollowUpAccount" },
    { src: mvp, needle: "export async function loadCrmFollowUpOpportunity" },
    { src: mvp, needle: "export async function requireCrmFollowUpOpportunity" },
    { src: mvp, needle: "export async function requireCrmFollowUpParents" },
    { src: mvp, needle: "export async function createCrmFollowUp" },
    { src: mvp, needle: "async function stampTodaySalespersonLabels" },
    { src: mvp, needle: "export async function listCrmTodayFollowUps" },
    { src: mvp, needle: "export async function lastActivityAtByOpportunityIds" },
    { src: prep, needle: "export type LoadCrmAccountPrepOpts" },
    { src: prep, needle: "export async function resolveCrmPrepAccount" },
    { src: meeting, needle: "export type LoadCrmMeetingPrepOpts" },
    { src: store, needle: "export async function resolveCrmFollowUpCompleteTarget" },
    { src: store, needle: "export async function applyCrmFollowUpWrite" },
  ];
  for (let i = 0; i < markers.length; i++) {
    const row = markers[i];
    const start = row.src.indexOf(row.needle);
    assert.equal(start >= 0, true, row.needle);
    const window = row.src.slice(start, start + 520);
    assert.match(window, /\bscope: CrmBookScope;/, row.needle);
    assert.doesNotMatch(window, /\bscope\?:/, row.needle);
  }
  const followUpList = objectArg(prep, "listCrmFollowUps", 0);
  assert.match(followUpList, /(^|[{\s,])scope:\s*opts\.scope([,\s}]|$)/);
  const completeLookup = objectArg(store, "getCrmFollowUp", 0);
  assert.match(completeLookup, /(^|[{\s,])scope:\s*opts\.scope([,\s}]|$)/);
});

function stripCommissionBans(src: string): string {
  return src
    .replace(/do not answer commissions?\.?[^\n]*/gi, "")
    .replace(/never mention commissions?[^\n]*/gi, "")
    .replace(/ask Mike CRM does not have commissions\.?/gi, "")
    .replace(/do not add commission[^\n]*/gi, "")
    .replace(/hard rule: no commission[^\n]*/gi, "")
    .replace(/no commission fields[^\n]*/gi, "")
    .replace(/no commissions\.?[^\n]*/gi, "");
}

function walkSourceFiles(dir: string, out: string[]): void {
  const names = readdirSync(dir);
  for (let i = 0; i < names.length; i++) {
    const full = join(dir, names[i]);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkSourceFiles(full, out);
      continue;
    }
    if (/\.test\.(ts|tsx)$/.test(names[i])) continue;
    if (/\.(ts|tsx|sql)$/.test(names[i])) out.push(full);
  }
}

test("Ask Mike CRM has no commission fields or user copy", function () {
  const roots = [
    join(here, "../..", "crm"),
    join(here, "../..", "api/crm"),
    join(here),
    join(here, "../help/crm"),
    join(here, "../..", "components/crm"),
  ];
  const files: string[] = [];
  for (let i = 0; i < roots.length; i++) walkSourceFiles(roots[i], files);
  assert.ok(files.length > 20);
  for (let i = 0; i < files.length; i++) {
    const rel = files[i].slice(here.length - "app/lib/crm".length);
    const cleaned = stripCommissionBans(readFileSync(files[i], "utf8"));
    assert.doesNotMatch(cleaned, /commission/i, rel);
  }
  assert.doesNotMatch(readFileSync(join(here, "../../crm/today/page.tsx"), "utf8"), /commission/i);
  assert.doesNotMatch(readFileSync(join(here, "../../crm/today/CrmTodayClient.tsx"), "utf8"), /commission/i);
});
