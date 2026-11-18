import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CrmActivityNote } from "./activityModel";
import { crmActivityEntityHref } from "./activityModel";
import {
  applyNearMeDistances,
  todayStageChipValue,
  composeFallbackFollowUps,
  crmAccountActivitiesApi,
  crmActivityPatchApi,
  crmFieldHref,
  crmFollowUpsApi,
  crmTodayFollowUpsApi,
  parseCrmFieldActivityType,
  crmOpportunityActivitiesApi,
  crmFollowUpsCompleteApi,
  crmOpportunityNextActionApi,
  fieldActivityFromNote,
  fieldEmptyCopy,
  formatFieldDateLabel,
  formatFieldMiles,
  isMissingCoder4Route,
  localIsoDate,
  opportunityDueOnOrBefore,
  parseCrmFieldActivity,
  parseCrmFieldActivityList,
  parseCrmFieldFollowUp,
  parseCrmFieldFollowUpList,
  parseCrmFieldFollowUpKind,
  parseCrmFieldNextActionWrite,
  parseIsoDateParam,
  sortFieldFollowUps,
  CRM_TODAY_HREF,
} from "./fieldPath";
import { fetchFieldFollowUps, logFieldActivity, patchFieldActivity, patchOpportunityNextAction } from "./fieldPathClient";
import { CRM_NAV } from "./nav";
import type { CrmOpportunity } from "./opportunityModel";

const here = dirname(fileURLToPath(import.meta.url));

function note(partial: Partial<CrmActivityNote> & Pick<CrmActivityNote, "entityType" | "entityId" | "createdAt">): CrmActivityNote {
  return {
    id: partial.id || "n1",
    tenantId: "t1",
    entityType: partial.entityType,
    entityId: partial.entityId,
    entityName: partial.entityName || partial.entityId,
    nteCustomerId: partial.nteCustomerId || "",
    contactId: partial.contactId || "",
    opportunityId: partial.opportunityId || "",
    noteType: partial.noteType || "note",
    subject: partial.subject || "",
    body: partial.body || "hello",
    createdBy: "mike",
    createdAt: partial.createdAt,
    updatedAt: partial.updatedAt || partial.createdAt,
    href: partial.href || crmActivityEntityHref(partial.entityType, partial.entityId),
  };
}

function opp(partial: Partial<CrmOpportunity> & Pick<CrmOpportunity, "id" | "name" | "stage">): CrmOpportunity {
  return {
    nteCustomerId: partial.nteCustomerId || "A1",
    accountName: partial.accountName || "Acme",
    accountHref: "/crm/accounts/A1",
    contactId: "",
    stageRaw: partial.stage,
    amount: null,
    closeDate: partial.closeDate || "",
    probability: null,
    owner: "",
    notes: partial.notes || "",
    lostReason: "",
    nextAction: "",
    nextActionDue: "",
    quoteCount: 0,
    createdAt: "",
    updatedAt: "",
    ...partial,
  };
}

test("Field nav sits after Activity and does not insert above Contacts", function () {
  assert.deepEqual(
    CRM_NAV.map(function (item) {
      return item.id;
    }),
    ["home", "accounts", "contacts", "opportunities", "dash", "activity", "today", "audit"]
  );
  assert.equal(CRM_NAV[6].path, "/crm/today");
  assert.equal(CRM_NAV[2].id, "contacts");
  assert.equal(CRM_NAV[5].id, "activity");
});

test("Coder 4 field path URLs stay on the planned activity / follow-up shapes", function () {
  assert.equal(crmAccountActivitiesApi("A 1"), "/api/crm/accounts/A%201/activities");
  assert.equal(crmOpportunityActivitiesApi("opp-9"), "/api/crm/opportunities/opp-9/activities");
  assert.equal(crmActivityPatchApi("act-1"), "/api/crm/activities/act-1");
  assert.equal(crmTodayFollowUpsApi("2026-09-18"), "/api/crm/today?date=2026-09-18");
  assert.equal(crmFollowUpsApi("2026-09-18"), "/api/crm/sales/follow-ups?date=2026-09-18");
  assert.equal(crmOpportunityNextActionApi("opp-9"), "/api/crm/opportunities/opp-9/next-action");
  assert.equal(crmFollowUpsCompleteApi(), "/api/crm/follow-ups/complete");
  assert.equal(crmFieldHref({ date: "2026-09-18", log: true, accountId: "A1" }), "/crm/today?date=2026-09-18&log=1&account=A1");
  assert.equal(CRM_TODAY_HREF, "/crm/today");
  assert.equal(parseCrmFieldActivityType("meeting"), "note");
  assert.equal(parseCrmFieldActivityType("call"), "call");
  assert.equal(isMissingCoder4Route(404), true);
  assert.equal(isMissingCoder4Route(501), true);
  assert.equal(isMissingCoder4Route(500), false);
});

