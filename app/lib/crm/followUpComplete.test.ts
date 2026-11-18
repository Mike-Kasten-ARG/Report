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
  CRM_FOLLOW_UP_NOT_FOUND,
  CRM_FOLLOWUP_COMPLETED_EVENT,
  CRM_FOLLOWUP_RESCHEDULED_EVENT,
  crmFollowUpBadRequest,
  crmFollowUpCompleteHttpStatus,
  crmFollowUpNotFound,
  dedupeTodayFollowUps,
  followUpActivityIdFromRow,
  followUpCompleteAllowed,
  followUpCompleteNote,
  followUpShouldPersistNote,
  isCrmFollowUpClientError,
  parseCrmFollowUpCompleteWrite,
  preferCrmFollowUpAccountId,
  requireCrmFollowUpTenantId,
  requireTenantMatchers,
  resolveCrmFollowUpCompleteTargetFromRows,
  todayDedupeKey,
  type CrmFollowUpCompleteWrite,
} from "./followUpComplete";
import {
  assertCrmWriteTransaction,
  buildCrmFollowUpPersistSql,
  buildCrmFollowUpWriteStatements,
  crmAuditTenantKey,
  crmFollowUpWritePersistStatement,
  runCrmSqlStatements,
} from "./followUpCompleteStore";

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

function completeWrite(partial: Partial<CrmFollowUpCompleteWrite> = {}): CrmFollowUpCompleteWrite {
  return {
    mode: "complete",
    activityId: "",
    opportunityId: "",
    accountId: "",
    note: "",
    followUpAt: "",
    nextAction: "",
    ...partial,
  };
}

const salesScope = { role: "salesperson" as const, salesmanKeys: ["H"], customerNums: ["1001"] };

function expectNotFound(fn: () => unknown) {
  try {
    fn();
    assert.fail("expected Follow-up not found");
  } catch (error) {
    assert.equal(isCrmFollowUpClientError(error), true);
    if (!isCrmFollowUpClientError(error)) return;
    assert.equal(error.status, 404);
    assert.equal(error.message, CRM_FOLLOW_UP_NOT_FOUND);
    assert.equal(crmFollowUpCompleteHttpStatus(error), 404);
  }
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
  assert.equal(todayDedupeKey(nextAction), "opp-next:opp-9|2026-09-16");
  assert.notEqual(todayDedupeKey(activity), todayDedupeKey(nextAction));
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
  const persist = crmFollowUpWritePersistStatement(statements);
  assert.ok(persist);
  assert.equal(persist && persist.params.indexOf(CRM_FOLLOWUP_RESCHEDULED_EVENT) >= 0, true);
  assert.equal(persist && persist.params.indexOf(CRM_FOLLOWUP_COMPLETED_EVENT) >= 0, false);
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
  assert.match(store, /CRM_FOLLOWUP_COMPLETED_EVENT/);
  assert.match(store, /CRM_FOLLOWUP_RESCHEDULED_EVENT/);
  assert.match(model, /followup\.completed/);
  assert.match(model, /followup\.rescheduled/);
  assert.match(store, /resolveCrmFollowUpCompleteTargetFromRows/);
  assert.match(store, /assertCrmWriteTransaction/);
  assert.match(store, /crmAuditTenantKey/);
  assert.match(store, /requireCrmFollowUpTenantId/);
  assert.match(store, /crmFollowUpTenantMatchers/);
  const resolveFn = store.slice(
    store.indexOf("export async function resolveCrmFollowUpCompleteTarget"),
    store.indexOf("export function buildCrmFollowUpWriteStatements")
  );
  assert.ok(resolveFn.indexOf("followUpCompleteAllowed") < resolveFn.indexOf("getCrmOpportunity"));
  assert.ok(resolveFn.indexOf("throw crmFollowUpNotFound()") < resolveFn.indexOf("getCrmOpportunity"));
  assert.match(route, /crmFollowUpHttpResponse/);
  assert.doesNotMatch(route, /isCrmFollowUpClientError/);
  assert.doesNotMatch(route, /error: e\.message/);
  assert.doesNotMatch(route, /crmFollowUpHttpStatus/);
  assert.doesNotMatch(store, /requireCrmFollowUpParents/);
  assert.doesNotMatch(store, /requireStageChangeNextAction/);
  assert.doesNotMatch(store, /falls back|one by one|sequential/i);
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
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /follow_up_at timestamptz/);
  assert.match(model, /::timestamptz AT TIME ZONE/);
});

