import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CRM_TODAY_TZ, classifyCrmTodayDue, type CrmTodayItem } from "./activitiesMvpModel";
import {
  applyFollowUpCompleteToToday,
  applyFollowUpRescheduleToToday,
  buildClearActivityFollowUpSql,
  buildClearOpportunityNextActionSql,
  completeClearsTodayItem,
  CRM_FOLLOW_UPS_COMPLETE_API,
  CRM_FOLLOW_UP_COMPLETE_NOTE,
  CRM_FOLLOWUP_COMPLETED_EVENT,
  dedupeTodayFollowUps,
  followUpActivityIdFromRow,
  followUpCompleteAllowed,
  followUpCompleteNote,
  parseCrmFollowUpCompleteWrite,
  preferCrmFollowUpAccountId,
  todayDedupeKey,
} from "./followUpComplete";
import { buildCrmFollowUpWriteStatements } from "./followUpCompleteStore";

const here = dirname(fileURLToPath(import.meta.url));

function todayItem(partial: Partial<CrmTodayItem> & Pick<CrmTodayItem, "id">): CrmTodayItem {
  const followUpAt = partial.followUpAt || "2026-09-16T12:00:00.000Z";
  return {
    tenantId: "t-a",
    accountCustNum: "1001",
    accountId: "1001",
    nteCustomerId: "1001",
    account_id: "1001",
    opportunityId: "",
    type: "call",
    body: "Call back",
    followUpAt: followUpAt,
    follow_up_at: followUpAt,
    date: followUpAt.slice(0, 10),
    createdBy: "mike",
    createdAt: "2026-09-15T12:00:00.000Z",
    href: "/crm/accounts/1001",
    kind: "call",
    label: "Call",
    due: classifyCrmTodayDue(followUpAt, "2026-09-18"),
    ...partial,
  };
}

function activityCols() {
  return {
    id: "id",
    tenant: "tenant_id",
    accountCustNum: "account_cust_num",
    customer: "customer_id",
    opportunity: "opportunity_id",
    type: "type",
    subject: "subject",
    body: "body",
    followUpAt: "follow_up_at",
    createdBy: "created_by",
    createdAt: "created_at",
  };
}

function oppCols() {
  return {
    id: "id",
    tenant: "tenant_id",
    nextAction: "next_action",
    nextActionDue: "next_action_due",
  };
}

test("complete write parses ids and refuses an empty reschedule date", function () {
  const complete = parseCrmFollowUpCompleteWrite({
    activityId: "act-1",
    opportunityId: "opp-9",
    note: "Done",
  });
  assert.ok(!("error" in complete));
  if ("error" in complete) return;
  assert.equal(complete.mode, "complete");
  assert.equal(complete.activityId, "act-1");
  assert.equal(complete.opportunityId, "opp-9");
  assert.equal(complete.followUpAt, "");
  assert.equal(complete.nextAction, "");
  assert.equal(followUpCompleteNote("Done"), CRM_FOLLOW_UP_COMPLETE_NOTE + "\nDone");

  const reschedule = parseCrmFollowUpCompleteWrite({
    mode: "reschedule",
    activityId: "act-1",
    followUpAt: "2026-09-25",
    nextAction: "Call again",
  });
  assert.ok(!("error" in reschedule));
  if ("error" in reschedule) return;
  assert.equal(reschedule.mode, "reschedule");
  assert.equal(reschedule.followUpAt, "2026-09-25");
  assert.equal(reschedule.nextAction, "Call again");

  const missingDate = parseCrmFollowUpCompleteWrite({ mode: "reschedule", activityId: "act-1" });
  assert.deepEqual(missingDate, { error: "followUpAt is required to reschedule" });
  assert.equal(followUpActivityIdFromRow({ id: "opp-next:opp-9" }), "");
  assert.equal(followUpActivityIdFromRow({ id: "act:act-1" }), "act-1");
});

