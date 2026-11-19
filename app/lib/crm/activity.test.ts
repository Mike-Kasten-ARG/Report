import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CRM_NAV } from "./nav";
import {
  CRM_ACTIVITY_API,
  CRM_ACTIVITY_HREF,
  CRM_ACTIVITY_TABLE,
  crmActivityEntityHref,
  crmActivityHref,
  crmActivityNoteTypeLabel,
  crmActivitySetupError,
  crmActivitySubjectFromBody,
  inferCrmActivityEntity,
  compareCrmActivityNotes,
  lastTouchFromNotes,
  lastTouchesFromNotes,
  mapCrmActivityRow,
  parseCrmActivityEntityType,
  parseCrmActivityNoteType,
  requireCrmActivityBody,
  requireCrmActivityEntityId,
  requireCrmActivityWriteEntityType,
  type CrmActivityNote,
} from "./activityModel";

const here = dirname(fileURLToPath(import.meta.url));

function note(
  partial: Partial<CrmActivityNote> & Pick<CrmActivityNote, "entityType" | "entityId" | "createdAt">
): CrmActivityNote {
  return {
    id: partial.id || "n1",
    tenantId: partial.tenantId || "t1",
    entityType: partial.entityType,
    entityId: partial.entityId,
    entityName: partial.entityName || partial.entityId,
    nteCustomerId: partial.nteCustomerId || "",
    contactId: partial.contactId || "",
    opportunityId: partial.opportunityId || "",
    noteType: partial.noteType || "note",
    subject: partial.subject || "",
    body: partial.body || "hello",
    createdBy: partial.createdBy || "mike",
    createdAt: partial.createdAt,
    updatedAt: partial.updatedAt || partial.createdAt,
    href: partial.href || crmActivityEntityHref(partial.entityType, partial.entityId),
  };
}

test("CRM nav appends Activity after Pipeline / Manager Dashboard and does not insert above Contacts", function () {
  assert.deepEqual(
    CRM_NAV.map(function (item) {
      return item.id;
    }),
    ["home", "accounts", "contacts", "opportunities", "dash", "activity", "today", "audit"]
  );
  assert.equal(CRM_NAV[5].path, "/crm/activity");
  assert.equal(CRM_NAV[6].path, "/crm/today");
  assert.equal(CRM_NAV[7].path, "/crm/audit");
  assert.equal(CRM_ACTIVITY_HREF, "/crm/activity");
  assert.equal(CRM_ACTIVITY_API, "/api/crm/activity");
  assert.equal(CRM_ACTIVITY_TABLE, "public.crm_activities");
});

test("activity helpers parse entity/note types and last-touch", function () {
  assert.equal(parseCrmActivityEntityType("Accounts"), "account");
  assert.equal(parseCrmActivityEntityType("customer"), "account");
  assert.equal(parseCrmActivityEntityType("contact"), "contact");
  assert.equal(parseCrmActivityEntityType("opportunity"), "opportunity");
  assert.equal(requireCrmActivityWriteEntityType("CONTACT"), "contact");
  assert.throws(function () {
    requireCrmActivityWriteEntityType("opportunity");
  }, /account or contact/);
  assert.equal(parseCrmActivityNoteType("call_log"), "call");
  assert.equal(parseCrmActivityNoteType("mail"), "email");
  assert.equal(parseCrmActivityNoteType(""), "note");
  assert.equal(crmActivityNoteTypeLabel("meeting"), "Meeting");
  assert.equal(crmActivitySubjectFromBody("Left a voicemail\nMore"), "Left a voicemail");
  assert.equal(requireCrmActivityBody("  hi  "), "hi");
  assert.throws(function () {
    requireCrmActivityBody("   ");
  }, /required/);
  assert.throws(function () {
    requireCrmActivityEntityId({ id: "1001" });
  }, /invalid/);
  assert.throws(function () {
    requireCrmActivityEntityId("undefined");
  }, /invalid/);
  assert.throws(function () {
    requireCrmActivityEntityId("null");
  }, /invalid/);
  assert.equal(requireCrmActivityEntityId("1001"), "1001");
  const notes = [
    note({ entityType: "account", entityId: "a1", entityName: "Acme", createdAt: "2026-09-01T10:00:00.000Z" }),
    note({
      entityType: "contact",
      entityId: "c1",
      entityName: "Pat",
      nteCustomerId: "a1",
      createdAt: "2026-09-16T12:00:00.000Z",
    }),
    note({ entityType: "account", entityId: "a1", createdAt: "2026-09-10T08:00:00.000Z" }),
  ];
  assert.equal(lastTouchFromNotes(notes), "2026-09-16T12:00:00.000Z");
  const touches = lastTouchesFromNotes(notes);
  assert.equal(touches[0].entityId, "c1");
  assert.equal(touches[0].lastTouchAt, "2026-09-16T12:00:00.000Z");
  assert.equal(touches[1].entityId, "a1");
  assert.equal(touches[1].lastTouchAt, "2026-09-10T08:00:00.000Z");
  const tie = "2026-09-16T12:00:00.000Z";
  assert.equal(compareCrmActivityNotes({ createdAt: tie, id: "a" }, { createdAt: tie, id: "b" }) > 0, true);
  assert.equal(compareCrmActivityNotes({ createdAt: tie, id: "b" }, { createdAt: tie, id: "a" }) < 0, true);
});