test("resolve derives account and opportunity from the activity row", function () {
  const target = resolveCrmFollowUpCompleteTargetFromRows({
    write: completeWrite({ activityId: "act-1", accountId: "1001", opportunityId: "opp-9" }),
    scope: salesScope,
    activity: { id: "act-1", accountCustNum: "1001", opportunityId: "opp-9" },
    opportunity: { id: "opp-9", nteCustomerId: "1001" },
  });
  assert.deepEqual(target, { activityId: "act-1", opportunityId: "opp-9", accountCustNum: "1001" });

  const noBody = resolveCrmFollowUpCompleteTargetFromRows({
    write: completeWrite({ activityId: "act-1" }),
    scope: salesScope,
    activity: { id: "act-1", accountCustNum: "1001", opportunityId: "" },
  });
  assert.deepEqual(noBody, { activityId: "act-1", opportunityId: "", accountCustNum: "1001" });
});

test("resolve returns one 404 for out-of-book activity plus an in-book account or opportunity", function () {
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ activityId: "act-other", accountId: "1001" }),
      scope: salesScope,
      activity: { id: "act-other", accountCustNum: "5555", opportunityId: "" },
    });
  });
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ activityId: "act-other", opportunityId: "opp-in" }),
      scope: salesScope,
      activity: { id: "act-other", accountCustNum: "5555", opportunityId: "opp-out" },
      opportunity: { id: "opp-in", nteCustomerId: "1001" },
    });
  });
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ activityId: "act-1", accountId: "1001" }),
      scope: salesScope,
      activity: { id: "act-1", accountCustNum: "5555", opportunityId: "opp-9" },
      opportunity: { id: "opp-9", nteCustomerId: "5555" },
    });
  });
});

test("resolve returns one 404 when the body disagrees or the activity is missing", function () {
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ activityId: "missing", accountId: "1001" }),
      scope: salesScope,
    });
  });
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ activityId: "act-1", opportunityId: "opp-other" }),
      scope: salesScope,
      activity: { id: "act-1", accountCustNum: "1001", opportunityId: "opp-9" },
      opportunity: { id: "opp-9", nteCustomerId: "1001" },
    });
  });
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ activityId: "act-1", accountId: "9999" }),
      scope: salesScope,
      activity: { id: "act-1", accountCustNum: "1001", opportunityId: "" },
    });
  });
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ activityId: "act-1", opportunityId: "opp-forged" }),
      scope: salesScope,
      activity: { id: "act-1", accountCustNum: "1001", opportunityId: "" },
    });
  });
  expectNotFound(function () {
    resolveCrmFollowUpCompleteTargetFromRows({
      write: completeWrite({ accountId: "5555" }),
      scope: salesScope,
    });
  });
});

test("complete HTTP status maps typed client errors only — never the message text", function () {
  assert.equal(crmFollowUpCompleteHttpStatus(crmFollowUpNotFound()), 404);
  assert.equal(crmFollowUpCompleteHttpStatus(crmFollowUpBadRequest("followUpAt is required to reschedule")), 400);
  assert.equal(crmFollowUpCompleteHttpStatus(new Error("Activity not found")), 500);
  assert.equal(crmFollowUpCompleteHttpStatus(new Error("Activity does not belong to this opportunity")), 500);
  assert.equal(crmFollowUpCompleteHttpStatus(new Error("column opportunityId does not exist")), 500);
  assert.equal(crmFollowUpCompleteHttpStatus(new Error("Account not found")), 500);
  assert.equal(crmFollowUpCompleteHttpStatus(new Error("TODO(backend): GRANT SELECT ON public.crm_activities")), 503);
  assert.equal(isCrmFollowUpClientError(new Error("Activity not found")), false);
});

test("writes throw when sql.transaction is missing and do not run statements", async function () {
  const ran: string[] = [];
  const sql = function (query: string) {
    ran.push(query);
    return [];
  };
  assert.throws(function () {
    assertCrmWriteTransaction(sql);
  }, /require sql\.transaction/);
  await assert.rejects(function () {
    return runCrmSqlStatements(sql, [{ text: "UPDATE public.crm_activities SET follow_up_at = NULL", params: [] }]);
  }, /require sql\.transaction/);
  assert.equal(ran.length, 0);
});

