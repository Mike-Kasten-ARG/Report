/**
 * Master-only usage reads. SELECT existing telemetry — never ALTER NTE_*,
 * never CREATE tables from this module.
 *
 * BI / Collections: DATABASE_URL (audit_events + collection_*).
 * CRM: CRM_DATABASE_URL (crm_audit_events + crm_activities).
 */

import { getSql } from "../../db";
import { listActiveTenants } from "../../auth/users";
import { loadAllTenantProductFlags } from "../../auth/productAccessStore";
import { isCrmDatabaseConfigured, getCrmSql } from "../../crm/db";
import { auditActionLabel } from "../../audit/actions";
import { CRM_AUDIT_EVENT_LABELS } from "../../crm/auditModel";
import {
  buildUsageReport,
  clampUsageDays,
  parseUsageProduct,
  productEnabledFor,
  productForAuditAction,
  usageCategoryForProduct,
  usageRange,
  type UsageDays,
  type UsageEvent,
  type UsageProductId,
  type UsageReport,
  type UsageSourceStatus,
  type UsageTenantInput,
} from "./model";

function usageActionLabel(product: UsageProductId, action: string): string {
  const a = String(action || "").trim();
  if (product === "crm") return CRM_AUDIT_EVENT_LABELS[a] || a;
  return auditActionLabel(a);
}

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function iso(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const text = String(value);
  const d = new Date(text);
  if (!isNaN(d.getTime())) return d.toISOString();
  return text;
}

function isSoftDbError(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return (
    msg.indexOf("permission denied") >= 0 ||
    msg.indexOf("does not exist") >= 0 ||
    msg.indexOf("undefined table") >= 0 ||
    msg.indexOf("todo(backend)") === 0 ||
    msg.indexOf("crm_database_url is not set") >= 0 ||
    msg.indexOf("must use crm_database_url") >= 0
  );
}

function softError(e: unknown) {
  return String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "unavailable");
}

async function softQuery<T>(
  source: UsageSourceStatus,
  sources: UsageSourceStatus[],
  run: () => Promise<T[]>
): Promise<T[]> {
  try {
    const rows = await run();
    source.available = true;
    sources.push(source);
    return rows;
  } catch (e: unknown) {
    source.available = false;
    source.error = isSoftDbError(e) ? softError(e) : softError(e);
    sources.push(source);
    if (!isSoftDbError(e)) {
      console.error("[admin/usage] " + source.id, e);
    }
    return [];
  }
}

type AuditRow = {
  tenant_id?: unknown;
  actor_user_id?: unknown;
  actor_username?: unknown;
  action?: unknown;
  created_at?: unknown;
};

function eventsFromAudit(product: UsageProductId, rows: AuditRow[]): UsageEvent[] {
  const out: UsageEvent[] = [];
  for (let i = 0; i < rows.length; i++) {
    const action = str(rows[i].action);
    if (productForAuditAction(action) !== product) continue;
    const actor = str(rows[i].actor_user_id) || str(rows[i].actor_username);
    out.push({
      tenantKey: str(rows[i].tenant_id),
      actorKey: actor || null,
      at: iso(rows[i].created_at),
      category: usageCategoryForProduct(product, action),
      label: usageActionLabel(product, action),
    });
  }
  return out;
}

async function loadBiAuditEvents(fromIso: string, sources: UsageSourceStatus[]): Promise<UsageEvent[]> {
  const source: UsageSourceStatus = { id: "audit_events", label: "Workspace audit trail", available: false };
  const rows = await softQuery<AuditRow>(source, sources, async function () {
    const sql = getSql();
    return (await sql`
      SELECT tenant_id, actor_user_id, actor_username, action, created_at
      FROM public.audit_events
      WHERE created_at >= ${fromIso}::timestamptz
        AND action NOT LIKE 'collections.%'
        AND action NOT LIKE 'crm.%'
    `) as AuditRow[];
  });
  return eventsFromAudit("bi", rows);
}

async function loadCollectionsAuditEvents(fromIso: string, sources: UsageSourceStatus[]): Promise<UsageEvent[]> {
  const source: UsageSourceStatus = { id: "audit_events_collections", label: "Collections audit trail", available: false };
  const rows = await softQuery<AuditRow>(source, sources, async function () {
    const sql = getSql();
    return (await sql`
      SELECT tenant_id, actor_user_id, actor_username, action, created_at
      FROM public.audit_events
      WHERE created_at >= ${fromIso}::timestamptz
        AND action LIKE 'collections.%'
    `) as AuditRow[];
  });
  return eventsFromAudit("collections", rows);
}

