import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CRM_AUDIT_EVENTS_TABLE,
  CRM_PROSPECT_AUDIT_ENTITY_TYPE,
  CRM_PROSPECT_CREATED_EVENT_TYPE,
  buildProspectCreatedAuditPayload,
  prospectCreatedSummary,
  writeProspectCreatedAuditEvent,
} from "./prospectAudit";

const here = dirname(fileURLToPath(import.meta.url));

test("Create Prospect audit event_type is dotted prospect.created on crm_audit_events", function () {
  assert.equal(CRM_AUDIT_EVENTS_TABLE, "public.crm_audit_events");
  assert.equal(CRM_PROSPECT_CREATED_EVENT_TYPE, "prospect.created");
  assert.equal(CRM_PROSPECT_AUDIT_ENTITY_TYPE, "prospect");
  assert.equal(prospectCreatedSummary("Acme Supply", "p-1"), "Created prospect Acme Supply");
});

test("prospect.created payload matches Coder 2 write contract", function () {
  const row = buildProspectCreatedAuditPayload({
    tenantId: " 57baba9b-11f3-4fb2-af43-a0354a48421b ",
    actorId: "user-1",
    actorLabel: "mike",
    entityId: "11111111-1111-4111-8111-111111111111",
    companyName: "Acme Supply",
    entityHref: "/crm/accounts?prospect=11111111-1111-4111-8111-111111111111",
    metadata: { companyName: "Acme Supply" },
  });
  assert.equal(row.tenantId, "57baba9b-11f3-4fb2-af43-a0354a48421b");
  assert.equal(row.actorId, "user-1");
  assert.equal(row.actorLabel, "mike");
  assert.equal(row.eventType, "prospect.created");
  assert.equal(row.entityType, "prospect");
  assert.equal(row.entityId, "11111111-1111-4111-8111-111111111111");
  assert.equal(row.entityHref, "/crm/accounts?prospect=11111111-1111-4111-8111-111111111111");
  assert.equal(row.summary, "Created prospect Acme Supply");
  assert.deepEqual(row.metadata, { companyName: "Acme Supply" });
  const named = buildProspectCreatedAuditPayload({
    tenantId: "t1",
    actorId: "u-pat",
    entityId: "p-2",
    companyName: "Beta",
  });
  assert.equal(named.actorId, "u-pat");
  assert.equal(named.actorLabel, "u-pat");
  assert.notEqual(named.actorLabel, "Unknown");
});

test("writeProspectCreatedAuditEvent is non-blocking when CRM_DATABASE_URL is missing", async function () {
  const previous = process.env.CRM_DATABASE_URL;
  const previousDb = process.env.DATABASE_URL;
  delete process.env.CRM_DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    await writeProspectCreatedAuditEvent({
      tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
      actorId: "u1",
      actorLabel: "mike",
      entityId: "p-1",
      companyName: "Acme",
    });
  } finally {
    if (previous != null) process.env.CRM_DATABASE_URL = previous;
    else delete process.env.CRM_DATABASE_URL;
    if (previousDb != null) process.env.DATABASE_URL = previousDb;
    else delete process.env.DATABASE_URL;
  }
});

test("Create Prospect INSERT reuses writeCrmAuditEvent; no DDL and no audit UI", function () {
  const persist = readFileSync(join(here, "prospects.ts"), "utf8");
  assert.match(persist, /writeProspectCreatedAuditEvent/);
  assert.match(persist, /CRM_PROSPECT_CREATED_EVENT_TYPE/);
  assert.doesNotMatch(persist, /CREATE TABLE/i);
  const audit = readFileSync(join(here, "prospectAudit.ts"), "utf8");
  assert.match(audit, /writeCrmAuditEvent/);
  assert.match(audit, /from "\.\/audit"/);
  assert.match(audit, /prospect\.created/);
  assert.doesNotMatch(audit, /CREATE TABLE/i);
  assert.doesNotMatch(audit, /app\/crm\/audit/);
  const helper = readFileSync(join(here, "audit.ts"), "utf8");
  assert.match(helper, /export async function writeCrmAuditEvent/);
  assert.match(helper, /crm_audit_events/);
  const route = readFileSync(join(here, "../../api/crm/prospects/route.ts"), "utf8");
  assert.match(route, /actorId: gated\.userId/);
  assert.match(route, /actorLabel: gated\.username/);
  const panel = readFileSync(join(here, "../../crm/accounts/AccountsProspectsPanel.tsx"), "utf8");
  assert.match(panel, /\+ Create/);
  assert.match(panel, /createCrmProspectRequest/);
  const contacts = readFileSync(join(here, "contacts.ts"), "utf8");
  assert.match(contacts, /CRM_CONTACT_CREATED_EVENT_TYPE/);
});
