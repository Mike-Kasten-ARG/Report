/**
 * Tenant-facing CRM audit log (creates). Not BI audit_events.
 * Activity (/crm/activity) stays notes/last-touch on crm_activities.
 */

import { CRM_QUOTES_HREF, crmOpportunityHref, crmQuoteHref } from "./opportunityRoutes";
import { crmProspectHref } from "./prospectRoutes";
import { crmContactDetailHref } from "./routes";
import { CRM_ACCOUNTS_HREF, CRM_AUDIT_HREF } from "./nav";
import { crmActivityHref } from "./activityModel";
import { crmTableSetupError } from "./schemaErrors";

export const CRM_AUDIT_TABLE = "public.crm_audit_events";
export const CRM_AUDIT_HREF_PATH = CRM_AUDIT_HREF;
export const CRM_AUDIT_API = "/api/crm/audit";

export const CRM_AUDIT_EVENT_TYPES = {
  OPPORTUNITY_CREATE: "opportunity.created",
  QUOTE_CREATE: "quote.created",
  CONTACT_CREATE: "contact.created",
  PROSPECT_CREATE: "prospect.created",
  OPPORTUNITY_WON: "opportunity.won",
  OPPORTUNITY_LOST: "opportunity.lost",
  ACTIVITY_NOTE_CREATE: "activity.note.created",
  FOLLOWUP_COMPLETED: "followup.completed",
  FOLLOWUP_RESCHEDULED: "followup.rescheduled",
} as const;

export type CrmAuditEventType = (typeof CRM_AUDIT_EVENT_TYPES)[keyof typeof CRM_AUDIT_EVENT_TYPES];

export const CRM_AUDIT_EVENT_LABELS: Record<string, string> = {
  "opportunity.created": "Opportunity added",
  "quote.created": "Quote added",
  "contact.created": "Contact added",
  "prospect.created": "Prospect added",
  "opportunity.won": "Opportunity won",
  "opportunity.lost": "Opportunity lost",
  "activity.note.created": "Activity note added",
  "followup.completed": "Follow-up completed",
  "followup.rescheduled": "Follow-up rescheduled",
};

export const CRM_AUDIT_EVENT_OPTIONS: { value: CrmAuditEventType; label: string }[] = [
  { value: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE] },
  { value: CRM_AUDIT_EVENT_TYPES.QUOTE_CREATE, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.QUOTE_CREATE] },
  { value: CRM_AUDIT_EVENT_TYPES.CONTACT_CREATE, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.CONTACT_CREATE] },
  { value: CRM_AUDIT_EVENT_TYPES.PROSPECT_CREATE, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.PROSPECT_CREATE] },
  { value: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON] },
  { value: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST] },
  { value: CRM_AUDIT_EVENT_TYPES.ACTIVITY_NOTE_CREATE, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.ACTIVITY_NOTE_CREATE] },
  { value: CRM_AUDIT_EVENT_TYPES.FOLLOWUP_COMPLETED, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.FOLLOWUP_COMPLETED] },
  { value: CRM_AUDIT_EVENT_TYPES.FOLLOWUP_RESCHEDULED, label: CRM_AUDIT_EVENT_LABELS[CRM_AUDIT_EVENT_TYPES.FOLLOWUP_RESCHEDULED] },
];

export type CrmAuditEntityType = "opportunity" | "quote" | "contact" | "prospect" | "account" | "activity";

export type CrmAuditEvent = {
  id: string;
  tenantId: string;
  createdAt: string;
  actorId: string;
  actorLabel: string;
  eventType: string;
  entityType: string;
  entityId: string;
  entityHref: string;
  summary: string;
  metadata: Record<string, unknown> | null;
  derived: boolean;
};