type CountRow = {
  tenant_id?: unknown;
  actor?: unknown;
  created_at?: unknown;
  n?: unknown;
};

function eventsFromCounts(category: string, label: string, rows: CountRow[]): UsageEvent[] {
  const out: UsageEvent[] = [];
  for (let i = 0; i < rows.length; i++) {
    const n = Number(rows[i].n || 0);
    if (!Number.isFinite(n) || n < 1) continue;
    out.push({
      tenantKey: str(rows[i].tenant_id),
      actorKey: str(rows[i].actor) || null,
      at: iso(rows[i].created_at),
      category: category,
      label: label,
      weight: Math.floor(n),
    });
  }
  return out;
}

/**
 * Operational collection tables are a fallback when audit is empty for a tenant.
 * Counts are expanded to events so charts/tables stay on one model.
 * Skip when the same tenant already has collections audit events.
 */
function mergeFallbackEvents(primary: UsageEvent[], fallback: UsageEvent[]): UsageEvent[] {
  const hasPrimary: Record<string, boolean> = {};
  for (let i = 0; i < primary.length; i++) {
    const key = str(primary[i].tenantKey);
    if (key) hasPrimary[key] = true;
  }
  const out = primary.slice();
  for (let i = 0; i < fallback.length; i++) {
    const key = str(fallback[i].tenantKey);
    if (key && hasPrimary[key]) continue;
    out.push(fallback[i]);
  }
  return out;
}

async function loadCollectionTableEvents(fromIso: string, sources: UsageSourceStatus[]): Promise<UsageEvent[]> {
  const sql = getSql();
  const promises = await softQuery<CountRow>(
    { id: "collection_promises", label: "Promises to pay", available: false },
    sources,
    async function () {
      return (await sql`
        SELECT tenant_id, created_by AS actor, (created_at AT TIME ZONE 'UTC')::date AS created_at, COUNT(*)::int AS n
        FROM public.collection_promises
        WHERE created_at >= ${fromIso}::timestamptz
        GROUP BY tenant_id, created_by, (created_at AT TIME ZONE 'UTC')::date
      `) as CountRow[];
    }
  );
  const notes = await softQuery<CountRow>(
    { id: "collection_notes", label: "Collection notes / call logs", available: false },
    sources,
    async function () {
      return (await sql`
        SELECT tenant_id, created_by AS actor, (created_at AT TIME ZONE 'UTC')::date AS created_at, COUNT(*)::int AS n
        FROM public.collection_notes
        WHERE created_at >= ${fromIso}::timestamptz
        GROUP BY tenant_id, created_by, (created_at AT TIME ZONE 'UTC')::date
      `) as CountRow[];
    }
  );
  const letters = await softQuery<CountRow>(
    { id: "collection_letter_assignments", label: "Letter assignments", available: false },
    sources,
    async function () {
      return (await sql`
        SELECT tenant_id, assigned_by AS actor, (created_at AT TIME ZONE 'UTC')::date AS created_at, COUNT(*)::int AS n
        FROM public.collection_letter_assignments
        WHERE created_at >= ${fromIso}::timestamptz
        GROUP BY tenant_id, assigned_by, (created_at AT TIME ZONE 'UTC')::date
      `) as CountRow[];
    }
  );
  const tasks = await softQuery<CountRow>(
    { id: "collection_task_follow_ups", label: "Follow-up tasks", available: false },
    sources,
    async function () {
      return (await sql`
        SELECT tenant_id, updated_by AS actor, (updated_at AT TIME ZONE 'UTC')::date AS created_at, COUNT(*)::int AS n
        FROM public.collection_task_follow_ups
        WHERE updated_at >= ${fromIso}::timestamptz
        GROUP BY tenant_id, updated_by, (updated_at AT TIME ZONE 'UTC')::date
      `) as CountRow[];
    }
  );
  return eventsFromCounts("promises", "Promises to pay", promises)
    .concat(eventsFromCounts("notes", "Collection notes / call logs", notes))
    .concat(eventsFromCounts("letters", "Letter assignments", letters))
    .concat(eventsFromCounts("tasks", "Follow-up tasks", tasks));
}

