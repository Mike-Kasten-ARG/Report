/**
 * Per-user "View cost & margin" access level (D3).
 *
 * Storage: one sentinel row in public.service_import_batches.errors (existing jsonb)
 * per tenant. entity='user_permissions', filename='view_cost_margin', status='preview'
 * (hidden from import history, which lists committed/failed only). No DDL.
 * Moves to service_settings flags jsonb once DDL is allowed.
 *
 * Writes run in one statement: pg_advisory_xact_lock(hashtext('svc_view_cost_margin:'||tenant_id))
 * then jsonb_set on the oldest matching row, else INSERT ... SELECT ... WHERE NOT EXISTS.
 * Reads filter entity/filename/status/tenant_id and ORDER BY created_at, id LIMIT 1
 * (oldest row wins if duplicates exist). Nothing in app code purges or expires
 * preview import batches today; listImportBatches only returns committed/failed.
 *
 * Map shape: { viewCostMargin: { "<service_technicians.id>": true|false } }
 * Absent/unset keys resolve to the role default (OFF technician, ON everyone else).
 * Default uses the linked service_technicians.service_role, not the app role:
 * a Master-linked field tech is still default-OFF.
 */

import type { ServiceTenantOk } from "./auth";
import { getServiceSql, serviceTenantSql, type ServiceSql } from "./db";
import { SERVICE_ROLES, type ServiceRole, type ServiceTechnicianRow } from "./types";

export const VIEW_COST_MARGIN_ENTITY = "user_permissions";
export const VIEW_COST_MARGIN_FILENAME = "view_cost_margin";
export const VIEW_COST_MARGIN_STATUS = "preview";

/** Canonical denylist. assertNoCostKeys uses the same set via isCostMarginStripKey. */
export const STRIP_KEYS: Record<string, true> = {
  cost: true,
  unitCost: true,
  unit_cost: true,
  laborCost: true,
  labor_cost: true,
  margin: true,
  marginPct: true,
  marginPercent: true,
  margin_pct: true,
  margin_percent: true,
  targetMargin: true,
  target_margin: true,
  snapCost: true,
  snap_cost: true,
  snapMaterials: true,
  snap_materials: true,
  materials: true,
  markup: true,
  markupPct: true,
  markup_pct: true,
  cost_cents: true,
  costCents: true,
  costTotal: true,
  costTotals: true,
  cost_total: true,
  cost_totals: true,
  profit: true,
  grossProfit: true,
  gross_profit: true,
};

const STRIP_NORMALIZED: Record<string, true> = {};
(function initStripNormalized() {
  const keys = Object.keys(STRIP_KEYS);
  for (let i = 0; i < keys.length; i++) STRIP_NORMALIZED[normalizeCostMarginKey(keys[i])] = true;
})();

export function normalizeCostMarginKey(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/-/g, "_").toLowerCase();
}

export function isCostMarginStripKey(key: string): boolean {
  const norm = normalizeCostMarginKey(key);
  if (STRIP_NORMALIZED[norm]) return true;
  if (norm.slice(-6) === "_cents") {
    const stem = norm.slice(0, -6);
    if (
      stem.indexOf("cost") >= 0 ||
      stem.indexOf("margin") >= 0 ||
      stem.indexOf("markup") >= 0 ||
      stem.indexOf("profit") >= 0
    ) {
      return true;
    }
  }
  return false;
}

export function viewCostMarginRoleDefault(role: ServiceRole): boolean {
  return role !== "technician";
}

export function resolveViewCostMargin(
  role: ServiceRole,
  techId: string | null | undefined,
  map: Record<string, boolean>
): boolean {
  if (techId && Object.prototype.hasOwnProperty.call(map, techId)) return map[techId];
  return viewCostMarginRoleDefault(role);
}

function parseServiceRole(value: unknown): ServiceRole | null {
  const raw = String(value || "");
  for (let i = 0; i < SERVICE_ROLES.length; i++) if (SERVICE_ROLES[i] === raw) return SERVICE_ROLES[i];
  return null;
}

export async function loadTechnicianServiceRole(
  sql: ServiceSql,
  tenantId: string,
  techId: string | null | undefined
): Promise<ServiceRole | null> {
  if (!techId) return null;
  try {
    const rows = await sql(
      "SELECT service_role FROM public.service_technicians WHERE " +
        serviceTenantSql("service_technicians", "$1") +
        " AND id = $2::uuid AND deleted_at IS NULL LIMIT 1",
      [tenantId, techId]
    );
    if (!rows[0]) return null;
    return parseServiceRole(rows[0].service_role) || "technician";
  } catch {
    return null;
  }
}

/**
 * Admin tier for this access-level write:
 * - Unlinked Master (isMaster, no technician-role row)
 * - Master linked to a non-technician row (office/advisor/dispatcher/manager)
 * - Tenant manager (serviceRole === "manager") not linked to a technician-role row
 * Service has no owner/admin role; manager is the Service admin tier. Masters are
 * forced to manager in requireServiceTenant. A Master-linked technician row does
 * not count as this tier.
 */
export async function actorCanToggleCostMargin(auth: ServiceTenantOk, sql: ServiceSql): Promise<boolean> {
  const linkedRole = await loadTechnicianServiceRole(sql, auth.tenantId, auth.techId);
  if (linkedRole === "technician") return false;
  if (auth.isMaster) return true;
  return auth.serviceRole === "manager";
}

export async function viewCostMarginWriteError(
  auth: ServiceTenantOk,
  sql: ServiceSql,
  technicianId: string | null
): Promise<string | null> {
  if (technicianId && auth.techId && auth.techId === technicianId) {
    return "You cannot change your own access level.";
  }
  if (!(await actorCanToggleCostMargin(auth, sql))) {
    return "You cannot change this access level.";
  }
  return null;
}