export type WriteCrmAuditEventInput = {
  tenantId: string;
  actorId?: string | null;
  actorLabel?: string | null;
  eventType: string;
  entityType?: string | null;
  entityId?: string | null;
  entityHref?: string | null;
  summary?: string | null;
  metadata?: unknown;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCrmAuditTenantUuid(value: unknown): boolean {
  return UUID_RE.test(text(value));
}

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function asMetadata(value: unknown): Record<string, unknown> | null {
  let parsed: unknown = value;
  if (parsed == null || parsed === "") return null;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
}

export function crmAuditEventLabel(eventType: unknown): string {
  const raw = text(eventType);
  const parsed = parseCrmAuditEventType(raw);
  if (parsed && CRM_AUDIT_EVENT_LABELS[parsed]) return CRM_AUDIT_EVENT_LABELS[parsed];
  return CRM_AUDIT_EVENT_LABELS[raw] || raw || "Event";
}

export function parseCrmAuditEventType(value: unknown): CrmAuditEventType | null {
  const raw = text(value).toLowerCase().replace(/[\s-]+/g, ".");
  if (
    raw === "opportunity.created" ||
    raw === "opportunity.create" ||
    raw === "opportunity" ||
    raw === "opportunities"
  ) {
    return CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_CREATE;
  }
  if (raw === "quote.created" || raw === "quote.create" || raw === "quote" || raw === "quotes") {
    return CRM_AUDIT_EVENT_TYPES.QUOTE_CREATE;
  }
  if (
    raw === "contact.created" ||
    raw === "contact.create" ||
    raw === "contact" ||
    raw === "contacts"
  ) {
    return CRM_AUDIT_EVENT_TYPES.CONTACT_CREATE;
  }
  if (
    raw === "prospect.created" ||
    raw === "prospect.create" ||
    raw === "prospect" ||
    raw === "prospects"
  ) {
    return CRM_AUDIT_EVENT_TYPES.PROSPECT_CREATE;
  }
  if (
    raw === "opportunity.won" ||
    raw === "won" ||
    raw === "closed.won" ||
    raw === "closed_won" ||
    raw === "closedwon"
  ) {
    return CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON;
  }
  if (
    raw === "opportunity.lost" ||
    raw === "lost" ||
    raw === "closed.lost" ||
    raw === "closed_lost" ||
    raw === "closedlost"
  ) {
    return CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST;
  }
  if (
    raw === "activity.note.created" ||
    raw === "activity.note.create" ||
    raw === "activity" ||
    raw === "activity.note" ||
    raw === "note"
  ) {
    return CRM_AUDIT_EVENT_TYPES.ACTIVITY_NOTE_CREATE;
  }
  if (
    raw === "followup.completed" ||
    raw === "follow-up.completed" ||
    raw === "follow_up.completed" ||
    raw === "followup.complete"
  ) {
    return CRM_AUDIT_EVENT_TYPES.FOLLOWUP_COMPLETED;
  }
  if (
    raw === "followup.rescheduled" ||
    raw === "follow-up.rescheduled" ||
    raw === "follow_up.rescheduled" ||
    raw === "followup.reschedule"
  ) {
    return CRM_AUDIT_EVENT_TYPES.FOLLOWUP_RESCHEDULED;
  }
  return null;
}

/** Emit opportunity.won / opportunity.lost only when the stage actually changes. */
export function crmAuditClosedStageEvent(
  previousStage: unknown,
  nextStage: unknown
): { eventType: CrmAuditEventType; summaryPrefix: string } | null {
  const next = text(nextStage);
  if (next !== "Won" && next !== "Lost") return null;
  if (text(previousStage) === next) return null;
  if (next === "Won") {
    return { eventType: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_WON, summaryPrefix: "Opportunity won: " };
  }
  return { eventType: CRM_AUDIT_EVENT_TYPES.OPPORTUNITY_LOST, summaryPrefix: "Opportunity lost: " };
}

export function crmAuditActorDisplay(
  event: Pick<CrmAuditEvent, "actorLabel" | "actorId"> & { metadata?: Record<string, unknown> | null }
): string {
  const meta = event.metadata;
  const fromMeta = meta
    ? text(meta.actorLabel != null ? meta.actorLabel : meta.actor_label) ||
      text(meta.actor) ||
      text(meta.owner)
    : "";
  return text(event.actorLabel) || text(event.actorId) || fromMeta || "Unknown";
}

export function crmAuditEntityCta(entityType: unknown): string {
  const parsed = parseCrmAuditEntityType(entityType);
  if (parsed === "opportunity") return "Open opportunity";
  if (parsed === "quote") return "Open quote";
  if (parsed === "contact") return "Open contact";
  if (parsed === "prospect") return "Open prospect";
  if (parsed === "account") return "Open account";
  if (parsed === "activity") return "Open activity";
  return "Open";
}

export function crmAuditEmptyCopy(): { title: string; body: string } {
  return {
    title: "No CRM activity yet",
    body: "Prospects, contacts, opportunities, and quotes show up here when they are added. Closing an opportunity as won or lost is recorded too.",
  };
}

/** Canonical dotted type plus legacy `.create` so filters match both stored spellings. */
export function crmAuditEventTypeAliases(eventType: unknown): string[] {
  const parsed = parseCrmAuditEventType(eventType);
  if (!parsed) return [];
  if (parsed.endsWith(".created")) return [parsed, parsed.slice(0, -1)];
  return [parsed];
}

export function parseCrmAuditEntityType(value: unknown): CrmAuditEntityType | null {
  const raw = text(value).toLowerCase();
  if (raw === "opportunity" || raw === "opportunities" || raw === "opp") return "opportunity";
  if (raw === "quote" || raw === "quotes") return "quote";
  if (raw === "contact" || raw === "contacts") return "contact";
  if (raw === "prospect" || raw === "prospects") return "prospect";
  if (raw === "account" || raw === "accounts" || raw === "customer") return "account";
  if (raw === "activity" || raw === "note" || raw === "activity_note") return "activity";
  return null;
}

export function isoAuditStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return "";
}

