import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  addCalendarDays,
  composeRouteStops,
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
  CRM_ROUTE_HREF,
  CRM_VISIT_OUTCOMES,
} from "./fieldSales";
import type { CrmFieldFollowUp } from "./fieldPath";

const here = dirname(fileURLToPath(import.meta.url));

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
  assert.equal(crmTelHref("(404) 555-0100"), "tel:4045550100");
  assert.equal(crmTelHref("+1 404 555 0100"), "tel:+14045550100");
  assert.equal(crmTelHref("  "), "");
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
  const voice = readFileSync(join(here, "../../components/crm/CrmVoiceNoteSlot.tsx"), "utf8");
  const outcome = readFileSync(join(here, "../../components/crm/CrmVisitOutcomeSlot.tsx"), "utf8");
  const route = readFileSync(join(here, "../../crm/route/CrmRouteClient.tsx"), "utf8");
  const page = readFileSync(join(here, "../../crm/route/page.tsx"), "utf8");
  const card = readFileSync(join(here, "../../components/crm/CrmTodaySalespersonCard.tsx"), "utf8");
  const src = voice + outcome + route + page + card;
  assert.match(voice, /persistFieldSalesWrite/);
  assert.match(voice, /speechRecognitionCtor/);
  assert.match(outcome, /persistFieldSalesWrite/);
  assert.match(outcome, /nextFollowUpFromOutcome/);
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