test("writes use sql.transaction so a later failure rolls back", async function () {
  const ran: string[] = [];
  const sql = function (query: string) {
    ran.push("FALLBACK " + query);
    return [];
  };
  (sql as { transaction?: (fn: (txn: { query: (text: string) => Promise<unknown> }) => Promise<unknown>[]) => Promise<unknown> }).transaction =
    async function (fn) {
      const txn = {
        query: async function (text: string) {
          ran.push(text);
          if (text === "INSERT note") throw new Error("statement boom");
          return [];
        },
      };
      return Promise.all(fn(txn));
    };
  await assert.rejects(function () {
    return runCrmSqlStatements(sql, [
      { text: "UPDATE one", params: [] },
      { text: "UPDATE two", params: [] },
      { text: "INSERT note", params: [] },
    ]);
  }, /statement boom/);
  assert.equal(
    ran.some(function (row) {
      return row.indexOf("FALLBACK") === 0;
    }),
    false
  );
  assert.deepEqual(ran, ["UPDATE one", "UPDATE two", "INSERT note"]);
});

test("double POST persist SQL inserts note and audit only when a clear returned a row", function () {
  const persist = buildCrmFollowUpPersistSql({
    clearActivity: {
      kind: "clear",
      text: 'UPDATE public.crm_activities SET "follow_up_at" = NULL WHERE id = $1 RETURNING "id"',
      params: ["act-1"],
    },
    clearOpportunity: {
      kind: "clear",
      text: 'UPDATE public.crm_opportunities SET "next_action_due" = NULL WHERE id = $1 RETURNING "id"',
      params: ["opp-9"],
    },
    insertNote: {
      kind: "persist",
      text: "INSERT INTO public.crm_activities (id, body) VALUES ($1, $2)",
      params: ["note-1", "Completed — no further follow-up"],
    },
    insertAudit: {
      kind: "persist",
      text: "INSERT INTO public.crm_audit_events (tenant_id, event_type) VALUES ($1::uuid, $2)",
      params: ["57baba9b-11f3-4fb2-af43-a0354a48421b", CRM_FOLLOWUP_COMPLETED_EVENT],
    },
  });
  assert.match(persist.text, /WITH cleared_activities AS/);
  assert.match(persist.text, /cleared_opportunities AS/);
  assert.match(persist.text, /persisted_note AS/);
  assert.match(persist.text, /INSERT INTO public\.crm_activities \(id, body\) SELECT/);
  assert.match(persist.text, /INSERT INTO public\.crm_audit_events \(tenant_id, event_type\) SELECT/);
  assert.match(persist.text, /WHERE EXISTS \(SELECT 1 FROM cleared_activities\) OR EXISTS \(SELECT 1 FROM cleared_opportunities\)/);
  assert.match(persist.text, /WHERE EXISTS \(SELECT 1 FROM persisted_note\)/);
  assert.doesNotMatch(persist.text, /INSERT INTO[\s\S]+VALUES \([\s\S]+\) WHERE/);
  assert.equal(followUpShouldPersistNote([[], []]), false);
  assert.equal(followUpShouldPersistNote([[{ id: "act-1" }]]), true);
  assert.equal(followUpShouldPersistNote([{ rows: [] }, { rows: [{ id: "opp-9" }] }]), true);

  const statements = buildCrmFollowUpWriteStatements({
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    write: completeWrite({ activityId: "act-1", opportunityId: "opp-9", accountId: "1001" }),
    target: { activityId: "act-1", opportunityId: "opp-9", accountCustNum: "1001" },
    activityCols: activityCols(),
    opportunityCols: oppCols(),
    asOf: "2026-09-18",
  });
  const persistWrite = crmFollowUpWritePersistStatement(statements);
  assert.ok(persistWrite);
  assert.match(persistWrite && persistWrite.text || "", /IS NOT NULL/);
  const clearOpp = statements.filter(function (row) {
    return row.kind === "clear" && /crm_opportunities/.test(row.text);
  })[0];
  assert.match(clearOpp.text, /tenant_id/);
});