export function crmAuditEntityHref(opts: {
  entityType?: unknown;
  entityId?: unknown;
  opportunityId?: unknown;
  nteCustomerId?: unknown;
}): string {
  const entityType = parseCrmAuditEntityType(opts.entityType);
  const entityId = text(opts.entityId);
  const opportunityId = text(opts.opportunityId);
  const nteCustomerId = text(opts.nteCustomerId);
  if (entityType === "opportunity") return crmOpportunityHref(entityId);
  if (entityType === "quote") {
    if (opportunityId) return crmOpportunityHref(opportunityId);
    if (entityId) return crmQuoteHref(entityId);
    return CRM_QUOTES_HREF;
  }
  if (entityType === "contact") return crmContactDetailHref(entityId);
  if (entityType === "prospect") return crmProspectHref(entityId);
  if (entityType === "account") {
    if (!entityId && !nteCustomerId) return CRM_ACCOUNTS_HREF;
    return CRM_ACCOUNTS_HREF + "/" + encodeURIComponent(entityId || nteCustomerId);
  }
  if (entityType === "activity") {
    return crmActivityHref({
      entityType: nteCustomerId && !entityId ? "account" : undefined,
      entityId: entityId,
      nteCustomerId: nteCustomerId,
    });
  }
  return "";
}

export function crmAuditSetupError(e: unknown): string {
  return crmTableSetupError({
    table: CRM_AUDIT_TABLE,
    privileges: "SELECT, INSERT",
    error: e,
  });
}

export function mapCrmAuditEventRow(row: Record<string, unknown> | null | undefined): CrmAuditEvent | null {
  if (!row) return null;
  const entityType = text(row.entity_type != null ? row.entity_type : row.entityType);
  const entityId = text(row.entity_id != null ? row.entity_id : row.entityId);
  if (!entityType && !entityId && !text(row.summary) && !text(row.event_type != null ? row.event_type : row.eventType)) {
    return null;
  }
  const href = text(row.entity_href != null ? row.entity_href : row.entityHref);
  const eventType = text(row.event_type != null ? row.event_type : row.eventType);
  const derived =
    row.derived === true ||
    text(row.derived).toLowerCase() === "true" ||
    text(row.id).indexOf("derived:") === 0;
  const metadata = asMetadata(row.metadata);
  const actorId =
    text(row.actor_id != null ? row.actor_id : row.actorId) ||
    text(row.actor_user_id != null ? row.actor_user_id : row.actorUserId) ||
    (metadata ? text(metadata.actorId != null ? metadata.actorId : metadata.actor_id) : "");
  const actorLabel =
    text(row.actor_label != null ? row.actor_label : row.actorLabel) ||
    text(row.actor_text != null ? row.actor_text : row.actorText) ||
    (metadata
      ? text(metadata.actorLabel != null ? metadata.actorLabel : metadata.actor_label) || text(metadata.actor)
      : "");
  return {
    id: text(row.id) || "derived:" + entityType + ":" + entityId,
    tenantId: text(row.tenant_id != null ? row.tenant_id : row.tenantId),
    createdAt: isoAuditStamp(row.created_at != null ? row.created_at : row.createdAt),
    actorId: actorId,
    actorLabel: actorLabel,
    eventType: eventType,
    entityType: entityType,
    entityId: entityId,
    entityHref:
      href ||
      crmAuditEntityHref({
        entityType: entityType,
        entityId: entityId,
        opportunityId: row.opportunity_id != null ? row.opportunity_id : row.opportunityId,
        nteCustomerId: row.nte_customer_id != null ? row.nte_customer_id : row.nteCustomerId,
      }),
    summary: text(row.summary) || crmAuditEventLabel(eventType),
    metadata: metadata,
    derived: derived,
  };
}