test("parsers accept Coder 4 camelCase and snake_case activity / follow-up rows", function () {
  const activity = parseCrmFieldActivity({
    id: "act-1",
    type: "call",
    body: "Left voicemail",
    account_id: "A1",
    account_name: "Acme",
    completed: false,
  });
  assert.ok(activity);
  assert.equal(activity.type, "call");
  assert.equal(activity.accountId, "A1");
  assert.equal(activity.entityType, "account");

  const list = parseCrmFieldActivityList({
    activities: [{ id: "2", noteType: "email", entityType: "opportunity", entityId: "o1", body: "sent" }],
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].type, "email");
  assert.equal(list[0].entityType, "opportunity");

  const follow = parseCrmFieldFollowUp({
    id: "f1",
    kind: "follow-up",
    title: "Compressor quote",
    nteCustomerId: "A1",
    opportunity_id: "o1",
    stage: "Quote",
    next_action: "Call buyer",
    follow_up_at: "2026-09-18T15:00:00.000Z",
  });
  assert.ok(follow);
  assert.equal(follow.kind, "next_action");
  assert.equal(follow.accountId, "A1");
  assert.equal(follow.opportunityId, "o1");
  assert.equal(follow.followUpAt, "2026-09-18");
  assert.equal(follow.dueAt, "2026-09-18");
  assert.equal(follow.stage, "Quote");
  assert.equal(parseCrmFieldFollowUpKind("call_log"), "call");

  const feed = parseCrmFieldFollowUpList({ date: "2026-09-18", follow_ups: [follow] });
  assert.equal(feed.date, "2026-09-18");
  assert.equal(feed.followUps.length, 1);

  const activityToday = parseCrmFieldFollowUp({
    id: "a1",
    kind: "activity",
    type: "call",
    body: "Left voicemail",
    accountCustNum: "1001",
    followUpAt: "2026-09-18T12:00:00.000Z",
  });
  assert.ok(activityToday);
  assert.equal(activityToday.kind, "call");
  assert.equal(activityToday.accountId, "1001");
  assert.equal(activityToday.accountCustNum, "1001");
  const oppToday = parseCrmFieldFollowUp({
    id: "opp-next:9",
    kind: "opportunity",
    type: "note",
    body: "Send revised quote",
    opportunityId: "opp-9",
    accountCustNum: "1001",
    follow_up_at: "2026-09-18",
  });
  assert.ok(oppToday);
  assert.equal(oppToday.kind, "next_action");
  assert.equal(oppToday.opportunityId, "opp-9");
  assert.equal(oppToday.accountId, "1001");
  assert.equal(oppToday.accountCustNum, "1001");
  const uuidAccount = parseCrmFieldFollowUp({
    id: "act-uuid",
    kind: "call",
    accountId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
    accountCustNum: "0000238",
    follow_up_at: "2026-09-18",
  });
  assert.ok(uuidAccount);
  assert.equal(uuidAccount.accountId, "15f130a1-65a2-45c3-8368-7c6f2acca868");
  assert.equal(uuidAccount.accountCustNum, "0000238");
  const uuidOnly = parseCrmFieldFollowUp({
    id: "act-uuid-only",
    kind: "call",
    accountId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
    follow_up_at: "2026-09-18",
  });
  assert.ok(uuidOnly);
  assert.equal(uuidOnly.accountId, "15f130a1-65a2-45c3-8368-7c6f2acca868");
  assert.equal(uuidOnly.accountCustNum, "");
  const asOfFeed = parseCrmFieldFollowUpList({ asOf: "2026-09-18", followUps: [activityToday] });
  assert.equal(asOfFeed.date, "2026-09-18");

  const write = parseCrmFieldNextActionWrite({ stage: "Quote", next_action: "Send cut sheet", next_action_at: "2026-09-19" });
  assert.equal("error" in write, false);
  if (!("error" in write)) {
    assert.equal(write.stage, "Quote");
    assert.equal(write.nextAction, "Send cut sheet");
    assert.equal(write.nextActionAt, "2026-09-19");
  }
});

