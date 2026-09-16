/**
 * CRM audit writes for CREATE events (opportunity / quote / prospect).
 * Coder 2 owns /crm/audit + GET /api/crm/audit. This file is the shared
 * writeCrmAuditEvent helper (inline if their module is not present).
 * Do not build audit UI here.
 */

import { getCrmSql } from "./db";

export const CRM_AUDIT_EVENTS_TABLE = "public.crm_audit_events";

export const CRM_AUDIT_EVENT_TYPES = {
  opportunityCreated: "opportunity.created",
  quoteCreated: "quote.created",
  prospectCreated: "prospect.created",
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

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid CRM audit column");
  }
  return '"' + name.replace(/"/g, '""') + '"';
}

async function queryRows(sql: any, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(query, params) : await sql(query, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

function pickColumn(available: Set<string>, candidates: string[]): string | null {
  const lower: Record<string, string> = {};
  available.forEach(function (name) {
    const key = name.toLowerCase();
    if (!lower[key]) lower[key] = name;
  });
  for (let i = 0; i < candidates.length; i++) {
    const hit = lower[candidates[i].toLowerCase()];
    if (hit) return hit;
  }
  return null;
}

export function isDottedCrmAuditEventType(eventType: string): boolean {
  return (
    eventType === CRM_AUDIT_EVENT_TYPES.opportunityCreated ||
    eventType === CRM_AUDIT_EVENT_TYPES.quoteCreated ||
    eventType === CRM_AUDIT_EVENT_TYPES.prospectCreated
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
  return {
    tenantId: text(input.tenantId),
    actorId: text(input.actorId),
    actorLabel: text(input.actorLabel) || text(input.actorId) || "master",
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
  try {
    const row = buildCrmAuditEventPayload(input);
    if (!row.tenantId || !row.eventType || !row.entityType || !row.entityId) return;
    const sql = getCrmSql() as any;
    const cols = await queryRows(
      sql,
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'crm_audit_events'`
    );
    const available = new Set<string>();
    for (let i = 0; i < cols.length; i++) {
      const name = text(cols[i].column_name);
      if (name) available.add(name);
    }
    if (!available.size) return;

    const tenantCol = pickColumn(available, ["tenant_id"]);
    const actorIdCol = pickColumn(available, ["actor_id", "actor_user_id"]);
    const actorLabelCol = pickColumn(available, ["actor_label", "actor_username", "actor"]);
    const eventTypeCol = pickColumn(available, ["event_type", "action"]);
    const entityTypeCol = pickColumn(available, ["entity_type"]);
    const entityIdCol = pickColumn(available, ["entity_id"]);
    const entityHrefCol = pickColumn(available, ["entity_href", "href"]);
    const summaryCol = pickColumn(available, ["summary"]);
    const metadataCol = pickColumn(available, ["metadata"]);
    const createdCol = pickColumn(available, ["created_at"]);
    if (!tenantCol || !eventTypeCol || !entityTypeCol || !entityIdCol || !summaryCol) return;

    const insertCols: string[] = [];
    const values: string[] = [];
    const params: unknown[] = [];
    const push = function (col: string | null, value: unknown) {
      if (!col) return;
      insertCols.push(ident(col));
      params.push(value);
      values.push("$" + params.length);
    };
    push(tenantCol, row.tenantId);
    push(actorIdCol, row.actorId || null);
    push(actorLabelCol, row.actorLabel);
    push(eventTypeCol, row.eventType);
    push(entityTypeCol, row.entityType);
    push(entityIdCol, row.entityId);
    push(entityHrefCol, row.entityHref || null);
    push(summaryCol, row.summary);
    if (metadataCol) {
      insertCols.push(ident(metadataCol));
      params.push(row.metadata == null ? null : JSON.stringify(row.metadata));
      values.push("$" + params.length + "::jsonb");
    }
    if (createdCol) {
      insertCols.push(ident(createdCol));
      values.push("NOW()");
    }
    await queryRows(
      sql,
      `INSERT INTO public.crm_audit_events (${insertCols.join(", ")})
       VALUES (${values.join(", ")})`,
      params
    );
  } catch (e: any) {
    console.error("[crm-audit] write failed", e && e.message ? e.message : e);
  }
}
