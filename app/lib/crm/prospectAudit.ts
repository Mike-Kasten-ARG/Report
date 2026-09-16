/**
 * Prospect create → crm_audit_events.
 * Reuses shared writeCrmAuditEvent. Coder 2 owns /crm/audit UI.
 * Writes never block Create Prospect.
 */

import {
  CRM_AUDIT_EVENTS_TABLE,
  CRM_AUDIT_EVENT_TYPES,
  buildCrmAuditEventPayload,
  writeCrmAuditEvent,
  type WriteCrmAuditEventInput,
} from "./auditWrite";
import { crmProspectHref } from "./prospectRoutes";

export { CRM_AUDIT_EVENTS_TABLE, writeCrmAuditEvent };
export const CRM_PROSPECT_CREATED_EVENT_TYPE = CRM_AUDIT_EVENT_TYPES.prospectCreated;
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

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function prospectCreatedSummary(companyName?: string | null, entityId?: string | null): string {
  const company = text(companyName);
  if (company) return "Created prospect " + company;
  const id = text(entityId);
  return id ? "Created prospect " + id : "Created prospect";
}

export function buildProspectCreatedAuditPayload(input: WriteProspectCreatedAuditInput) {
  const entityId = text(input.entityId);
  const companyName = text(input.companyName);
  const write: WriteCrmAuditEventInput = {
    tenantId: text(input.tenantId),
    actorId: text(input.actorId) || null,
    actorLabel: text(input.actorLabel) || null,
    eventType: CRM_PROSPECT_CREATED_EVENT_TYPE,
    entityType: CRM_PROSPECT_AUDIT_ENTITY_TYPE,
    entityId: entityId,
    entityHref: text(input.entityHref) || crmProspectHref(entityId),
    summary: text(input.summary) || prospectCreatedSummary(companyName, entityId),
    metadata: input.metadata == null ? null : input.metadata,
  };
  return buildCrmAuditEventPayload(write);
}

/**
 * Non-blocking INSERT into existing public.crm_audit_events.
 * Shared writeCrmAuditEvent swallows missing-table / permission errors.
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