test("fallback today list is open opps due today/overdue plus today's calls", function () {
  const today = "2026-09-18";
  const rows = composeFallbackFollowUps({
    today: today,
    opportunities: [
      opp({ id: "o1", name: "Due today", stage: "Quote", closeDate: "2026-09-18" }),
      opp({ id: "o2", name: "Overdue", stage: "Lead", closeDate: "2026-09-10" }),
      opp({ id: "o3", name: "Later", stage: "Quote", closeDate: "2026-09-30" }),
      opp({ id: "o4", name: "Won", stage: "Won", closeDate: "2026-09-18" }),
      opp({ id: "o5", name: "No date", stage: "Lead", closeDate: "" }),
    ],
    notes: [
      note({ id: "c1", entityType: "account", entityId: "A1", noteType: "call", createdAt: "2026-09-18T14:00:00.000Z" }),
      note({ id: "c2", entityType: "account", entityId: "A2", noteType: "call", createdAt: "2026-09-17T14:00:00.000Z" }),
      note({ id: "n1", entityType: "account", entityId: "A3", noteType: "note", createdAt: "2026-09-18T14:00:00.000Z" }),
    ],
  });
  const ids = rows.map(function (row) {
    return row.id;
  });
  assert.deepEqual(ids.sort(), ["act:c1", "opp:o1", "opp:o2", "opp:o5"].sort());
  assert.equal(opportunityDueOnOrBefore("2026-09-18", today), true);
  assert.equal(opportunityDueOnOrBefore("2026-09-19", today), false);
  assert.equal(opportunityDueOnOrBefore("", today), true);
});

test("Near me reorders field rows by account miles", function () {
  const rows = sortFieldFollowUps(
    applyNearMeDistances(
      [
        { ...followStub("far"), accountId: "B" },
        { ...followStub("near"), accountId: "A" },
        { ...followStub("none"), accountId: "C" },
      ],
      { A: 1.2, B: 40 }
    ),
    true
  );
  assert.deepEqual(
    rows.map(function (row) {
      return row.title;
    }),
    ["near", "far", "none"]
  );
  assert.equal(formatFieldMiles(1.2), "1.2 mi");
  assert.equal(formatFieldMiles(40), "40 mi");
});

function followStub(title: string) {
  return {
    id: title,
    date: "2026-09-18",
    followUpAt: "2026-09-18",
    dueAt: "2026-09-18",
    kind: "call" as const,
    title: title,
    body: "",
    completed: false,
    accountId: "",
    accountName: "",
    opportunityId: "",
    opportunityName: "",
    stage: "",
    nextAction: "",
    contactId: "",
    contactName: "",
    phone: "",
    href: "/crm/today",
    activityId: "",
  };
}