test("tenant matchers fail closed and the opportunity UPDATE keeps its tenant filter", function () {
  assert.throws(function () {
    requireTenantMatchers([]);
  }, /require a tenant matcher/);
  assert.throws(function () {
    requireCrmFollowUpTenantId("");
  }, /require a tenant matcher/);
  assert.throws(function () {
    requireCrmFollowUpTenantId("   ");
  }, /require a tenant matcher/);
  assert.throws(function () {
    buildCrmFollowUpWriteStatements({
      tenantId: "",
      write: completeWrite({ activityId: "act-1", accountId: "1001" }),
      target: { activityId: "act-1", opportunityId: "", accountCustNum: "1001" },
      activityCols: activityCols(),
      asOf: "2026-09-18",
    });
  }, /require a tenant matcher/);
  assert.equal(requireCrmFollowUpTenantId("57baba9b-11f3-4fb2-af43-a0354a48421b"), "57baba9b-11f3-4fb2-af43-a0354a48421b");
});

test("complete note does not bind a padded customer number to nte_customer_id", function () {
  const padded = buildCrmFollowUpWriteStatements({
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    write: completeWrite({ activityId: "act-1", accountId: "0000238" }),
    target: { activityId: "act-1", opportunityId: "", accountCustNum: "0000238" },
    activityCols: { ...activityCols(), customer: "nte_customer_id" },
    asOf: "2026-10-23",
  });
  const persistPadded = crmFollowUpWritePersistStatement(padded);
  assert.ok(persistPadded);
  assert.doesNotMatch(persistPadded && persistPadded.text ? persistPadded.text : "", /nte_customer_id/);
  assert.equal(persistPadded && persistPadded.params.indexOf("0000238") >= 0, true);

  const uuid = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  const lookup = buildCrmFollowUpWriteStatements({
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    write: completeWrite({ activityId: "act-2", accountId: uuid }),
    target: { activityId: "act-2", opportunityId: "", accountCustNum: uuid },
    activityCols: { ...activityCols(), customer: "nte_customer_id" },
    asOf: "2026-10-23",
  });
  const persistUuid = crmFollowUpWritePersistStatement(lookup);
  assert.ok(persistUuid);
  assert.match(persistUuid && persistUuid.text ? persistUuid.text : "", /nte_customer_id/);
  assert.equal(persistUuid && persistUuid.params.indexOf(uuid) >= 0, true);
});

test("opportunity UPDATE keeps its tenant filter when matchers are present", function () {
  assert.throws(function () {
    buildClearActivityFollowUpSql({
      tenantColumn: "tenant_id",
      idColumn: "id",
      followUpAtColumn: "follow_up_at",
      tenantMatchers: [],
      activityId: "act-1",
      asOf: "2026-09-18",
      timezone: CRM_TODAY_TZ,
    });
  }, /require a tenant matcher/);
  assert.throws(function () {
    buildClearOpportunityNextActionSql({
      tenantColumn: null,
      idColumn: "id",
      nextActionDueColumn: "next_action_due",
      tenantMatchers: ["t-a"],
      opportunityId: "opp-9",
    });
  }, /opportunity tenant column/);
  const clearOpp = buildClearOpportunityNextActionSql({
    tenantColumn: "tenant_id",
    idColumn: "id",
    nextActionColumn: "next_action",
    nextActionDueColumn: "next_action_due",
    tenantMatchers: ["t-a"],
    opportunityId: "opp-9",
  });
  assert.match(clearOpp.text, /"tenant_id"/);
  assert.doesNotMatch(clearOpp.text, /TRUE/);
});