export function derivedCrmAuditEvent(input: {
  eventType: string;
  entityType: string;
  entityId: string;
  entityHref?: string | null;
  summary: string;
  createdAt: string;
  tenantId: string;
  opportunityId?: string | null;
  nteCustomerId?: string | null;
  actorId?: string | null;
  actorLabel?: string | null;
}): CrmAuditEvent {
  const href =
    text(input.entityHref) ||
    crmAuditEntityHref({
      entityType: input.entityType,
      entityId: input.entityId,
      opportunityId: input.opportunityId,
      nteCustomerId: input.nteCustomerId,
    });
  return {
    id: "derived:" + text(input.entityType) + ":" + text(input.entityId),
    tenantId: text(input.tenantId),
    createdAt: isoAuditStamp(input.createdAt),
    actorId: text(input.actorId),
    actorLabel: text(input.actorLabel) || text(input.actorId),
    eventType: input.eventType,
    entityType: text(input.entityType),
    entityId: text(input.entityId),
    entityHref: href,
    summary: text(input.summary) || crmAuditEventLabel(input.eventType),
    metadata: null,
    derived: true,
  };
}

export function sortCrmAuditEvents(events: CrmAuditEvent[]): CrmAuditEvent[] {
  const copy = events.slice();
  copy.sort(function (a, b) {
    if (a.createdAt === b.createdAt) return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    return a.createdAt < b.createdAt ? 1 : -1;
  });
  return copy;
}

export function filterCrmAuditEvents(events: CrmAuditEvent[], eventType?: string | null): CrmAuditEvent[] {
  const parsed = parseCrmAuditEventType(eventType);
  if (!parsed) return events;
  const out: CrmAuditEvent[] = [];
  for (let i = 0; i < events.length; i++) {
    if (parseCrmAuditEventType(events[i].eventType) === parsed) out.push(events[i]);
  }
  return out;
}

export function paginateCrmAuditEvents(
  events: CrmAuditEvent[],
  limit: number,
  offset: number
): { events: CrmAuditEvent[]; total: number; limit: number; offset: number } {
  const cap = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 200) : 50;
  const start = Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
  return {
    events: events.slice(start, start + cap),
    total: events.length,
    limit: cap,
    offset: start,
  };
}

/** Use stored rows when the audit table has data; otherwise show derived creates. */
export function resolveCrmAuditFeed(stored: CrmAuditEvent[], derived: CrmAuditEvent[]): {
  events: CrmAuditEvent[];
  derived: boolean;
} {
  if (stored.length) return { events: stored, derived: false };
  return { events: sortCrmAuditEvents(derived), derived: derived.length > 0 };
}

export function clampCrmAuditLimit(value: unknown, fallback = 50): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), 200);
}

export function clampCrmAuditOffset(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

/** Public GET row: camelCase, newest-first, tenant-scoped. */
export function toCrmAuditApiEvent(event: CrmAuditEvent): {
  id: string;
  createdAt: string;
  actorId: string;
  actorLabel: string;
  eventType: string;
  entityType: string;
  entityId: string;
  entityHref: string;
  summary: string;
  metadata: Record<string, unknown> | null;
} {
  return {
    id: event.id,
    createdAt: event.createdAt,
    actorId: event.actorId,
    actorLabel: event.actorLabel,
    eventType: event.eventType,
    entityType: event.entityType,
    entityId: event.entityId,
    entityHref: event.entityHref,
    summary: event.summary,
    metadata: event.metadata,
  };
}