test("activity maps customer/contact/opportunity FKs from crm_activities", function () {
  assert.equal(crmActivityEntityHref("account", "a 1"), "/crm/accounts/a%201");
  assert.equal(crmActivityEntityHref("contact", "c1"), "/crm/contacts?id=c1");
  assert.equal(crmActivityHref({ entityType: "account", entityId: "a1" }), "/crm/activity?entityType=account&entityId=a1");
  const accountRow = mapCrmActivityRow({
    id: "n9",
    tenant_id: "yb",
    customer_id: "a1",
    contact_id: null,
    opportunity_id: null,
    type: "call",
    subject: "Voicemail",
    body: "Left voicemail",
    created_by: "mike",
    created_at: "2026-09-16T05:00:00.000Z",
    updated_at: "2026-09-16T05:00:00.000Z",
  });
  assert.equal(accountRow && accountRow.href, "/crm/accounts/a1");
  assert.equal(accountRow && accountRow.noteType, "call");
  assert.equal(accountRow && accountRow.subject, "Voicemail");
  assert.equal(accountRow && accountRow.entityType, "account");
  const junk = mapCrmActivityRow({
    id: "n10",
    customer_id: "a1",
    type: "note",
    subject: "null",
    body: "undefined",
    created_by: "N/A",
    created_at: "2026-09-16T05:00:00.000Z",
  });
  assert.equal(junk && junk.entityName, "a1");
  assert.equal(junk && junk.body, "");
  assert.equal(junk && junk.createdBy, "");
  const numbered = mapCrmActivityRow({
    id: "n11",
    tenant_id: "yb",
    account_cust_num: "1001",
    customer_id: "15f130a1-65a2-45c3-8368-7c6f2acca868",
    type: "note",
    body: "Saved",
    created_at: "2026-09-16T05:00:00.000Z",
  });
  assert.equal(numbered && numbered.entityType, "account");
  assert.equal(numbered && numbered.entityId, "15f130a1-65a2-45c3-8368-7c6f2acca868");
  assert.equal(numbered && numbered.nteCustomerId, "1001");
  assert.equal(numbered && numbered.href, "/crm/accounts/15f130a1-65a2-45c3-8368-7c6f2acca868");
  const contact = inferCrmActivityEntity({ contact_id: "c9", customer_id: "a1" });
  assert.deepEqual(contact, { entityType: "contact", entityId: "c9" });
  const opp = inferCrmActivityEntity({ opportunity_id: "o1" });
  assert.deepEqual(opp, { entityType: "opportunity", entityId: "o1" });
});

test("B5 does not CREATE crm_activities", function () {
  const sql = readFileSync(join(here, "activity.sql"), "utf8");
  assert.match(sql, /public\.crm_activities/);
  assert.doesNotMatch(sql, /CREATE TABLE/);
  assert.doesNotMatch(sql, /^GRANT /m);
  const src = readFileSync(join(here, "activity.ts"), "utf8");
  assert.doesNotMatch(src, /CREATE TABLE/);
  assert.match(src, /account_cust_num/);
  assert.match(src, /isCrmAccountLookupId/);
  assert.match(src, /getCrmAccountByIdOrCustNum/);
  assert.doesNotMatch(src, /::uuid/);
  assert.equal(CRM_ACTIVITY_TABLE, "public.crm_activities");
  const msg = crmActivitySetupError(new Error("permission denied for table"));
  assert.match(msg, /TODO\(backend\)/);
  assert.match(msg, /GRANT SELECT, INSERT, UPDATE ON public\.crm_activities/);
  assert.doesNotMatch(msg, /Hermes/i);
});

test("Activity page paints chrome first and loads crm_activities client-side", function () {
  const page = readFileSync(join(here, "../../crm/activity/page.tsx"), "utf8");
  assert.match(page, /CrmPageHeader/);
  assert.match(page, /CrmActivityClient/);
  assert.match(page, /public\.crm_activities/);
  assert.doesNotMatch(page, /listCrmActivity/);
  assert.doesNotMatch(page, /from "\.\.\/\.\.\/lib\/crm\/activity"/);
  const client = readFileSync(join(here, "../../crm/activity/CrmActivityClient.tsx"), "utf8");
  assert.match(client, /activityEmptyCopy/);
  assert.match(client, /fetchCrmActivity/);
  assert.match(client, /CRM_ACTIVITY_CACHE_KIND/);
  assert.match(client, /readListCache/);
});