test("non-UUID tenants still get an audit row and reschedule writes followup.rescheduled", function () {
  const yb = crmAuditTenantKey("57baba9b-11f3-4fb2-af43-a0354a48421b");
  const tag = crmAuditTenantKey("yb");
  const other = crmAuditTenantKey("acme");
  const otherAgain = crmAuditTenantKey("acme");
  assert.equal(yb, "57baba9b-11f3-4fb2-af43-a0354a48421b");
  assert.equal(tag, yb);
  assert.match(other, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(other, otherAgain);
  assert.notEqual(other, yb);
  assert.throws(function () {
    buildCrmFollowUpWriteStatements({
      tenantId: "acme",
      write: {
        mode: "reschedule",
        activityId: "act-1",
        opportunityId: "",
        accountId: "1001",
        note: "",
        followUpAt: "2026-09-25",
        nextAction: "Call again",
      },
      target: { activityId: "act-1", opportunityId: "", accountCustNum: "1001" },
      activityCols: activityCols(),
      asOf: "2026-09-18",
    });
  }, /require a tenant matcher/);
  const statements = buildCrmFollowUpWriteStatements({
    tenantId: yb,
    write: {
      mode: "reschedule",
      activityId: "act-1",
      opportunityId: "",
      accountId: "1001",
      note: "",
      followUpAt: "2026-09-25",
      nextAction: "Call again",
    },
    target: { activityId: "act-1", opportunityId: "", accountCustNum: "1001" },
    activityCols: activityCols(),
    asOf: "2026-09-18",
  });
  const persist = crmFollowUpWritePersistStatement(statements);
  assert.ok(persist);
  assert.equal(persist && persist.params.indexOf(yb) >= 0, true);
  assert.equal(persist && persist.params.indexOf(CRM_FOLLOWUP_RESCHEDULED_EVENT) >= 0, true);
});

test("Today dedupe keeps two distinct activity reminders on the same opportunity and day", function () {
  const first = todayItem({
    id: "act-1",
    activityId: "act-1",
    opportunityId: "opp-9",
    followUpAt: "2026-09-16T12:00:00.000Z",
    kind: "call",
  });
  const second = todayItem({
    id: "act-2",
    activityId: "act-2",
    opportunityId: "opp-9",
    followUpAt: "2026-09-16T15:00:00.000Z",
    kind: "note",
  });
  const nextAction = todayItem({
    id: "opp-next:opp-9",
    opportunityId: "opp-9",
    followUpAt: "2026-09-16",
    kind: "next_action",
    type: "next_action",
  });
  const merged = dedupeTodayFollowUps([first, second, nextAction]);
  assert.equal(merged.length, 2);
  const activityIds = merged
    .map(function (row) {
      return row.activityId;
    })
    .sort();
  assert.deepEqual(activityIds, ["act-1", "act-2"]);
});

test("reschedule with a time keeps the New York date across DST", function () {
  const evening = parseCrmFollowUpCompleteWrite({
    mode: "reschedule",
    activityId: "act-1",
    followUpAt: "2026-11-03T21:00:00-05:00",
  });
  assert.ok(!("error" in evening));
  if ("error" in evening) return;
  assert.equal(evening.followUpAt, "2026-11-03");

  const utcSliceWouldBeNextDay = new Date("2026-11-03T21:00:00-05:00").toISOString().slice(0, 10);
  assert.equal(utcSliceWouldBeNextDay, "2026-11-04");

  const springEdt = parseCrmFollowUpCompleteWrite({
    mode: "reschedule",
    activityId: "act-1",
    followUpAt: "2026-03-08T03:30:00-04:00",
  });
  assert.ok(!("error" in springEdt));
  if ("error" in springEdt) return;
  assert.equal(springEdt.followUpAt, "2026-03-08");

  const fallEdt = parseCrmFollowUpCompleteWrite({
    mode: "reschedule",
    activityId: "act-1",
    followUpAt: "2026-11-01T01:30:00-04:00",
  });
  const fallEst = parseCrmFollowUpCompleteWrite({
    mode: "reschedule",
    activityId: "act-1",
    followUpAt: "2026-11-01T01:30:00-05:00",
  });
  assert.ok(!("error" in fallEdt) && !("error" in fallEst));
  if ("error" in fallEdt || "error" in fallEst) return;
  assert.equal(fallEdt.followUpAt, "2026-11-01");
  assert.equal(fallEst.followUpAt, "2026-11-01");

  const sql = buildClearActivityFollowUpSql({
    tenantColumn: "tenant_id",
    idColumn: "id",
    followUpAtColumn: "follow_up_at",
    tenantMatchers: ["t-a"],
    activityId: "act-1",
    opportunityId: "opp-9",
    opportunityColumn: "opportunity_id",
    asOf: "2026-11-01",
    timezone: CRM_TODAY_TZ,
  });
  assert.match(sql.text, /follow_up_at"::timestamptz AT TIME ZONE 'America\/New_York'/);
});
