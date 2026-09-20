import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_AUDIT_EVENT_TYPES,
  CRM_AUDIT_EVENTS_TABLE,
  buildCrmAuditEventPayload,
  isDottedCrmAuditEventType,
  writeCrmAuditEvent,
} from "./auditWrite";

test("CRM audit event types are dotted, not snake_case", function () {
  assert.equal(CRM_AUDIT_EVENTS_TABLE, "public.crm_audit_events");
  assert.equal(CRM_AUDIT_EVENT_TYPES.opportunityCreated, "opportunity.created");
  assert.equal(CRM_AUDIT_EVENT_TYPES.quoteCreated, "quote.created");
  assert.equal(CRM_AUDIT_EVENT_TYPES.prospectCreated, "prospect.created");
  assert.equal(CRM_AUDIT_EVENT_TYPES.opportunityWon, "opportunity.won");
  assert.equal(CRM_AUDIT_EVENT_TYPES.opportunityLost, "opportunity.lost");
  assert.equal(isDottedCrmAuditEventType("opportunity.created"), true);
  assert.equal(isDottedCrmAuditEventType("quote.created"), true);
  assert.equal(isDottedCrmAuditEventType("prospect.created"), true);
  assert.equal(isDottedCrmAuditEventType("opportunity.won"), true);
  assert.equal(isDottedCrmAuditEventType("opportunity.lost"), true);
  assert.equal(isDottedCrmAuditEventType("opportunity_created"), false);
  assert.equal(isDottedCrmAuditEventType("quote_created"), false);
  assert.equal(isDottedCrmAuditEventType("prospect_created"), false);
});

test("audit payload matches Coder 2 contract columns", function () {
  const row = buildCrmAuditEventPayload({
    tenantId: " tenant-1 ",
    actorId: "user-1",
    actorLabel: "mike",
    eventType: "opportunity.created",
    entityType: "opportunity",
    entityId: "opp-9",
    entityHref: "/crm/opportunities/opp-9",
    summary: "Created opportunity Forklift",
    metadata: { stage: "Lead" },
  });
  assert.equal(row.tenantId, "tenant-1");
  assert.equal(row.actorId, "user-1");
  assert.equal(row.actorLabel, "mike");
  assert.equal(row.eventType, "opportunity.created");
  assert.equal(row.entityType, "opportunity");
  assert.equal(row.entityId, "opp-9");
  assert.equal(row.entityHref, "/crm/opportunities/opp-9");
  assert.equal(row.summary, "Created opportunity Forklift");
  assert.deepEqual(row.metadata, { stage: "Lead" });
  const named = buildCrmAuditEventPayload({
    tenantId: "t1",
    actorId: "u-pat",
    eventType: "opportunity.created",
    entityType: "opportunity",
    entityId: "opp-1",
    summary: "Created opportunity Acme",
  });
  assert.equal(named.actorId, "u-pat");
  assert.equal(named.actorLabel, "u-pat");
  assert.notEqual(named.actorLabel, "master");
  assert.notEqual(named.actorLabel, "Unknown");
  const blankLabel = buildCrmAuditEventPayload({
    tenantId: "t1",
    actorId: "u-pat",
    actorLabel: "   ",
    eventType: "opportunity.created",
    entityType: "opportunity",
    entityId: "opp-1",
    summary: "Created opportunity Acme",
  });
  assert.equal(blankLabel.actorLabel, "u-pat");
  assert.notEqual(blankLabel.actorLabel, "Unknown");
});

test("writeCrmAuditEvent is non-blocking when CRM_DATABASE_URL is missing", async function () {
  const previous = process.env.CRM_DATABASE_URL;
  const previousDb = process.env.DATABASE_URL;
  delete process.env.CRM_DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    await writeCrmAuditEvent({
      tenantId: "t1",
      actorId: "u1",
      actorLabel: "mike",
      eventType: "quote.created",
      entityType: "quote",
      entityId: "q1",
      entityHref: "/crm/quotes",
      summary: "Created quote Q-1",
    });
  } finally {
    if (previous != null) process.env.CRM_DATABASE_URL = previous;
    else delete process.env.CRM_DATABASE_URL;
    if (previousDb != null) process.env.DATABASE_URL = previousDb;
    else delete process.env.DATABASE_URL;
  }
});
