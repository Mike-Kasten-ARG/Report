import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CRM_NAV } from "./nav";
import {
  CRM_AUDIT_API,
  CRM_AUDIT_EVENT_TYPES,
  CRM_AUDIT_HREF_PATH,
  CRM_AUDIT_TABLE,
  clampCrmAuditLimit,
  clampCrmAuditOffset,
  crmAuditActorDisplay,
  crmAuditClosedStageEvent,
  crmAuditEmptyCopy,
  crmAuditEntityCta,
  crmAuditEntityHref,
  crmAuditEventLabel,
  crmAuditEventTypeAliases,
  derivedCrmAuditEvent,
  filterCrmAuditEvents,
  isCrmAuditTenantUuid,
  mapCrmAuditEventRow,
  paginateCrmAuditEvents,
  parseCrmAuditEventType,
  resolveCrmAuditFeed,
  sortCrmAuditEvents,
  toCrmAuditApiEvent,
  type CrmAuditEvent,
} from "./auditModel";
import { resolveCrmTenantId } from "./accountsModel";
import { CRM_YB_TENANT_ID } from "./accountsRoutes";

const here = dirname(fileURLToPath(import.meta.url));

function stored(partial: Partial<CrmAuditEvent> & Pick<CrmAuditEvent, "id" | "createdAt">): CrmAuditEvent {
  return {
    id: partial.id,
    tenantId: partial.tenantId || "t1",
    createdAt: partial.createdAt,
    actorId: partial.actorId || "u1",
    actorLabel: partial.actorLabel || "mike",
    eventType: partial.eventType || CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE,
    entityType: partial.entityType || "opportunity",
    entityId: partial.entityId || "opp-1",
    entityHref: partial.entityHref || "/crm/opportunities/opp-1",
    summary: partial.summary || "Opportunity added: Acme",
    metadata: partial.metadata === undefined ? null : partial.metadata,
    derived: partial.derived === true,
  };
}

test("CRM Audit nav is last and does not replace Activity notes", function () {
  assert.equal(CRM_NAV[5].id, "activity");
  assert.equal(CRM_NAV[5].path, "/crm/activity");
  assert.equal(CRM_NAV[6].id, "today");
  assert.equal(CRM_NAV[6].path, "/crm/today");
  assert.equal(CRM_NAV[7].id, "audit");
  assert.equal(CRM_NAV[7].path, "/crm/audit");
  assert.equal(CRM_AUDIT_HREF_PATH, "/crm/audit");
  assert.equal(CRM_AUDIT_API, "/api/crm/audit");
  assert.equal(CRM_AUDIT_TABLE, "public.crm_audit_events");
});

