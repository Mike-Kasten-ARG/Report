/**
 * CRM audit writes for CREATE / Won / Lost (opportunity / quote / prospect).
 * Canonical insert lives in ./audit (column-probed, tenant_id uuid).
 * This file keeps the Coder 3 event-type aliases used by opportunities / quotes.
 * Do not build audit UI here.
 */

import { crmAuthenticatedActor } from "../auth/crmRoles";
import { writeCrmAuditEvent as writeSharedCrmAuditEvent } from "./audit";

export const CRM_AUDIT_EVENTS_TABLE = "public.crm_audit_events";

export const CRM_AUDIT_EVENT_TYPES = {
  opportunityCreated: "opportunity.created",
  quoteCreated: "quote.created",
  prospectCreated: "prospect.created",
  opportunityWon: "opportunity.won",
  opportunityLost: "opportunity.lost",
} as const;

export type CrmAuditEventType = (typeof CRM_AUDIT_EVENT_TYPES)[keyof typeof CRM_AUDIT_EVENT_TYPES];

export type WriteCrmAuditEventInput = {
  tenantId: string;
  actorId?: string | null;
  actorLabel?: string | null;
  eventType: CrmAuditEventType | string;
  entityType: string;
  entityId: string;
  entityHref?: string | null;
  summary: string;
  metadata?: unknown;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function isDottedCrmAuditEventType(eventType: string): boolean {
  return (
    eventType === CRM_AUDIT_EVENT_TYPES.opportunityCreated ||
    eventType === CRM_AUDIT_EVENT_TYPES.quoteCreated ||
    eventType === CRM_AUDIT_EVENT_TYPES.prospectCreated ||
    eventType === CRM_AUDIT_EVENT_TYPES.opportunityWon ||
    eventType === CRM_AUDIT_EVENT_TYPES.opportunityLost
  );
}

export function buildCrmAuditEventPayload(input: WriteCrmAuditEventInput): {
  tenantId: string;
  actorId: string;
  actorLabel: string;
  eventType: string;
  entityType: string;
  entityId: string;
  entityHref: string;
  summary: string;
  metadata: unknown;
} {
  const actor = crmAuthenticatedActor({ userId: input.actorId, username: input.actorLabel });
  return {
    tenantId: text(input.tenantId),
    actorId: actor.actorId,
    actorLabel: actor.actorLabel,
    eventType: text(input.eventType),
    entityType: text(input.entityType),
    entityId: text(input.entityId),
    entityHref: text(input.entityHref),
    summary: text(input.summary),
    metadata: input.metadata == null ? null : input.metadata,
  };
}

/**
 * Non-blocking INSERT into public.crm_audit_events via CRM_DATABASE_URL.
 * Swallows missing-table / permission errors so create APIs stay live.
 */
export async function writeCrmAuditEvent(input: WriteCrmAuditEventInput): Promise<void> {
  const row = buildCrmAuditEventPayload(input);
  if (!row.tenantId || !row.eventType || !row.entityType || !row.entityId) return;
  await writeSharedCrmAuditEvent({
    tenantId: row.tenantId,
    actorId: row.actorId,
    actorLabel: row.actorLabel,
    eventType: row.eventType,
    entityType: row.entityType,
    entityId: row.entityId,
    entityHref: row.entityHref,
    summary: row.summary,
    metadata: row.metadata,
  });
}