test("complete parent account prefers the opportunity uuid over a customer number", function () {
  const oppAccount = "848acde8-6a3c-4c49-9891-a7260a48ba19";
  assert.equal(
    preferCrmFollowUpAccountId({
      opportunityAccount: oppAccount,
      writeAccount: "0004399",
      activityAccount: "0004399",
    }),
    oppAccount
  );
  assert.equal(
    preferCrmFollowUpAccountId({
      opportunityAccount: "",
      writeAccount: "0004399",
      activityAccount: "4fb0bd11-e638-4331-830b-224475e03238",
    }),
    "4fb0bd11-e638-4331-830b-224475e03238"
  );
  assert.equal(
    preferCrmFollowUpAccountId({
      opportunityAccount: "",
      writeAccount: "0004399",
      activityAccount: "0004399",
    }),
    "0004399"
  );
});

test("Today dedupe merges an activity reminder and opp-next on the same due day", function () {
  const activity = todayItem({
    id: "act-1",
    activityId: "act-1",
    opportunityId: "opp-9",
    followUpAt: "2026-09-16T12:00:00.000Z",
    kind: "call",
  });
  const nextAction = todayItem({
    id: "opp-next:opp-9",
    activityId: "",
    opportunityId: "opp-9",
    followUpAt: "2026-09-16",
    kind: "next_action",
    type: "next_action",
    body: "Walk the roof",
    nextAction: "Walk the roof",
  });
  const other = todayItem({
    id: "act-2",
    activityId: "act-2",
    accountCustNum: "2002",
    followUpAt: "2026-09-16T12:00:00.000Z",
  });
  const merged = dedupeTodayFollowUps([activity, nextAction, other]);
  assert.equal(merged.length, 2);
  assert.equal(todayDedupeKey(activity), todayDedupeKey(nextAction));
  const dual = merged.filter(function (row) {
    return row.opportunityId === "opp-9";
  })[0];
  assert.ok(dual);
  assert.equal(dual.activityId, "act-1");
  assert.equal(dual.opportunityId, "opp-9");
  assert.equal(merged.some(function (row) {
    return row.id === "act-2";
  }), true);
});

test("complete clears a single-source activity and leaves other accounts", function () {
  const mine = todayItem({ id: "act-1", activityId: "act-1", followUpAt: "2026-09-16T12:00:00.000Z" });
  const other = todayItem({
    id: "act-9",
    activityId: "act-9",
    accountCustNum: "2002",
    followUpAt: "2026-09-16T12:00:00.000Z",
  });
  const remaining = applyFollowUpCompleteToToday(
    [mine, other],
    { activityId: "act-1", opportunityId: "", accountCustNum: "1001" },
    "2026-09-18"
  );
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, "act-9");
  assert.equal(
    completeClearsTodayItem(mine, { activityId: "act-1", opportunityId: "", accountCustNum: "1001" }, "2026-09-18"),
    true
  );
});

test("complete clears a single-source opportunity next action", function () {
  const nextAction = todayItem({
    id: "opp-next:opp-9",
    opportunityId: "opp-9",
    kind: "next_action",
    type: "next_action",
    followUpAt: "2026-09-16",
  });
  const remaining = applyFollowUpCompleteToToday(
    [nextAction],
    { activityId: "", opportunityId: "opp-9", accountCustNum: "1001" },
    "2026-09-18"
  );
  assert.equal(remaining.length, 0);
});

test("complete clears dual-source items and leaves no duplicate behind", function () {
  const activity = todayItem({
    id: "act-1",
    activityId: "act-1",
    opportunityId: "opp-9",
    followUpAt: "2026-09-16T12:00:00.000Z",
  });
  const nextAction = todayItem({
    id: "opp-next:opp-9",
    opportunityId: "opp-9",
    kind: "next_action",
    type: "next_action",
    followUpAt: "2026-09-16",
  });
  const upcoming = todayItem({
    id: "act-future",
    activityId: "act-future",
    opportunityId: "opp-9",
    followUpAt: "2026-09-25T12:00:00.000Z",
  });
  const remaining = applyFollowUpCompleteToToday(
    [activity, nextAction, upcoming],
    { activityId: "act-1", opportunityId: "opp-9", accountCustNum: "1001" },
    "2026-09-18"
  );
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, "act-future");
  assert.equal(remaining.filter(function (row) {
    return classifyCrmTodayDue(row.followUpAt, "2026-09-18") === "overdue";
  }).length, 0);
});

