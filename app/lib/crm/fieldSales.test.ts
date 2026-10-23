import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  addCalendarDays,
  composeRouteStops,
  crmFieldOpenLabel,
  crmRouteHref,
  crmTelHref,
  crmVisitOutcome,
  dequeueFieldSalesWrite,
  enqueueFieldSalesWrite,
  nextFollowUpFromOutcome,
  parseCrmVisitOutcomeId,
  parseFieldSalesQueue,
  routeEmptyCopy,
  visitOutcomeBody,
  voiceNoteBody,
  CRM_FIELD_ACTION_CLASS,
  CRM_FIELD_ACTION_GRID_CLASS,
  CRM_FIELD_QUICK_ACTION_LABELS,
  CRM_FIELD_QUICK_ACTIONS_SLOT,
  CRM_FIELD_STICKY_SLOT,
  CRM_ROUTE_HREF,
  CRM_VISIT_OUTCOMES,
} from "./fieldSales";
import type { CrmFieldFollowUp } from "./fieldPath";

const here = dirname(fileURLToPath(import.meta.url));

function read(rel: string) {
  return readFileSync(join(here, rel), "utf8");
}

function followUp(partial: Partial<CrmFieldFollowUp>): CrmFieldFollowUp {
  return {
    id: "fu-1",
    date: "2026-09-20",
    followUpAt: "2026-09-20",
    dueAt: "2026-09-20",
    kind: "call",
    title: "Acme",
    body: "Check stock",
    completed: false,
    accountId: "A1",
    accountName: "Acme",
    opportunityId: "O1",
    opportunityName: "Q1",
    stage: "Quote",
    nextAction: "Check stock",
    contactId: "C1",
    contactName: "Pat",
    phone: "404-555-0100",
    href: "/crm/accounts/A1",
    activityId: "",
    ...partial,
  };
}

test("tap-to-call strips junk and keeps a leading plus", function () {
  assert.equal(crmTelHref("4045550100"), "tel:4045550100");
  assert.equal(crmTelHref("(404) 555-0100"), "tel:4045550100");
  assert.equal(crmTelHref("+1 404 555 0100"), "tel:+14045550100");
  assert.equal(crmTelHref("+1 404-555-0100"), "tel:+14045550100");
  assert.equal(crmTelHref("555"), "");
  assert.equal(crmTelHref("  "), "");
  assert.equal(crmTelHref(""), "");
  assert.equal(crmTelHref(null), "");
});

test("visit outcomes schedule the next follow-up without a second table", function () {
  assert.equal(CRM_VISIT_OUTCOMES.length, 8);
  assert.equal(parseCrmVisitOutcomeId("voicemail"), "voicemail");
  assert.equal(parseCrmVisitOutcomeId("nope"), "spoke");
  assert.equal(crmVisitOutcome("no_answer").days, 1);
  assert.equal(crmVisitOutcome("not_interested").days, null);
  assert.equal(addCalendarDays("2026-09-20", 2), "2026-09-22");
  assert.equal(nextFollowUpFromOutcome("voicemail", "2026-09-20"), "2026-09-22");
  assert.equal(nextFollowUpFromOutcome("no_answer", "2026-09-20"), "2026-09-21");
  assert.equal(nextFollowUpFromOutcome("spoke", "2026-09-20"), "2026-09-27");
  assert.equal(nextFollowUpFromOutcome("not_interested", "2026-09-20"), "");
  assert.equal(visitOutcomeBody("quote", "Wants 20 cases"), "Visit outcome: Quote requested\nWants 20 cases");
  assert.match(voiceNoteBody("Left a sample", 75), /Voice note \(1:15\)/);
  assert.match(voiceNoteBody(""), /no transcript/);
});

test("route list keeps today’s stops and adds nearby book accounts once", function () {
  const stops = composeRouteStops({
    followUps: [followUp({})],
    nearbyAccounts: [
      {
        nteCustomerId: "A1",
        name: "Acme",
        accountNumber: "100",
        status: "Active",
        phone: "404-555-0100",
        email: "",
        creditHold: false,
        informCustomerId: "A1",
        distanceMiles: 0.4,
      },
      {
        nteCustomerId: "B2",
        name: "Beta",
        accountNumber: "200",
        status: "Active",
        phone: "404-555-0199",
        email: "",
        creditHold: false,
        informCustomerId: "B2",
        distanceMiles: 1.2,
      },
    ],
    nearbyLimit: 8,
  });
  assert.equal(stops.length, 2);
  assert.equal(stops[0].source, "today");
  assert.equal(stops[0].stopNumber, 1);
  assert.equal(stops[1].source, "nearby");
  assert.equal(stops[1].accountId, "B2");
  assert.equal(crmRouteHref({ date: "2026-09-20" }), "/crm/route?date=2026-09-20");
  assert.equal(CRM_ROUTE_HREF, "/crm/route");
  assert.match(routeEmptyCopy().body, /Near me/);
});

test("offline queue is JSON-only and drops bad rows", function () {
  const queued = enqueueFieldSalesWrite([], {
    id: "q1",
    kind: "voice",
    type: "note",
    body: "Voice note\nHello",
    accountId: "A1",
    createdAt: "2026-09-20T12:00:00.000Z",
  });
  assert.equal(queued.length, 1);
  assert.equal(parseFieldSalesQueue([{ id: "bad" }]).length, 0);
  assert.equal(dequeueFieldSalesWrite(queued, "q1").length, 0);
});

