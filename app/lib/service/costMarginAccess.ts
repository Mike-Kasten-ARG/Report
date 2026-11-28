/**
 * Per-user "View cost & margin" access level (D3).
 *
 * Storage: public.membership_field_permissions.allowed_fields (see
 * app/lib/auth/fieldPermissions.ts). A row or key is ONLY an explicit override.
 * No row / no key → role default. App code never creates this table.
 *
 * Default uses the linked service_technicians.service_role, not the app role.
 * Technician-linked (role technician) is OFF even if Master. A non-manager
 * service_technicians row for the actor (any tenant, including inactive and
 * deleted) forces default OFF and write deny; an explicit override may still
 * grant viewing. techId lookup failure is fail-closed.
 */

import {
  FIELD_PERMISSIONS_NOT_PROVISIONED,
  FieldPermissionsNotProvisionedError,
  VIEW_COST_MARGIN_FIELD,
  clearFlag,
  isFieldPermissionsNotProvisioned,
  load,
  loadAllFlags,
  loadTenantFlags,
  selfUserWriteError,
  setFlag,
  type FieldSql,
} from "../auth/fieldPermissions";
import { clientError } from "../http/clientError";
import type { ServiceTenantOk } from "./auth";
import { getServiceSql, serviceTenantSql, type ServiceSql } from "./db";
import { SERVICE_ROLES, type ServiceRole, type ServiceTechnicianRow } from "./types";

export {
  FIELD_PERMISSIONS_NOT_PROVISIONED,
  FieldPermissionsNotProvisionedError,
  VIEW_COST_MARGIN_FIELD,
  isFieldPermissionsNotProvisioned,
};
export { SELF_USER_WRITE_ERROR, selfUserWriteError } from "../auth/fieldPermissions";

export const SELF_TECH_WRITE_ERROR = "You cannot change your own technician record.";
export const TECHNICIANS_WRITE_ERROR = "You cannot change technicians.";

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
  userId: string | null | undefined,
  map: Record<string, boolean>
): boolean {
  if (userId && Object.prototype.hasOwnProperty.call(map, userId)) return map[userId];
  return viewCostMarginRoleDefault(role);
}

function parseServiceRole(value: unknown): ServiceRole | null {
  const raw = String(value || "");
  for (let i = 0; i < SERVICE_ROLES.length; i++) if (SERVICE_ROLES[i] === raw) return SERVICE_ROLES[i];
  return null;
}

export type LinkedTechnicianLookup =
  | { status: "none" }
  | { status: "ok"; role: ServiceRole; technicianId: string; userId: string | null }
  | { status: "unavailable" };