test("audit event types parse aliases and labels", function () {
  assert.equal(CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE, "opportunity.created");
  assert.equal(CRM_AUDIT_EVENT_TYPES.CONTACT_CREATE, "contact.created");
  assert.equal(CRM_AUDIT_EVENT_TYPES.PROSPECT_CREATE, "prospect.created");
  assert.equal(CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON, "opportunity.won");
  assert.equal(CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST, "opportunity.lost");
  assert.equal(parseCrmAuditEventType("opportunity"), CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE);
  assert.equal(parseCrmAuditEventType("opportunity.created"), CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE);
  assert.equal(parseCrmAuditEventType("opportunity.create"), CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE);
  assert.equal(parseCrmAuditEventType("Quote added"), null);
  assert.equal(parseCrmAuditEventType("quotes"), CRM_AUDIT_EVENT_TYPES.QUOTE_CREATE);
  assert.equal(parseCrmAuditEventType("contact.create"), CRM_AUDIT_EVENT_TYPES.CONTACT_CREATE);
  assert.equal(parseCrmAuditEventType("contact.created"), CRM_AUDIT_EVENT_TYPES.CONTACT_CREATE);
  assert.equal(parseCrmAuditEventType("prospects"), CRM_AUDIT_EVENT_TYPES.PROSPECT_CREATE);
  assert.equal(parseCrmAuditEventType("won"), CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON);
  assert.equal(parseCrmAuditEventType("closed won"), CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON);
  assert.equal(parseCrmAuditEventType("opportunity.lost"), CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST);
  assert.equal(parseCrmAuditEventType("activity.note"), CRM_AUDIT_EVENT_TYPES.ACTIVITY_NOTE_CREATE);
  assert.equal(parseCrmAuditEventType("followup.completed"), CRM_AUDIT_EVENT_TYPES.FOLLOWUP_COMPLETED);
  assert.equal(crmAuditEventLabel("followup.completed"), "Follow-up completed");
  assert.equal(parseCrmAuditEventType("followup.rescheduled"), CRM_AUDIT_EVENT_TYPES.FOLLOWUP_RESCHEDULED);
  assert.equal(parseCrmAuditEventType("followup.reschedule"), CRM_AUDIT_EVENT_TYPES.FOLLOWUP_RESCHEDULED);
  assert.equal(crmAuditEventLabel("followup.rescheduled"), "Follow-up rescheduled");
  assert.equal(crmAuditEventLabel("opportunity.create"), "Opportunity added");
  assert.equal(crmAuditEventLabel("opportunity.created"), "Opportunity added");
  assert.equal(crmAuditEventLabel("quote.create"), "Quote added");
  assert.equal(crmAuditEventLabel("opportunity.won"), "Opportunity won");
  assert.equal(crmAuditEventLabel("opportunity.lost"), "Opportunity lost");
  assert.equal(crmAuditEventLabel("mystery"), "mystery");
  assert.deepEqual(crmAuditEventTypeAliases("contact.created"), ["contact.created", "contact.create"]);
  assert.deepEqual(crmAuditEventTypeAliases("opportunity.won"), ["opportunity.won"]);
  assert.equal(crmAuditClosedStageEvent("Quote", "Won")?.eventType, CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON);
  assert.equal(crmAuditClosedStageEvent("Lead", "Lost")?.summaryPrefix, "Opportunity lost: ");
  assert.equal(crmAuditClosedStageEvent("Won", "Won"), null);
  assert.equal(crmAuditClosedStageEvent("Quote", "Lead"), null);
  assert.equal(crmAuditActorDisplay({ actorLabel: "mike", actorId: "u1" }), "mike");
  assert.equal(crmAuditActorDisplay({ actorLabel: "", actorId: "u1" }), "u1");
  assert.equal(crmAuditActorDisplay({ actorLabel: "", actorId: "" }), "Unknown");
  assert.equal(
    crmAuditActorDisplay({ actorLabel: "", actorId: "", metadata: { actorLabel: "Pat Sales" } }),
    "Pat Sales"
  );
  assert.equal(crmAuditEntityCta("prospect"), "Open prospect");
  assert.match(crmAuditEmptyCopy().body, /won or lost/);
});

test("audit entity hrefs land on CRM pages", function () {
  assert.equal(crmAuditEntityHref({ entityType: "opportunity", entityId: "opp 1" }), "/crm/opportunities/opp%201");
  assert.equal(
    crmAuditEntityHref({ entityType: "quote", entityId: "q1", opportunityId: "opp-1" }),
    "/crm/opportunities/opp-1"
  );
  assert.equal(crmAuditEntityHref({ entityType: "quote", entityId: "Q-9" }), "/crm/quotes/Q-9");
  assert.equal(crmAuditEntityHref({ entityType: "contact", entityId: "c1" }), "/crm/contacts?id=c1");
  assert.equal(crmAuditEntityHref({ entityType: "prospect", entityId: "p1" }), "/crm/accounts?prospect=p1");
  assert.equal(crmAuditEntityHref({ entityType: "account", entityId: "a1" }), "/crm/accounts/a1");
});

