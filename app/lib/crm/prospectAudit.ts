/**
 * Prospect create → crm_audit_events.
 * Prefers Coder 2's shared writeCrmAuditEvent from ./audit.
 * Writes never block Create Prospect. Do not edit Contact create.
 */

import { crmAuthenticatedActor } from "../auth/crmRoles";
import { CRM_AUDIT_TABLE, writeCrmAuditEvent } from "./audit";
import { crmProspectHref } from "./prospectRoutes";

export const CRM_AUDIT_EVENTS_TABLE = CRM_AUDIT_TABLE;
/** Coder 2 dotted create event (not prospect_created / prospect.create). */
export const CRM_PROSPECT_CREATED_EVENT_TYPE = "prospect.created";
export const CRM_PROSPECT_AUDIT_ENTITY_TYPE = "prospect";

export type WriteProspectCreatedAuditInput = {
  tenantId: string;
  actorId?: string | null;
  actorLabel?: string | null;
  entityId: string;
  companyName?: string | null;
  entityHref?: string | null;
  summary?: string | null;
  metadata?: unknown;
};

export type ProspectCreatedAuditPayload = {
  tenantId: string;
  actorId: string;
  actorLabel: string;
  eventType: typeof CRM_PROSPECT_CREATED_EVENT_TYPE;
  entityType: typeof CRM_PROSPECT_AUDIT_ENTITY_TYPE;
  entityId: string;
  entityHref: string;
  summary: string;
  metadata: unknown;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function prospectCreatedSummary(companyName?: string | null, entityId?: string | null): string {
  const company = text(companyName);
  if (company) return "Created prospect " + company;
  const id = text(entityId);
  return id ? "Created prospect " + id : "Created prospect";
}

export function buildProspectCreatedAuditPayload(input: WriteProspectCreatedAuditInput): ProspectCreatedAuditPayload {
  const entityId = text(input.entityId);
  const companyName = text(input.companyName);
  const actor = crmAuthenticatedActor({ userId: input.actorId, username: input.actorLabel });
  const actorId = actor.actorId;
  const actorLabel = actor.actorLabel;
  return {
    tenantId: text(input.tenantId),
    actorId: actorId,
    actorLabel: actorLabel,
    eventType: CRM_PROSPECT_CREATED_EVENT_TYPE,
    entityType: CRM_PROSPECT_AUDIT_ENTITY_TYPE,
    entityId: entityId,
    entityHref: text(input.entityHref) || crmProspectHref(entityId),
    summary: text(input.summary) || prospectCreatedSummary(companyName, entityId),
    metadata: input.metadata == null ? null : input.metadata,
  };
}

/**
 * Non-blocking INSERT into existing public.crm_audit_events.
 * writeCrmAuditEvent swallows missing-table / permission errors.
 */
export async function writeProspectCreatedAuditEvent(input: WriteProspectCreatedAuditInput): Promise<void> {
  const row = buildProspectCreatedAuditPayload(input);
  if (!row.tenantId || !row.entityId) return;
  await writeCrmAuditEvent({
    tenantId: row.tenantId,
    actorId: row.actorId,
    actorLabel: row.actorLabel,
    eventType: CRM_PROSPECT_CREATED_EVENT_TYPE,
    entityType: CRM_PROSPECT_AUDIT_ENTITY_TYPE,
    entityId: row.entityId,
    entityHref: row.entityHref,
    summary: row.summary,
    metadata: row.metadata,
  });
}