export function stripCostMargin(value: unknown): unknown {
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (let i = 0; i < value.length; i++) out.push(stripCostMargin(value[i]));
    return out;
  }
  if (!value || typeof value !== "object") return value;
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (isCostMarginStripKey(key)) continue;
    out[key] = stripCostMargin(src[key]);
  }
  return out;
}

export function parseViewCostMarginMap(errors: unknown): Record<string, boolean> {
  let raw: unknown = errors;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const inner = (raw as { viewCostMargin?: unknown }).viewCostMargin;
  if (!inner || typeof inner !== "object" || Array.isArray(inner)) return {};
  const src = inner as Record<string, unknown>;
  const out: Record<string, boolean> = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (src[key] === true) out[key] = true;
    else if (src[key] === false) out[key] = false;
  }
  return out;
}

const SENTINEL_WHERE =
  serviceTenantSql("service_import_batches", "$1") +
  " AND entity = $2::text AND filename = $3::text AND status = $4::text";

export async function loadViewCostMarginMap(sql: ServiceSql, tenantId: string): Promise<Record<string, boolean>> {
  try {
    const rows = await sql(
      "SELECT errors FROM public.service_import_batches WHERE " +
        SENTINEL_WHERE +
        " ORDER BY created_at ASC, id ASC LIMIT 1",
      [tenantId, VIEW_COST_MARGIN_ENTITY, VIEW_COST_MARGIN_FILENAME, VIEW_COST_MARGIN_STATUS]
    );
    if (!rows[0]) return {};
    return parseViewCostMarginMap(rows[0].errors);
  } catch {
    return {};
  }
}

export async function setViewCostMarginOverride(
  sql: ServiceSql,
  tenantId: string,
  technicianId: string,
  allowed: boolean,
  actor: string | null
): Promise<void> {
  await sql(
    "WITH lock AS (" +
      "SELECT pg_advisory_xact_lock(hashtext('svc_view_cost_margin:' || $1::text)) AS locked" +
      "), updated AS (" +
      "UPDATE public.service_import_batches SET errors = jsonb_set(" +
      "CASE WHEN jsonb_typeof(errors) = 'object' THEN errors ELSE '{}'::jsonb END, " +
      "ARRAY['viewCostMargin', $5::text], to_jsonb($6::boolean), true) " +
      "WHERE id = (" +
      "SELECT b.id FROM public.service_import_batches b " +
      "WHERE b.tenant_id = $1::uuid AND b.entity = $2::text AND b.filename = $3::text AND b.status = $4::text " +
      "AND EXISTS (SELECT 1 FROM lock) " +
      "ORDER BY b.created_at ASC, b.id ASC LIMIT 1" +
      ") RETURNING id" +
      "), inserted AS (" +
      "INSERT INTO public.service_import_batches (" +
      "tenant_id, entity, filename, row_count, inserted, updated, skipped, errors, status, created_by" +
      ") SELECT $1::uuid, $2::text, $3::text, 0, 0, 0, 0, " +
      "jsonb_build_object('viewCostMargin', jsonb_build_object($5::text, $6::boolean)), $4::text, $7::text " +
      "WHERE EXISTS (SELECT 1 FROM lock) AND NOT EXISTS (" +
      "SELECT 1 FROM public.service_import_batches " +
      "WHERE tenant_id = $1::uuid AND entity = $2::text AND filename = $3::text AND status = $4::text" +
      ") RETURNING id" +
      ") SELECT id FROM updated UNION ALL SELECT id FROM inserted",
    [tenantId, VIEW_COST_MARGIN_ENTITY, VIEW_COST_MARGIN_FILENAME, VIEW_COST_MARGIN_STATUS, technicianId, !!allowed, actor]
  );
}

export async function actorCanViewCostMargin(auth: ServiceTenantOk, sql?: ServiceSql): Promise<boolean> {
  try {
    const db = sql || getServiceSql();
    const map = await loadViewCostMarginMap(db, auth.tenantId);
    const linkedRole = await loadTechnicianServiceRole(db, auth.tenantId, auth.techId);
    const roleForDefault = linkedRole || auth.serviceRole;
    return resolveViewCostMargin(roleForDefault, auth.techId, map);
  } catch {
    return viewCostMarginRoleDefault(auth.serviceRole);
  }
}

export async function attachViewCostMarginFlags(
  sql: ServiceSql,
  tenantId: string,
  technicians: ServiceTechnicianRow[]
): Promise<ServiceTechnicianRow[]> {
  const map = await loadViewCostMarginMap(sql, tenantId);
  const out: ServiceTechnicianRow[] = [];
  for (let i = 0; i < technicians.length; i++) {
    const tech = technicians[i];
    out.push({
      ...tech,
      viewCostMargin: resolveViewCostMargin(tech.serviceRole, tech.id, map),
      viewCostMarginExplicit: Object.prototype.hasOwnProperty.call(map, tech.id),
    });
  }
  return out;
}

/** cost-margin-gate: strip when the actor cannot view cost & margin. */
export async function serviceJsonPayload(
  auth: ServiceTenantOk,
  data: unknown,
  sql?: ServiceSql
): Promise<unknown> {
  const allowed = await actorCanViewCostMargin(auth, sql);
  return allowed ? data : stripCostMargin(data);
}

/** Customer present view: always strip, including admins with the permission ON. */
export function servicePresentPayload(data: unknown): unknown {
  return stripCostMargin(data);
}