test("map and derived rows keep timestamp, actor, event, entity, summary", function () {
  const mapped = mapCrmAuditEventRow({
    id: "e1",
    tenant_id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    created_at: "2026-09-16T12:00:00.000Z",
    actor_label: "mike",
    event_type: "opportunity.created",
    entity_type: "opportunity",
    entity_id: "opp-1",
    summary: "Opportunity added: Acme",
    metadata: { source: "test" },
  });
  assert.equal(mapped && mapped.actorLabel, "mike");
  assert.equal(mapped && mapped.eventType, "opportunity.created");
  assert.equal(mapped && mapped.entityHref, "/crm/opportunities/opp-1");
  assert.equal(mapped && mapped.derived, false);
  assert.deepEqual(mapped && mapped.metadata, { source: "test" });
  const api = mapped && toCrmAuditApiEvent(mapped);
  assert.equal(api && api.actorId, "");
  assert.equal(api && api.actorLabel, "mike");
  assert.equal(api && api.eventType, "opportunity.created");
  assert.equal(api && api.entityType, "opportunity");
  assert.equal(api && api.entityId, "opp-1");
  assert.equal(api && api.entityHref, "/crm/opportunities/opp-1");
  assert.equal(api && api.summary, "Opportunity added: Acme");
  assert.deepEqual(api && api.metadata, { source: "test" });

  const legacy = mapCrmAuditEventRow({
    id: "e2",
    tenant_id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    created_at: "2026-09-16T12:01:00.000Z",
    actor_user_id: "u-legacy",
    actor_text: "hermes",
    event_type: "quote.create",
    entity_type: "quote",
    entity_id: "q1",
    summary: "Quote added: Q-1",
  });
  assert.equal(legacy && legacy.actorId, "u-legacy");
  assert.equal(legacy && legacy.actorLabel, "hermes");

  const fromMeta = mapCrmAuditEventRow({
    id: "e3",
    tenant_id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    created_at: "2026-09-16T12:02:00.000Z",
    event_type: "opportunity.created",
    entity_type: "opportunity",
    entity_id: "opp-2",
    summary: "Opportunity added: Beta",
    metadata: { actorId: "u-pat", actorLabel: "Pat Sales" },
  });
  assert.equal(fromMeta && fromMeta.actorId, "u-pat");
  assert.equal(fromMeta && fromMeta.actorLabel, "Pat Sales");
  assert.equal(fromMeta && crmAuditActorDisplay(fromMeta), "Pat Sales");

  const derived = derivedCrmAuditEvent({
    eventType: "contact.created",
    entityType: "contact",
    entityId: "c9",
    summary: "Contact added: Pat",
    createdAt: "2026-09-16T11:00:00.000Z",
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
  });
  assert.equal(derived.derived, true);
  assert.equal(derived.id, "derived:contact:c9");
  assert.equal(derived.entityHref, "/crm/contacts?id=c9");
  assert.equal(derived.actorLabel, "");
  const derivedActor = derivedCrmAuditEvent({
    eventType: "opportunity.created",
    entityType: "opportunity",
    entityId: "opp-9",
    summary: "Opportunity added: Acme",
    createdAt: "2026-09-16T11:00:00.000Z",
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    actorId: "u-pat",
    actorLabel: "pat",
  });
  assert.equal(derivedActor.actorId, "u-pat");
  assert.equal(derivedActor.actorLabel, "pat");
  assert.equal(crmAuditActorDisplay(derivedActor), "pat");
});

test("empty stored audit feed falls back to derived creates, then prefers stored", function () {
  const older = stored({ id: "s1", createdAt: "2026-09-01T00:00:00.000Z", summary: "stored" });
  const derived = derivedCrmAuditEvent({
    eventType: "opportunity.created",
    entityType: "opportunity",
    entityId: "opp-2",
    summary: "Opportunity added: Beta",
    createdAt: "2026-09-16T00:00:00.000Z",
    tenantId: "t1",
  });
  const empty = resolveCrmAuditFeed([], [derived]);
  assert.equal(empty.derived, true);
  assert.equal(empty.events[0].id, derived.id);

  const filled = resolveCrmAuditFeed([older], [derived]);
  assert.equal(filled.derived, false);
  assert.equal(filled.events[0].id, "s1");

  const sorted = sortCrmAuditEvents([older, derived]);
  assert.equal(sorted[0].id, derived.id);

  const filtered = filterCrmAuditEvents([older, derived], "quote");
  assert.equal(filtered.length, 0);
  assert.equal(filterCrmAuditEvents([older], "opportunity").length, 1);
  assert.equal(filterCrmAuditEvents([stored({ id: "legacy", createdAt: "2026-09-01T00:00:00.000Z", eventType: "opportunity.create" })], "opportunity.created").length, 1);

  const page = paginateCrmAuditEvents([older, derived, stored({ id: "s2", createdAt: "2026-08-01T00:00:00.000Z" })], 2, 2);
  assert.equal(page.events.length, 1);
  assert.equal(page.total, 3);
  assert.equal(page.limit, 2);
  assert.equal(clampCrmAuditLimit("20"), 20);
  assert.equal(clampCrmAuditLimit("999"), 200);
  assert.equal(clampCrmAuditOffset("-3"), 0);
});

