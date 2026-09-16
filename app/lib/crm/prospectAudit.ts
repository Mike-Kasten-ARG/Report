/**
 * Write public.crm_audit_events on Create Prospect INSERT.
 * Coder 2 owns /crm/audit UI — this file only appends the row.
 * Do not CREATE / ALTER / GRANT. Writes never block prospect create.
 */

import { getCrmSql } from "./db";
import { crmProspectHref } from "./prospectRoutes";

export const CRM_AUDIT_EVENTS_TABLE = "public.crm_audit_events";
export const CRM_PROSPECT_CREATED_EVENT_TYPE = "prospect_created";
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

function metadataJson(value: unknown): string | null {
  if (value == null) return null;
  try {
    const encoded = JSON.stringify(value);
    if (!encoded || encoded === "undefined") return null;
    return encoded;
  } catch {
    return null;
  }
}

async function queryRows(sql: any, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(query, params) : await sql(query, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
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
  const actorId = text(input.actorId);
  const actorLabel = text(input.actorLabel) || actorId;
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
 * Non-blocking INSERT into existing public.crm_audit_events on CRM_DATABASE_URL.
 * Swallows missing-table / permission / connection errors so Create Prospect stays live.
 */
export async function writeProspectCreatedAuditEvent(input: WriteProspectCreatedAuditInput): Promise<void> {
  try {
    const row = buildProspectCreatedAuditPayload(input);
    if (!row.tenantId || !row.eventType || !row.entityId) return;
    const sql = getCrmSql() as any;
    await queryRows(
      sql,
      `INSERT INTO ${CRM_AUDIT_EVENTS_TABLE} (
        tenant_id, actor_id, actor_label, event_type, entity_type, entity_id, entity_href, summary, metadata
      ) VALUES (
        $1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::jsonb
      )`,
      [
        row.tenantId,
        row.actorId || null,
        row.actorLabel || null,
        row.eventType,
        row.entityType,
        row.entityId,
        row.entityHref || null,
        row.summary || null,
        metadataJson(row.metadata),
      ]
    );
  } catch (e: unknown) {
    console.error(
      "[crm-audit] prospect_created write failed",
      e && (e as Error).message ? (e as Error).message : e
    );
  }
}