type CrmAuditRow = {
  tenant_id?: unknown;
  actor_id?: unknown;
  actor_user_id?: unknown;
  actor_label?: unknown;
  event_type?: unknown;
  created_at?: unknown;
};

async function loadCrmAuditEvents(fromIso: string, sources: UsageSourceStatus[]): Promise<UsageEvent[]> {
  const source: UsageSourceStatus = { id: "crm_audit_events", label: "CRM create / close log", available: false };
  if (!isCrmDatabaseConfigured()) {
    source.error = "CRM_DATABASE_URL is not set";
    sources.push(source);
    return [];
  }
  const rows = await softQuery<CrmAuditRow>(source, sources, async function () {
    const sql = getCrmSql();
    return (await sql`
      SELECT tenant_id, actor_id, actor_user_id, actor_label, event_type, created_at
      FROM public.crm_audit_events
      WHERE created_at >= ${fromIso}::timestamptz
    `) as CrmAuditRow[];
  });
  const out: UsageEvent[] = [];
  for (let i = 0; i < rows.length; i++) {
    const eventType = str(rows[i].event_type);
    const actor = str(rows[i].actor_id) || str(rows[i].actor_user_id) || str(rows[i].actor_label);
    out.push({
      tenantKey: str(rows[i].tenant_id),
      actorKey: actor || null,
      at: iso(rows[i].created_at),
      category: usageCategoryForProduct("crm", eventType),
      label: usageActionLabel("crm", eventType),
    });
  }
  return out;
}

async function loadCrmActivityEvents(fromIso: string, sources: UsageSourceStatus[]): Promise<UsageEvent[]> {
  const source: UsageSourceStatus = { id: "crm_activities", label: "CRM activities", available: false };
  if (!isCrmDatabaseConfigured()) {
    source.error = "CRM_DATABASE_URL is not set";
    sources.push(source);
    return [];
  }
  const rows = await softQuery<CountRow>(source, sources, async function () {
    const sql = getCrmSql();
    return (await sql`
      SELECT
        TRIM(tenant_id::text) AS tenant_id,
        created_by AS actor,
        (created_at AT TIME ZONE 'UTC')::date AS created_at,
        COUNT(*)::int AS n
      FROM public.crm_activities
      WHERE created_at >= ${fromIso}::timestamptz
      GROUP BY TRIM(tenant_id::text), created_by, (created_at AT TIME ZONE 'UTC')::date
    `) as CountRow[];
  });
  return eventsFromCounts("activities", "CRM activities", rows);
}

export async function loadUsageReport(opts: {
  product?: unknown;
  days?: unknown;
  now?: Date;
}): Promise<UsageReport> {
  const product = parseUsageProduct(opts.product);
  const days = clampUsageDays(opts.days) as UsageDays;
  const range = usageRange(days, opts.now);
  const fromIso = range.fromDate.toISOString();
  const sources: UsageSourceStatus[] = [];

  const [tenantRows, flags] = await Promise.all([
    listActiveTenants().catch(function () {
      return [];
    }),
    loadAllTenantProductFlags().catch(function () {
      return {} as Record<string, { bi?: boolean; crm?: boolean; collections?: boolean }>;
    }),
  ]);
  const tenants: UsageTenantInput[] = [];
  for (let i = 0; i < tenantRows.length; i++) {
    const t = tenantRows[i];
    tenants.push({
      id: t.id,
      name: t.name,
      companyTag: t.company_tag,
      productEnabled: productEnabledFor(product, flags[t.id]),
    });
  }

  let events: UsageEvent[] = [];
  if (product === "bi") {
    events = await loadBiAuditEvents(fromIso, sources);
  } else if (product === "collections") {
    const audit = await loadCollectionsAuditEvents(fromIso, sources);
    const tables = await loadCollectionTableEvents(fromIso, sources);
    events = mergeFallbackEvents(audit, tables);
  } else {
    const audit = await loadCrmAuditEvents(fromIso, sources);
    const activities = await loadCrmActivityEvents(fromIso, sources);
    const auditNoNotes: UsageEvent[] = [];
    for (let i = 0; i < audit.length; i++) {
      if (audit[i].category === "activities") continue;
      auditNoNotes.push(audit[i]);
    }
    events = activities.concat(auditNoNotes);
  }

  return buildUsageReport({
    product: product,
    days: days,
    now: opts.now,
    tenants: tenants,
    events: events,
    sources: sources,
  });
}