export async function loadLinkedTechnician(
  sql: ServiceSql,
  tenantId: string,
  techId: string | null | undefined
): Promise<LinkedTechnicianLookup> {
  if (!techId) return { status: "none" };
  try {
    const rows = await sql(
      "SELECT id, service_role, user_id FROM public.service_technicians WHERE " +
        serviceTenantSql("service_technicians", "$1") +
        " AND id = $2::uuid AND deleted_at IS NULL AND active LIMIT 1",
      [tenantId, techId]
    );
    if (!rows[0]) return { status: "unavailable" };
    return {
      status: "ok",
      role: parseServiceRole(rows[0].service_role) || "technician",
      technicianId: String(rows[0].id),
      userId: rows[0].user_id == null ? null : String(rows[0].user_id),
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadTechnicianServiceRole(
  sql: ServiceSql,
  tenantId: string,
  techId: string | null | undefined
): Promise<ServiceRole | null> {
  const linked = await loadLinkedTechnician(sql, tenantId, techId);
  if (linked.status === "ok") return linked.role;
  return null;
}

export type ActorTechnicianLinkWrite = "unlinked" | "manager-only" | "denied";

/**
 * Count technician/advisor/dispatcher/office rows for this user in any tenant,
 * including inactive and deleted. Lookup failure → "unavailable".
 */
export async function countNonManagerTechnicianRowsAnyStatus(
  sql: FieldSql,
  actorUserId: string | null | undefined
): Promise<number | "unavailable"> {
  const uid = String(actorUserId || "").trim();
  if (!uid) return "unavailable";
  try {
    const rows = await sql(
      "SELECT count(*)::int AS n FROM public.service_technicians WHERE user_id = $1::uuid AND service_role IN ('technician', 'advisor', 'dispatcher', 'office')",
      [uid]
    );
    const n = rows[0] && rows[0].n != null ? Number(rows[0].n) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return "unavailable";
  }
}

/**
 * Actor authority for viewCostMargin writes: any-tenant, not the target tenant.
 * Denied when the actor has a non-manager technician link in ANY tenant
 * (including inactive and deleted), or when the lookup fails (fail closed).
 * Manager-only links and fully unlinked actors are not denied here.
 */
export async function actorTechnicianLinkWrite(
  sql: FieldSql,
  actorUserId: string | null | undefined
): Promise<ActorTechnicianLinkWrite> {
  const n = await countNonManagerTechnicianRowsAnyStatus(sql, actorUserId);
  if (n === "unavailable" || n > 0) return "denied";
  const uid = String(actorUserId || "").trim();
  if (!uid) return "denied";
  try {
    const rows = await sql(
      "SELECT 1 FROM public.service_technicians WHERE user_id = $1::uuid AND service_role = 'manager' LIMIT 1",
      [uid]
    );
    return rows[0] ? "manager-only" : "unlinked";
  } catch {
    return "denied";
  }
}

async function loadTechnicianUserIdAnyStatus(
  sql: FieldSql,
  tenantId: string,
  technicianId: string
): Promise<string | null | "unavailable"> {
  try {
    const rows = await sql(
      "SELECT user_id FROM public.service_technicians WHERE tenant_id = $1::uuid AND id = $2::uuid LIMIT 1",
      [tenantId, technicianId]
    );
    if (!rows[0]) return null;
    return rows[0].user_id == null ? null : String(rows[0].user_id);
  } catch {
    return "unavailable";
  }
}

/**
 * Admin tier for technicians writes and the viewCostMargin toggle:
 * - Unlinked Master (isMaster, no techId)
 * - Unlinked tenant manager (serviceRole === "manager", no techId)
 * - Linked ONLY to manager-role rows (any status)
 * A technician/advisor/dispatcher/office row in ANY tenant — Master or not,
 * including inactive and deleted — is denied. techId lookup failure is
 * fail-closed (denied).
 */
export async function actorCanToggleCostMargin(auth: ServiceTenantOk, sql: ServiceSql): Promise<boolean> {
  const linked = await loadLinkedTechnician(sql, auth.tenantId, auth.techId);
  if (linked.status === "unavailable") return false;
  if (linked.status === "ok" && linked.role !== "manager") return false;
  const anyTenant = await actorTechnicianLinkWrite(sql, auth.userId);
  if (anyTenant === "denied") return false;
  if (anyTenant === "manager-only") return true;
  return auth.isMaster === true || auth.serviceRole === "manager";
}

export async function techniciansWriteError(
  auth: ServiceTenantOk,
  sql: ServiceSql,
  technicianId: string | null,
  targetUserId?: string | null
): Promise<string | null> {
  if (technicianId && auth.techId && auth.techId === technicianId) {
    return SELF_TECH_WRITE_ERROR;
  }
  if (targetUserId && auth.userId && String(targetUserId) === String(auth.userId)) {
    return SELF_TECH_WRITE_ERROR;
  }
  if (technicianId && auth.userId) {
    const rowUserId = await loadTechnicianUserIdAnyStatus(sql, auth.tenantId, technicianId);
    if (rowUserId === "unavailable") return TECHNICIANS_WRITE_ERROR;
    if (rowUserId && rowUserId === String(auth.userId)) return SELF_TECH_WRITE_ERROR;
  }
  if (!(await actorCanToggleCostMargin(auth, sql))) {
    return TECHNICIANS_WRITE_ERROR;
  }
  return null;
}

export async function viewCostMarginWriteError(
  auth: ServiceTenantOk,
  sql: ServiceSql,
  technicianId: string | null,
  targetUserId?: string | null
): Promise<string | null> {
  return techniciansWriteError(auth, sql, technicianId, targetUserId);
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

/** userId → explicit viewCostMargin override. Missing table → {}. */
export async function loadViewCostMarginMap(sql: FieldSql, tenantId: string): Promise<Record<string, boolean>> {
  const byUser = await loadTenantFlags(sql, tenantId);
  const out: Record<string, boolean> = {};
  const userIds = Object.keys(byUser);
  for (let i = 0; i < userIds.length; i++) {
    const fields = byUser[userIds[i]];
    if (Object.prototype.hasOwnProperty.call(fields, VIEW_COST_MARGIN_FIELD)) {
      out[userIds[i]] = fields[VIEW_COST_MARGIN_FIELD];
    }
  }
  return out;
}

export async function loadViewCostMarginForUser(
  sql: FieldSql,
  userId: string,
  tenantId: string
): Promise<boolean | undefined> {
  const fields = await load(sql, userId, tenantId);
  if (!Object.prototype.hasOwnProperty.call(fields, VIEW_COST_MARGIN_FIELD)) return undefined;
  return fields[VIEW_COST_MARGIN_FIELD];
}

export async function setViewCostMarginOverride(
  sql: FieldSql,
  tenantId: string,
  userId: string | null | undefined,
  allowed: boolean
): Promise<void> {
  if (!userId) return;
  await setFlag(sql, userId, tenantId, VIEW_COST_MARGIN_FIELD, !!allowed);
}

export async function clearViewCostMarginOverride(
  sql: FieldSql,
  tenantId: string,
  userId: string | null | undefined
): Promise<void> {
  if (!userId) return;
  await clearFlag(sql, userId, tenantId, VIEW_COST_MARGIN_FIELD);
}

export async function actorCanViewCostMargin(auth: ServiceTenantOk, sql?: ServiceSql): Promise<boolean> {
  try {
    const db = sql || getServiceSql();
    const map = await loadViewCostMarginMap(db, auth.tenantId);
    if (auth.userId && Object.prototype.hasOwnProperty.call(map, auth.userId)) {
      return map[auth.userId];
    }
    const n = await countNonManagerTechnicianRowsAnyStatus(db, auth.userId);
    if (n === "unavailable" || n > 0) return false;
    const linked = await loadLinkedTechnician(db, auth.tenantId, auth.techId);
    if (linked.status === "unavailable") return false;
    if (linked.status === "ok") return resolveViewCostMargin(linked.role, auth.userId, map);
    return resolveViewCostMargin(auth.serviceRole, auth.userId, map);
  } catch {
    if (auth.techId) return false;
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
    const userId = tech.userId;
    out.push({
      ...tech,
      viewCostMargin: resolveViewCostMargin(tech.serviceRole, userId, map),
      viewCostMarginExplicit: !!(userId && Object.prototype.hasOwnProperty.call(map, userId)),
    });
  }
  return out;
}

export async function loadLinkedRoleByUser(
  sql: FieldSql,
  tenantId: string,
  userId: string
): Promise<ServiceRole | null | "unavailable"> {
  try {
    const rows = await sql(
      "SELECT service_role FROM public.service_technicians WHERE tenant_id = $1::uuid AND user_id = $2::uuid AND deleted_at IS NULL AND active LIMIT 1",
      [tenantId, userId]
    );
    if (!rows[0]) return null;
    return parseServiceRole(rows[0].service_role) || "technician";
  } catch {
    return "unavailable";
  }
}

export function requestTouchesViewCostMargin(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const row = body as { viewCostMargin?: unknown; memberships?: unknown };
  if (Object.prototype.hasOwnProperty.call(row, "viewCostMargin")) return true;
  if (!Array.isArray(row.memberships)) return false;
  return membershipsHaveViewCostMargin(row.memberships as { viewCostMargin?: boolean | null }[]);
}

/** User Master flag write: 403 if actor is the target or has a non-manager link in ANY tenant. */
export async function userMasterFlagWriteError(
  sql: FieldSql,
  actorUserId: string,
  targetUserId: string,
  tenantId: string
): Promise<string | null> {
  const self = selfUserWriteError(actorUserId, targetUserId);
  if (self) return self;
  void tenantId;
  const actorLink = await actorTechnicianLinkWrite(sql, actorUserId);
  if (actorLink === "denied") return TECHNICIANS_WRITE_ERROR;
  return null;
}

export function membershipsHaveViewCostMargin(
  items: { viewCostMargin?: boolean | null }[]
): boolean {
  for (let i = 0; i < items.length; i++) {
    if (Object.prototype.hasOwnProperty.call(items[i], "viewCostMargin")) return true;
  }
  return false;
}

export async function saveMembershipViewCostMargins(
  sql: FieldSql,
  actorUserId: string,
  targetUserId: string,
  items: { tenantId: string; viewCostMargin?: boolean | null }[]
): Promise<void> {
  if (!membershipsHaveViewCostMargin(items)) return;
  for (let i = 0; i < items.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(items[i], "viewCostMargin")) continue;
    const tenantId = String(items[i].tenantId || "").trim();
    if (!tenantId) continue;
    const blocked = await userMasterFlagWriteError(sql, actorUserId, targetUserId, tenantId);
    if (blocked) throw clientError(403, blocked);
    try {
      if (items[i].viewCostMargin == null) {
        await clearViewCostMarginOverride(sql, tenantId, targetUserId);
      } else {
        await setViewCostMarginOverride(sql, tenantId, targetUserId, !!items[i].viewCostMargin);
      }
    } catch (e) {
      if (isFieldPermissionsNotProvisioned(e)) {
        throw clientError(503, FIELD_PERMISSIONS_NOT_PROVISIONED);
      }
      throw e;
    }
  }
}

export async function attachMembershipViewCostMargin<
  T extends { id: string; memberships: { tenantId: string; viewCostMargin?: boolean; viewCostMarginExplicit?: boolean }[] },
>(sql: FieldSql, users: T[]): Promise<T[]> {
  let flags: Record<string, Record<string, Record<string, boolean>>> = {};
  try {
    flags = await loadAllFlags(sql);
  } catch {
    flags = {};
  }
  const out: T[] = [];
  for (let i = 0; i < users.length; i++) {
    const user = users[i];
    const memberships = [];
    for (let m = 0; m < user.memberships.length; m++) {
      const row = user.memberships[m];
      const fields = flags[user.id] && flags[user.id][row.tenantId] ? flags[user.id][row.tenantId] : {};
      const explicit = Object.prototype.hasOwnProperty.call(fields, VIEW_COST_MARGIN_FIELD);
      const linked = await loadLinkedRoleByUser(sql, row.tenantId, user.id);
      const role: ServiceRole = linked === "unavailable" || linked === null ? "manager" : linked;
      const failClosed = linked === "unavailable";
      memberships.push({
        ...row,
        viewCostMargin: failClosed ? false : explicit ? fields[VIEW_COST_MARGIN_FIELD] : viewCostMarginRoleDefault(role),
        viewCostMarginExplicit: explicit,
      });
    }
    out.push({ ...user, memberships: memberships });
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
