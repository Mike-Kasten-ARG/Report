import { getSql } from "../db";
import { AUDIT_ACTION_OPTIONS } from "./actions";
import { auditDbSetupError, ensureAuditSchema } from "./write";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuditEventRow = {
  id: string;
  tenantId: string | null;
  tenantName: string | null;
  tenantCompanyTag: string | null;
  actorUserId: string | null;
  actorUsername: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

export type ListAuditEventsQuery = {
  tenantId?: string | null;
  /**
   * When true, results are strictly `WHERE tenant_id = tenantId`.
   * Invalid/missing tenantId returns empty (never "all tenants").
   * Used by the tenant-facing API so a client cannot widen the scope.
   */
  lockToTenant?: boolean;
  actorUserId?: string | null;
  action?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  offset?: number;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function uuidOrNull(value: unknown): string | null {
  const id = str(value);
  if (!id || !UUID_RE.test(id)) return null;
  return id;
}

function asJson(value: unknown): unknown {
  if (value == null) return null;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function iso(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const text = String(value);
  const d = new Date(text);
  if (!isNaN(d.getTime())) return d.toISOString();
  return text;
}

function mapRow(row: Record<string, unknown>): AuditEventRow {
  return {
    id: str(row.id),
    tenantId: str(row.tenant_id) || null,
    tenantName: str(row.tenant_name) || null,
    tenantCompanyTag: str(row.tenant_company_tag) || null,
    actorUserId: str(row.actor_user_id) || null,
    actorUsername: str(row.actor_username),
    action: str(row.action),
    entityType: str(row.entity_type),
    entityId: str(row.entity_id) || null,
    summary: str(row.summary),
    before: asJson(row.before_json),
    after: asJson(row.after_json),
    ip: str(row.ip) || null,
    userAgent: str(row.user_agent) || null,
    createdAt: iso(row.created_at),
  };
}

function dateOrNull(value: unknown): string | null {
  const text = str(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return text;
}

export async function listAuditEvents(query: ListAuditEventsQuery): Promise<{
  events: AuditEventRow[];
  total: number;
  limit: number;
  offset: number;
}> {
  await ensureAuditSchema();
  const sql = getSql();

  let tenantMode: "all" | "global" | "one";
  let tenantUuid: string | null;
  if (query.lockToTenant) {
    tenantUuid = uuidOrNull(query.tenantId);
    tenantMode = "one";
  } else {
    const tenantRaw = str(query.tenantId);
    tenantMode = tenantRaw === "global" ? "global" : uuidOrNull(tenantRaw) ? "one" : "all";
    tenantUuid = tenantMode === "one" ? uuidOrNull(tenantRaw) : null;
  }
  const actorUserId = uuidOrNull(query.actorUserId);
  const action = str(query.action) || null;
  const fromDate = dateOrNull(query.from);
  const toDate = dateOrNull(query.to);
  let limit = Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1) limit = 50;
  if (limit > 200) limit = 200;
  let offset = Number(query.offset);
  if (!Number.isInteger(offset) || offset < 0) offset = 0;

  const tenantWhere =
    query.lockToTenant && tenantUuid
      ? ("locked" as const)
      : tenantMode;

  if (query.lockToTenant && !tenantUuid) {
    return { events: [], total: 0, limit: limit, offset: offset };
  }

  let countRows;
  let rows;
  if (tenantWhere === "locked") {
    countRows = await sql`
      SELECT COUNT(*)::int AS n
      FROM public.audit_events e
      WHERE e.tenant_id = ${tenantUuid}::uuid
        AND (${actorUserId}::uuid IS NULL OR e.actor_user_id = ${actorUserId}::uuid)
        AND (${action}::text IS NULL OR e.action = ${action})
        AND (${fromDate}::date IS NULL OR e.created_at >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR e.created_at < (${toDate}::date + interval '1 day'))
    `;
    rows = await sql`
      SELECT
        e.id,
        e.tenant_id,
        t.name AS tenant_name,
        t.company_tag AS tenant_company_tag,
        e.actor_user_id,
        e.actor_username,
        e.action,
        e.entity_type,
        e.entity_id,
        e.summary,
        e.before_json,
        e.after_json,
        e.ip,
        e.user_agent,
        e.created_at
      FROM public.audit_events e
      LEFT JOIN public.tenants t ON t.id = e.tenant_id
      WHERE e.tenant_id = ${tenantUuid}::uuid
        AND (${actorUserId}::uuid IS NULL OR e.actor_user_id = ${actorUserId}::uuid)
        AND (${action}::text IS NULL OR e.action = ${action})
        AND (${fromDate}::date IS NULL OR e.created_at >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR e.created_at < (${toDate}::date + interval '1 day'))
      ORDER BY e.created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  } else {
    countRows = await sql`
      SELECT COUNT(*)::int AS n
      FROM public.audit_events e
      WHERE (
          ${tenantMode}::text = 'all'
          OR (${tenantMode}::text = 'global' AND e.tenant_id IS NULL)
          OR (${tenantMode}::text = 'one' AND e.tenant_id = ${tenantUuid}::uuid)
        )
        AND (${actorUserId}::uuid IS NULL OR e.actor_user_id = ${actorUserId}::uuid)
        AND (${action}::text IS NULL OR e.action = ${action})
        AND (${fromDate}::date IS NULL OR e.created_at >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR e.created_at < (${toDate}::date + interval '1 day'))
    `;
    rows = await sql`
      SELECT
        e.id,
        e.tenant_id,
        t.name AS tenant_name,
        t.company_tag AS tenant_company_tag,
        e.actor_user_id,
        e.actor_username,
        e.action,
        e.entity_type,
        e.entity_id,
        e.summary,
        e.before_json,
        e.after_json,
        e.ip,
        e.user_agent,
        e.created_at
      FROM public.audit_events e
      LEFT JOIN public.tenants t ON t.id = e.tenant_id
      WHERE (
          ${tenantMode}::text = 'all'
          OR (${tenantMode}::text = 'global' AND e.tenant_id IS NULL)
          OR (${tenantMode}::text = 'one' AND e.tenant_id = ${tenantUuid}::uuid)
        )
        AND (${actorUserId}::uuid IS NULL OR e.actor_user_id = ${actorUserId}::uuid)
        AND (${action}::text IS NULL OR e.action = ${action})
        AND (${fromDate}::date IS NULL OR e.created_at >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR e.created_at < (${toDate}::date + interval '1 day'))
      ORDER BY e.created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
  }

  const total = Number((countRows && countRows[0] && (countRows[0] as { n?: number }).n) || 0);
  const events: AuditEventRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    events.push(mapRow(rows[i] as Record<string, unknown>));
  }
  return { events: events, total: total, limit: limit, offset: offset };
}

export function auditFilterActions() {
  return AUDIT_ACTION_OPTIONS.slice();
}

export function isAuditSetupError(e: any) {
  const msg = String((e && e.message) || "");
  return msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0;
}

export { auditDbSetupError };