test("audit SQL is schema-locked: existing Hermes table, tenant_id uuid, no CREATE", function () {
  const sql = readFileSync(join(here, "audit.sql"), "utf8");
  assert.match(sql, /Do not CREATE/);
  assert.match(sql, /tenant_id uuid NOT NULL/);
  assert.doesNotMatch(sql, /CREATE TABLE/);
  const src = readFileSync(join(here, "audit.ts"), "utf8");
  assert.doesNotMatch(src, /CREATE TABLE/);
  assert.doesNotMatch(src, /ensureCrmAuditSchema/);
  assert.match(src, /\$1::uuid/);
  assert.match(src, /actor_id/);
  assert.match(src, /actor_label/);
  assert.match(src, /actor_user_id/);
  assert.match(src, /actor_text/);
  assert.match(src, /created_by/);
  assert.match(src, /crmAuthenticatedActor/);
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /ALTER TABLE public\.crm_opportunities ADD COLUMN IF NOT EXISTS created_by/);
  assert.match(schemaSql, /ALTER TABLE public\.crm_quotes ADD COLUMN IF NOT EXISTS created_by/);
  assert.doesNotMatch(schemaSql, /ALTER TABLE public\.nte_/i);
  assert.match(src, /resolveCrmTenantId/);
  assert.equal(isCrmAuditTenantUuid(CRM_YB_TENANT_ID), true);
  assert.equal(isCrmAuditTenantUuid("yb"), false);
  assert.equal(resolveCrmTenantId({ tenantCompanyTag: "YB" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "", tenantCompanyTag: "yb" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "yb" }), CRM_YB_TENANT_ID);
  const route = readFileSync(join(here, "../../api/crm/audit/route.ts"), "utf8");
  assert.match(route, /listCrmAuditEvents/);
  assert.match(route, /requireCrmActivityApi/);
  assert.match(route, /toCrmAuditApiEvent/);
  const page = readFileSync(join(here, "../../crm/audit/page.tsx"), "utf8");
  assert.doesNotMatch(page, /from "\.\.\/\.\.\/lib\/crm\/audit"/);
  assert.match(page, /Who added what, and when/);
  assert.doesNotMatch(page, /crm_audit_events/);
  assert.doesNotMatch(page, /CRM_DATABASE_URL/);
  assert.doesNotMatch(page, /Hermes/i);
  const client = readFileSync(join(here, "../../crm/audit/CrmAuditClient.tsx"), "utf8");
  assert.match(client, /crmAuditActorDisplay/);
  assert.match(client, /crmAuditEmptyCopy/);
  assert.doesNotMatch(client, /entityId \? " · " /);
  assert.match(src, /export async function writeCrmAuditEvent/);
  assert.match(src, /information_schema.columns/);
  const activity = readFileSync(join(here, "../../api/crm/activity/route.ts"), "utf8");
  assert.doesNotMatch(activity, /writeCrmAuditEvent/);
  const patch = readFileSync(join(here, "../../api/crm/opportunities/[id]/route.ts"), "utf8");
  assert.match(patch, /crmAuditClosedStageEvent/);
  assert.match(patch, /writeCrmAuditEvent/);
  assert.match(src, /OPPORTUNITY_WON/);
  assert.match(src, /company_name/);
  assert.match(src, /crmProspectHref/);
});