test("field-sales UI reuses Today persist helpers and never invents CrmFieldVoiceButton", function () {
  const voice = read("../../components/crm/CrmVoiceNoteSlot.tsx");
  const outcome = read("../../components/crm/CrmVisitOutcomeSlot.tsx");
  const route = read("../../crm/route/CrmRouteClient.tsx");
  const page = read("../../crm/route/page.tsx");
  const card = read("../../components/crm/CrmTodaySalespersonCard.tsx");
  const src = voice + outcome + route + page + card;
  assert.match(voice, /persistFieldSalesWrite/);
  assert.match(voice, /speechRecognitionCtor/);
  assert.match(outcome, /persistFieldSalesWrite/);
  assert.match(outcome, /nextFollowUpFromOutcome/);
  assert.match(outcome, /Complete \(no further follow-up\)/);
  assert.match(card, /CrmTodayCompleteSlot/);
  assert.match(route, /composeRouteStops/);
  assert.match(route, /fetchFieldFollowUps/);
  assert.match(route, /CrmTodaySalespersonCard/);
  assert.match(page, /CrmRouteClient/);
  assert.match(card, /CrmVoiceNoteSlot/);
  assert.match(card, /CrmVisitOutcomeSlot/);
  assert.doesNotMatch(src, /commission/i);
  assert.doesNotMatch(src, /NTE_/);
  assert.doesNotMatch(src, /ALTER TABLE/);
  assert.doesNotMatch(src, /CREATE TABLE/);
  assert.doesNotMatch(src, /Hermes/i);
  assert.equal(existsSync(join(here, "../../components/crm/CrmFieldVoiceButton.tsx")), false);
});

test("field-sales tel hrefs stay tap-to-call and skip junk numbers", function () {
  assert.deepEqual(CRM_FIELD_QUICK_ACTION_LABELS, ["Call", "Log", "Reschedule", "Open"]);
  assert.equal(CRM_FIELD_QUICK_ACTIONS_SLOT, "field-quick-actions");
  assert.equal(CRM_FIELD_STICKY_SLOT, "field-sticky-actions");
  assert.match(CRM_FIELD_ACTION_GRID_CLASS, /grid-cols-2/);
  assert.match(CRM_FIELD_ACTION_CLASS, /min-h-11/);
  assert.equal(crmFieldOpenLabel("contacts"), "Open");
  assert.equal(crmFieldOpenLabel("account"), "Open account");
});

test("Today / Pipeline / detail keep field-sales taps and do not overflow the phone", function () {
  const card = read("../../components/crm/CrmTodaySalespersonCard.tsx");
  const actions = read("../../components/crm/CrmFieldQuickActions.tsx");
  const sticky = read("../../components/crm/CrmFieldStickyActions.tsx");
  const pipeline = read("../../crm/opportunities/OpportunityPipeline.tsx");
  const openList = read("../../crm/opportunities/OpenOpportunitiesTable.tsx");
  const account = read("../../crm/accounts/[id]/page.tsx");
  const opportunity = read("../../crm/opportunities/[id]/page.tsx");
  const today = read("../../crm/today/page.tsx");
  const layout = read("../../crm/layout.tsx");
  const src = card + actions + sticky + pipeline + openList + account + opportunity + today + layout;

  assert.match(card, /CrmFieldQuickActions/);
  assert.match(card, /overflow-hidden/);
  assert.match(actions, /data-crm-slot=\{CRM_FIELD_QUICK_ACTIONS_SLOT\}/);
  assert.match(actions, /stretch/);
  const logSlot = read("../../components/crm/CrmTodayLogSlot.tsx");
  const reschedule = read("../../components/crm/CrmTodayRescheduleSlot.tsx");
  assert.match(logSlot, /w-full sm:w-auto/);
  assert.match(reschedule, /w-full sm:w-auto/);
  assert.match(actions, />Call</);
  assert.match(actions, /openLabel \|\| "Open"/);
  assert.match(sticky, /data-crm-slot=\{CRM_FIELD_STICKY_SLOT\}/);
  assert.match(sticky, /fixed inset-x-0 bottom-0/);
  assert.match(sticky, /md:static/);

  assert.match(pipeline, /lg:overflow-x-auto/);
  assert.match(pipeline, /lg:w-\[16\.5rem\]/);
  assert.match(pipeline, /w-full min-w-0/);
  assert.doesNotMatch(pipeline, /className="flex gap-3 overflow-x-auto/);
  assert.match(pipeline, />\s*Open\s*</);

  assert.match(openList, /lg:hidden/);
  assert.match(openList, /hidden overflow-x-auto table-scroll lg:block/);
  assert.match(openList, /min-h-11 w-full/);

  assert.match(account, /CrmFieldStickyActions/);
  assert.match(account, /CrmFieldQuickActions/);
  assert.match(account, /crmTelHref/);
  assert.match(opportunity, /CrmFieldStickyActions/);
  assert.match(opportunity, /CrmFieldQuickActions/);
  assert.match(today, /overflow-x-hidden/);
  assert.match(layout, /overflow-x-hidden/);

  assert.doesNotMatch(src, /commission/i);
  assert.doesNotMatch(src, /Hermes/i);
  assert.doesNotMatch(src, /CREATE TABLE/);
  assert.doesNotMatch(src, /ALTER TABLE/);
  assert.doesNotMatch(src, /ADD COLUMN/);
});
