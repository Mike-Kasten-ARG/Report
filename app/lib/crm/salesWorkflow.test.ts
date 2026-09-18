import test from "node:test";
import assert from "node:assert/strict";
import { crmActivityEntityHref, type CrmActivityNote } from "./activityModel";
import {
  buildSalesTodayList,
  composeCrmActivitySubject,
  displayCrmActivitySubject,
  parseCrmActivityMeta,
  parseIsoDate,
  parseStageNextActionFields,
  requireNextActionForStage,
  requireStageChangeNextAction,
  requireStageNextAction,
  todayIso,
} from "./salesWorkflow";

function note(partial: Partial<CrmActivityNote> & Pick<CrmActivityNote, "id" | "entityId" | "subject">): CrmActivityNote {
  return {
    id: partial.id,
    tenantId: "t1",
    entityType: partial.entityType || "opportunity",
    entityId: partial.entityId,
    entityName: partial.entityName || partial.entityId,
    nteCustomerId: "",
    contactId: "",
    opportunityId: partial.entityType === "opportunity" ? partial.entityId : "",
    noteType: "call",
    subject: partial.subject,
    followUpAt: partial.followUpAt || "",
    body: partial.body || "called",
    createdBy: "mike",
    createdAt: "2026-09-18T12:00:00.000Z",
    updatedAt: "2026-09-18T12:00:00.000Z",
    href: crmActivityEntityHref(partial.entityType || "opportunity", partial.entityId),
  };
}

test("follow-up and next-action encode on crm_activities.subject without new columns", function () {
  const subject = composeCrmActivitySubject({
    followUpAt: "2026-09-22",
    nextAction: "Call buyer about quote",
    title: "Acme deal",
  });
  assert.equal(subject, "due:2026-09-22 | next:Call buyer about quote | Acme deal");
  const meta = parseCrmActivityMeta(subject);
  assert.equal(meta.followUpAt, "2026-09-22");
  assert.equal(meta.nextAction, "Call buyer about quote");
  assert.equal(meta.title, "Acme deal");
  assert.equal(displayCrmActivitySubject(subject), "Acme deal");
  assert.equal(parseIsoDate("2026-09-22T15:00:00.000Z"), "2026-09-22");
});

test("Quote/Won/Lost require next_action text and follow-up date", function () {
  assert.equal(requireNextActionForStage("Lead"), false);
  assert.equal(requireNextActionForStage("Quote"), true);
  assert.equal(requireNextActionForStage("Won"), true);
  assert.equal(requireNextActionForStage("Lost"), true);
  assert.match(requireStageNextAction({ stage: "Quote", nextAction: "", followUpAt: "2026-09-22" }), /Next action/);
  assert.match(requireStageNextAction({ stage: "Won", nextAction: "Send kickoff", followUpAt: "" }), /Follow-up date/);
  assert.equal(requireStageNextAction({ stage: "Lost", nextAction: "Revisit Q1", followUpAt: "2026-10-01" }), "");
  assert.equal(requireStageNextAction({ stage: "Lead", nextAction: "", followUpAt: "" }), "");
  assert.equal(
    requireStageChangeNextAction({ from: "Lead", to: "Quote", nextAction: "", followUpAt: "2026-09-22" }),
    "Next action is required before moving to Quote, Won, or Lost."
  );
  assert.equal(
    requireStageChangeNextAction({ from: "Quote", to: "Quote", nextAction: "", followUpAt: "" }),
    ""
  );
  assert.equal(
    requireStageChangeNextAction({
      from: "Lead",
      to: "Won",
      nextAction: "Schedule kickoff",
      followUpAt: "2026-09-22",
    }),
    ""
  );
  const fields = parseStageNextActionFields({ next_action: " Call buyer ", follow_up_at: "2026-09-22T12:00:00Z" });
  assert.equal(fields.nextAction, "Call buyer");
  assert.equal(fields.followUpAt, "2026-09-22");
});

test("today list is due-today plus overdue, not a month grid", function () {
  const list = buildSalesTodayList({
    today: "2026-09-18",
    activities: [
      note({ id: "1", entityId: "o1", entityName: "Today deal", subject: "due:2026-09-18 | next:Call", followUpAt: "2026-09-18" }),
      note({ id: "2", entityId: "o2", entityName: "Late deal", subject: "due:2026-09-10 | next:Email", followUpAt: "2026-09-10" }),
      note({ id: "3", entityId: "o3", entityName: "Later", subject: "due:2026-09-25 | next:Quote", followUpAt: "2026-09-25" }),
      note({ id: "4", entityId: "a1", entityType: "account", subject: "Voicemail" }),
    ],
  });
  assert.equal(list.date, "2026-09-18");
  assert.equal(list.href, "/crm/today");
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].name, "Today deal");
  assert.equal(list.overdue.length, 1);
  assert.equal(list.overdue[0].name, "Late deal");
  assert.ok(todayIso().length === 10);
});