test("complete keeps tenant and owner scope: other-book rows stay", function () {
  const inBook = todayItem({ id: "act-1", activityId: "act-1", accountCustNum: "1001" });
  const otherBook = todayItem({ id: "act-2", activityId: "act-2", accountCustNum: "5555", tenantId: "t-b" });
  const remaining = applyFollowUpCompleteToToday(
    [inBook, otherBook],
    { activityId: "act-1", opportunityId: "", accountCustNum: "1001" },
    "2026-09-18"
  );
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].accountCustNum, "5555");
  assert.equal(
    followUpCompleteAllowed({
      scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] },
      accountCustNum: "1001",
    }),
    true
  );
  assert.equal(
    followUpCompleteAllowed({
      scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] },
      accountCustNum: "5555",
    }),
    false
  );
});

test("reschedule clears the old overdue reminder and keeps the new date", function () {
  const overdue = todayItem({
    id: "act-1",
    activityId: "act-1",
    opportunityId: "opp-9",
    followUpAt: "2026-09-16T12:00:00.000Z",
  });
  const twin = todayItem({
    id: "opp-next:opp-9",
    opportunityId: "opp-9",
    kind: "next_action",
    type: "next_action",
    followUpAt: "2026-09-16",
  });
  const after = applyFollowUpRescheduleToToday(
    [overdue, twin],
    { activityId: "act-1", opportunityId: "opp-9", accountCustNum: "1001" },
    "2026-09-25",
    "2026-09-18"
  );
  const overdueLeft = after.filter(function (row) {
    return classifyCrmTodayDue(row.followUpAt, "2026-09-18") === "overdue";
  });
  assert.equal(overdueLeft.length, 0);
  assert.equal(after.length, 1);
  assert.equal(after[0].due, "upcoming");
  assert.match(after[0].followUpAt, /^2026-09-25/);
});

