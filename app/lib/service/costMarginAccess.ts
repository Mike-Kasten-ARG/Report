/**
 * Per-user "View cost & margin" access level (D3).
 *
 * Storage: one sentinel row in public.service_import_batches.errors (existing jsonb)
 * per tenant. entity='user_permissions', filename='view_cost_margin', status='preview'
 * (hidden from import history, which lists committed/failed only). No DDL.
 *
 * Map shape: { viewCostMargin: { "<service_technicians.id>": true|false } }
 * Absent/unset keys resolve to the role default (OFF technician, ON everyone else).
 */

import type { ServiceTenantOk } from "./auth";
import { getServiceSql, serviceTenantSql, type ServiceSql } from "./db";
import type { ServiceRole, ServiceTechnicianRow } from "./types";

export const VIEW_COST_MARGIN_ENTITY = "user_permissions";
export const VIEW_COST_MARGIN_FILENAME = "view_cost_margin";
export const VIEW_COST_MARGIN_STATUS = "preview";

const STRIP_KEYS: Record<string, true> = {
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
  costTotal: true,
  costTotals: true,
  cost_total: true,
  cost_totals: true,
  profit: true,
  grossProfit: true,
  gross_profit: true,
};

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
    if (STRIP_KEYS[key]) continue;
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

export async function loadViewCostMarginMap(sql: ServiceSql, tenantId: string): Promise<Record<string, boolean>> {
  try {
    const rows = await sql(
      "SELECT errors FROM public.service_import_batches WHERE " +
        serviceTenantSql("service_import_batches", "$1") +
        " AND entity = $2::text AND filename = $3::text LIMIT 1",
      [tenantId, VIEW_COST_MARGIN_ENTITY, VIEW_COST_MARGIN_FILENAME]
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
  const rows = await sql(
    "SELECT errors FROM public.service_import_batches WHERE " +
      serviceTenantSql("service_import_batches", "$1") +
      " AND entity = $2::text AND filename = $3::text LIMIT 1",
    [tenantId, VIEW_COST_MARGIN_ENTITY, VIEW_COST_MARGIN_FILENAME]
  );
  const current = rows[0] ? parseViewCostMarginMap(rows[0].errors) : {};
  current[technicianId] = !!allowed;
  const payload = JSON.stringify({ viewCostMargin: current });
  const updated = await sql(
    "UPDATE public.service_import_batches SET errors = $4::jsonb " +
      "WHERE " +
      serviceTenantSql("service_import_batches", "$1") +
      " AND entity = $2::text AND filename = $3::text RETURNING id",
    [tenantId, VIEW_COST_MARGIN_ENTITY, VIEW_COST_MARGIN_FILENAME, payload]
  );
  if (updated[0]) return;
  await sql(
    "INSERT INTO public.service_import_batches (" +
      "tenant_id, entity, filename, row_count, inserted, updated, skipped, errors, status, created_by" +
      ") VALUES ($1::uuid, $2::text, $3::text, 0, 0, 0, 0, $4::jsonb, $5::text, $6::text)",
    [tenantId, VIEW_COST_MARGIN_ENTITY, VIEW_COST_MARGIN_FILENAME, payload, VIEW_COST_MARGIN_STATUS, actor]
  );
}

export async function actorCanViewCostMargin(auth: ServiceTenantOk, sql?: ServiceSql): Promise<boolean> {
  try {
    const db = sql || getServiceSql();
    const map = await loadViewCostMarginMap(db, auth.tenantId);
    return resolveViewCostMargin(auth.serviceRole, auth.techId, map);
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