test("field client prefers Coder 4 follow-up and activity routes", async function () {
  const calls: string[] = [];
  const fetcher = async function (input: RequestInfo | URL, init?: RequestInit) {
    const url = String(input);
    calls.push(((init && init.method) || "GET") + " " + url);
    if (url.indexOf("/api/crm/today") >= 0) {
      return new Response(JSON.stringify({ date: "2026-09-18", followUps: [{ id: "f1", title: "From Coder 4", accountId: "A1", opportunityId: "opp-9", stage: "Quote", follow_up_at: "2026-09-18", type: "call" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.indexOf("/activities") >= 0 && init && init.method === "POST") {
      return new Response(JSON.stringify({ activity: { id: "a1", type: "call", body: "Logged", accountId: "A1" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error("unexpected " + url);
  };
  const feed = await fetchFieldFollowUps("2026-09-18", fetcher as typeof fetch);
  assert.equal(feed.source, "coder4");
  assert.equal(feed.followUps[0].title, "From Coder 4");
  assert.equal(feed.followUps[0].stage, "Quote");
  assert.equal(feed.followUps[0].opportunityId, "opp-9");
  const logged = await logFieldActivity({ accountId: "A1", type: "call", body: "Logged" }, fetcher as typeof fetch);
  assert.equal(logged.source, "coder4");
  assert.equal(logged.activity && logged.activity.id, "a1");
  assert.ok(
    calls.some(function (row) {
      return row.indexOf("/api/crm/accounts/A1/activities") >= 0;
    })
  );
});

test("Today chips take live opportunity.stage when the today payload is empty or stale Lead", async function () {
  assert.equal(todayStageChipValue(""), "");
  assert.equal(todayStageChipValue("Lead"), "Lead");
  assert.equal(todayStageChipValue("Quote"), "Quote");
  const oppId = "15f130a1-65a2-45c3-8368-7c6f2acca868";
  const fetcher = async function (input: RequestInfo | URL, init?: RequestInit) {
    const url = String(input);
    const method = (init && init.method) || "GET";
    if (url.indexOf("/api/crm/today") >= 0) {
      return new Response(
        JSON.stringify({
          date: "2026-09-18",
          followUps: [
            {
              id: "opp-next:" + oppId,
              kind: "next_action",
              title: "TEST",
              opportunityId: oppId,
              stage: "",
              follow_up_at: "2026-09-18",
              type: "next_action",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url === "/api/crm/opportunities" && method === "GET") {
      return new Response(
        JSON.stringify({
          opportunities: [opp({ id: oppId, name: "TEST", stage: "Quote", closeDate: "2026-09-18" })],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error("unexpected " + method + " " + url);
  };
  const feed = await fetchFieldFollowUps("2026-09-18", fetcher as typeof fetch);
  assert.equal(feed.source, "coder4");
  assert.equal(feed.followUps[0].opportunityId, oppId);
  assert.equal(feed.followUps[0].stage, "Quote");
  assert.equal(todayStageChipValue(feed.followUps[0].stage), "Quote");

  const staleLead = await fetchFieldFollowUps(
    "2026-09-18",
    async function (input: RequestInfo | URL, init?: RequestInit) {
      const url = String(input);
      const method = (init && init.method) || "GET";
      if (url.indexOf("/api/crm/today") >= 0) {
        return new Response(
          JSON.stringify({
            date: "2026-09-18",
            followUps: [{ id: "opp-next:" + oppId, kind: "next_action", opportunityId: oppId, stage: "Lead", follow_up_at: "2026-09-18" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.indexOf("/api/crm/opportunities/" + oppId) >= 0 && method === "GET") {
        return new Response(JSON.stringify({ opportunity: { id: oppId, stage: "Quote" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.indexOf("/api/crm/opportunities") >= 0 && method === "GET") {
        return new Response(JSON.stringify({ opportunities: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error("unexpected " + method + " " + url);
    } as typeof fetch
  );
  assert.equal(staleLead.followUps[0].stage, "Quote");
});

test("field client falls back to existing activity / opportunity APIs when Coder 4 routes 404", async function () {
  const fetcher = async function (input: RequestInfo | URL, init?: RequestInit) {
    const url = String(input);
    const method = (init && init.method) || "GET";
    if (url.indexOf("/api/crm/today") >= 0 || url.indexOf("/api/crm/sales/follow-ups") >= 0) {
      return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    }
    if (url.indexOf("/api/crm/opportunities") >= 0 && method === "GET" && url.indexOf("next-action") < 0) {
      return new Response(
        JSON.stringify({
          opportunities: [opp({ id: "o1", name: "Due", stage: "Quote", closeDate: "2026-09-18" })],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.indexOf("/api/crm/activity") === 0 && method === "GET") {
      return new Response(JSON.stringify({ notes: [], lastTouches: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.indexOf("/api/crm/accounts/A1/activities") >= 0 && method === "POST") {
      return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    }
    if (url === "/api/crm/activity" && method === "POST") {
      return new Response(
        JSON.stringify({
          note: {
            id: "legacy",
            entityType: "account",
            entityId: "A1",
            nteCustomerId: "A1",
            noteType: "call",
            body: "Hi",
            createdAt: "2026-09-18T12:00:00.000Z",
          },
          lastTouchAt: "2026-09-18T12:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.indexOf("/next-action") >= 0) return new Response(JSON.stringify({ error: "not found" }), { status: 501 });
    if (url === "/api/crm/opportunities/o1" && method === "PATCH") {
      return new Response(JSON.stringify({ opportunity: { id: "o1", stage: "Quote" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.indexOf("/api/crm/activities/") >= 0 && method === "PATCH") {
      return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    }
    throw new Error("unexpected " + method + " " + url);
  };

  const feed = await fetchFieldFollowUps("2026-09-18", fetcher as typeof fetch);
  assert.equal(feed.source, "fallback");
  assert.equal(feed.followUps.length, 1);
  assert.equal(feed.followUps[0].opportunityId, "o1");

  const logged = await logFieldActivity({ accountId: "A1", type: "call", body: "Hi" }, fetcher as typeof fetch);
  assert.equal(logged.source, "fallback");
  assert.equal(logged.activity && logged.activity.id, "legacy");

  const staged = await patchOpportunityNextAction("o1", { stage: "Quote", nextAction: "Call" }, fetcher as typeof fetch);
  assert.equal(staged.source, "fallback");
  assert.equal(staged.stage, "Quote");
  assert.equal(staged.error, "");

  const done = await patchFieldActivity("act-1", { completed: true }, fetcher as typeof fetch);
  assert.equal(done.source, "fallback");
  assert.equal(done.status, 200);
});

test("field helpers format today and empty copy without inventing a second activity table", function () {
  const now = new Date(2026, 8, 18, 12);
  assert.equal(localIsoDate(now), "2026-09-18");
  const after7pmEt = new Date("2026-11-11T00:30:00.000Z");
  assert.equal(after7pmEt.toISOString().slice(0, 10), "2026-11-11");
  assert.equal(localIsoDate(after7pmEt), "2026-11-10");
  assert.equal(parseIsoDateParam("2026-09-18T09:00:00.000Z"), "2026-09-18");
  assert.equal(formatFieldDateLabel("2026-09-18", now), "Today");
  assert.equal(fieldEmptyCopy().title, "Nothing on the list yet");
  const mapped = fieldActivityFromNote(
    note({ entityType: "account", entityId: "A1", nteCustomerId: "A1", createdAt: "2026-09-18T12:00:00.000Z", noteType: "call" })
  );
  assert.equal(mapped.type, "call");
  assert.equal(mapped.accountId, "A1");

  const clientSrc = readFileSync(join(here, "fieldPathClient.ts"), "utf8");
  const modelSrc = readFileSync(join(here, "fieldPath.ts"), "utf8");
  const pageSrc = readFileSync(join(here, "../../crm/today/page.tsx"), "utf8");
  const listSrc = readFileSync(join(here, "../../crm/today/CrmFieldClient.tsx"), "utf8");
  const logSlotSrc = readFileSync(join(here, "../../components/crm/CrmTodayLogSlot.tsx"), "utf8");
  const stageSlotSrc = readFileSync(join(here, "../../components/crm/CrmTodayStageSlot.tsx"), "utf8");
  const uiSrc = pageSrc + listSrc + logSlotSrc + stageSlotSrc;
  assert.match(modelSrc, /\/api\/crm\/today/);
  assert.match(modelSrc, /follow_up_at/);
  assert.match(modelSrc, /\/api\/crm\/accounts\//);
  assert.match(clientSrc, /follow_up_at/);
  assert.match(clientSrc, /fetchCrmActivity/);
  assert.match(clientSrc, /logFieldActivity/);
  assert.match(clientSrc, /patchOpportunityNextAction/);
  assert.match(pageSrc, /searchParams\.log/);
  assert.match(pageSrc, /searchParams\.account/);
  assert.match(pageSrc, /searchParams\.opp/);
  assert.match(listSrc, /data-crm-slot="today-quick-log-fab"/);
  assert.match(logSlotSrc, /data-crm-slot="today-quick-log"/);
  assert.match(logSlotSrc, /logFieldActivity/);
  assert.match(stageSlotSrc, /data-crm-slot="today-stage"/);
  assert.match(stageSlotSrc, /patchOpportunityNextAction/);
  assert.match(stageSlotSrc, /todayStageChipValue/);
  assert.match(stageSlotSrc, /fetchCrmOpportunity/);
  assert.doesNotMatch(stageSlotSrc, /parseOpportunityStage\(stage\)/);
  assert.equal(existsSync(join(here, "../../components/crm/CrmFieldLogSheet.tsx")), false);
  assert.equal(existsSync(join(here, "../../components/crm/CrmFieldStagePad.tsx")), false);
  assert.equal(existsSync(join(here, "../../components/crm/CrmFieldVoiceButton.tsx")), false);
  assert.doesNotMatch(clientSrc, /CREATE TABLE/);
  assert.doesNotMatch(modelSrc + clientSrc + uiSrc, /commission/i);
});