test("completion SQL clears both tables, writes audit, and does not move stage", function () {
  const clearActivity = buildClearActivityFollowUpSql({
    tenantColumn: "tenant_id",
    idColumn: "id",
    followUpAtColumn: "follow_up_at",
    opportunityColumn: "opportunity_id",
    tenantMatchers: ["t-a"],
    activityId: "act-1",
    opportunityId: "opp-9",
    asOf: "2026-09-18",
    timezone: CRM_TODAY_TZ,
  });
  assert.match(clearActivity.text, /UPDATE public\.crm_activities/);
  assert.match(clearActivity.text, /follow_up_at" = NULL/);
  assert.match(clearActivity.text, /tenant_id/);
  assert.match(clearActivity.text, /opportunity_id/);
  assert.match(clearActivity.text, /AT TIME ZONE 'America\/New_York'/);
  assert.equal(clearActivity.params.indexOf("t-a") >= 0, true);
  assert.equal(clearActivity.params.indexOf("act-1") >= 0, true);
  assert.equal(clearActivity.params.indexOf("opp-9") >= 0, true);

  const clearOpp = buildClearOpportunityNextActionSql({
    tenantColumn: "tenant_id",
    idColumn: "id",
    nextActionColumn: "next_action",
    nextActionDueColumn: "next_action_due",
    tenantMatchers: ["t-a"],
    opportunityId: "opp-9",
    nextAction: null,
    nextActionDue: null,
  });
  assert.match(clearOpp.text, /UPDATE public\.crm_opportunities/);
  assert.match(clearOpp.text, /next_action_due/);
  assert.equal(clearOpp.params[0], null);
  assert.equal(clearOpp.params[1], null);
  assert.doesNotMatch(clearOpp.text, /stage/);

  const statements = buildCrmFollowUpWriteStatements({
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    actorId: "u1",
    actorLabel: "mike",
    write: {
      mode: "complete",
      activityId: "act-1",
      opportunityId: "opp-9",
      accountId: "1001",
      note: "",
      followUpAt: "",
      nextAction: "",
    },
    target: { activityId: "act-1", opportunityId: "opp-9", accountCustNum: "1001" },
    activityCols: activityCols(),
    opportunityCols: oppCols(),
    asOf: "2026-09-18",
  });
  const blob = statements
    .map(function (row) {
      return row.text;
    })
    .join("\n");
  assert.match(blob, /UPDATE public\.crm_activities/);
  assert.match(blob, /UPDATE public\.crm_opportunities/);
  assert.match(blob, /INSERT INTO public\.crm_activities/);
  assert.match(blob, /INSERT INTO public\.crm_audit_events/);
  assert.doesNotMatch(blob, /stage/);
  assert.doesNotMatch(blob, /ALTER TABLE/);
  const audit = statements[statements.length - 1];
  assert.equal(audit.params.indexOf(CRM_FOLLOWUP_COMPLETED_EVENT) >= 0, true);
});

test("reschedule SQL writes a new due date and does not keep the old reminder", function () {
  const statements = buildCrmFollowUpWriteStatements({
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    actorLabel: "mike",
    write: {
      mode: "reschedule",
      activityId: "act-1",
      opportunityId: "opp-9",
      accountId: "1001",
      note: "",
      followUpAt: "2026-09-25",
      nextAction: "Call again",
    },
    target: { activityId: "act-1", opportunityId: "opp-9", accountCustNum: "1001" },
    activityCols: activityCols(),
    opportunityCols: oppCols(),
    asOf: "2026-09-18",
  });
  const blob = statements
    .map(function (row) {
      return row.text;
    })
    .join("\n");
  assert.match(blob, /follow_up_at" = NULL/);
  assert.match(blob, /INSERT INTO public\.crm_activities/);
  const opp = statements[1];
  assert.equal(opp.params[0], "Call again");
  assert.equal(opp.params[1], "2026-09-25");
  assert.doesNotMatch(blob, /followup\.completed/);
});

test("complete route, UI, and Today merge stay on crm_* follow-ups", function () {
  const route = readFileSync(join(here, "../../api/crm/follow-ups/complete/route.ts"), "utf8");
  const store = readFileSync(join(here, "followUpCompleteStore.ts"), "utf8");
  const model = readFileSync(join(here, "followUpComplete.ts"), "utf8");
  const reschedule = readFileSync(join(here, "../../components/crm/CrmTodayRescheduleSlot.tsx"), "utf8");
  const complete = readFileSync(join(here, "../../components/crm/CrmTodayCompleteSlot.tsx"), "utf8");
  const outcome = readFileSync(join(here, "../../components/crm/CrmVisitOutcomeSlot.tsx"), "utf8");
  const mvp = readFileSync(join(here, "activitiesMvp.ts"), "utf8");
  const src = route + store + model + reschedule + complete + outcome;

  assert.equal(CRM_FOLLOW_UPS_COMPLETE_API, "/api/crm/follow-ups/complete");
  assert.match(route, /applyCrmFollowUpWrite/);
  assert.match(route, /parseCrmFollowUpCompleteWrite/);
  assert.match(store, /runCrmSqlStatements/);
  assert.match(store, /sql\.transaction/);
  assert.match(store, /followup\.completed/);
  assert.match(store, /requireCrmFollowUpParents/);
  assert.doesNotMatch(store, /requireStageChangeNextAction/);
  assert.match(mvp, /dedupeTodayFollowUps/);
  assert.match(reschedule, /kind: "reschedule"/);
  assert.match(reschedule, /persistFieldSalesWrite/);
  assert.match(complete, /Complete \(no further follow-up\)/);
  assert.match(outcome, /Complete \(no further follow-up\)/);
  assert.match(outcome, /kind: followUpAt \? "reschedule" : "complete"/);
  assert.doesNotMatch(src, /ALTER TABLE/);
  assert.doesNotMatch(src, /CREATE TABLE/);
  assert.doesNotMatch(src, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(src, /commission/i);
});
