/**
 * BI DATABASE_URL store for CRM territories + account assignments.
 * Probe first, CREATE IF NOT EXISTS only when missing. Never ALTER NTE_*.
 * Book visibility unions these assignments with nte_so_h (crmRolesStore).
 */

import { getSql } from "../db";
import {
  crmAuthenticatedActor,
  salesmanKeysSqlList,
  textKey,
  uniqueSalesmanKeys,
} from "../auth/crmRoles";
import { crmTenantMatchers } from "./accountsModel";
import {
  CRM_ACCOUNT_ASSIGNMENTS_TABLE,
  CRM_ACCOUNT_ASSIGNMENT_HISTORY_TABLE,
  CRM_ASSIGNMENT_SQL,
  CRM_TERRITORIES_TABLE,
  accountsMatchingTerritory,
  buildAssignmentHistoryEntry,
  isAccountReassignment,
  optionalAssignmentText,
  type CrmAccountAssignment,
  type CrmAssignmentHistoryEntry,
  type CrmAssignmentWrite,
  type CrmTerritory,
  type CrmTerritoryMatchTarget,
  type CrmTerritoryWrite,
} from "./assignment";

export const CRM_ASSIGNMENT_SETUP_ERROR =
  "TODO(backend): create public.crm_territories / crm_account_assignments / crm_account_assignment_history as the database owner (see " +
  CRM_ASSIGNMENT_SQL +
  "), then GRANT SELECT/INSERT/UPDATE/DELETE (history INSERT only) to the app role.";

type EnsureState = "unknown" | "ok" | "missing";

let ensureState: EnsureState = "unknown";

function errorText(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && (e as Error).message) {
    return String((e as Error).message);
  }
  return String(e == null ? "" : e);
}

function isPermissionError(e: unknown) {
  const msg = errorText(e).toLowerCase();
  return msg.indexOf("permission denied") >= 0 || msg.indexOf("42501") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = errorText(e).toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function assignmentSetupError(e?: unknown) {
  const msg = errorText(e);
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return CRM_ASSIGNMENT_SETUP_ERROR + (msg ? " " + msg : "");
}

export function resetCrmAssignmentStoreForTests() {
  ensureState = "unknown";
}

function isoStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const raw = optionalAssignmentText(value);
  if (!raw) return "";
  const d = new Date(raw);
  if (!isNaN(d.getTime())) return d.toISOString();
  return raw;
}

function boolValue(value: unknown, fallback = true): boolean {
  if (value === false || value === 0 || value === "false" || value === "0" || value === "f") return false;
  if (value === true || value === 1 || value === "true" || value === "1" || value === "t") return true;
  return fallback;
}

function mapTerritory(row: Record<string, unknown> | null | undefined): CrmTerritory | null {
  if (!row) return null;
  const id = optionalAssignmentText(row.id);
  const tenantId = optionalAssignmentText(row.tenant_id != null ? row.tenant_id : row.tenantId);
  const name = optionalAssignmentText(row.name);
  const slsman = optionalAssignmentText(row.slsman);
  if (!id || !tenantId || !name || !slsman) return null;
  return {
    id: id,
    tenantId: tenantId,
    name: name,
    slsman: slsman,
    geo: optionalAssignmentText(row.geo),
    branch: optionalAssignmentText(row.branch),
    customerType: optionalAssignmentText(row.customer_type != null ? row.customer_type : row.customerType),
    active: boolValue(row.active, true),
    createdAt: isoStamp(row.created_at != null ? row.created_at : row.createdAt),
    updatedAt: isoStamp(row.updated_at != null ? row.updated_at : row.updatedAt),
    createdBy: optionalAssignmentText(row.created_by != null ? row.created_by : row.createdBy),
  };
}

function mapAssignment(row: Record<string, unknown> | null | undefined): CrmAccountAssignment | null {
  if (!row) return null;
  const id = optionalAssignmentText(row.id);
  const tenantId = optionalAssignmentText(row.tenant_id != null ? row.tenant_id : row.tenantId);
  const customerNum = optionalAssignmentText(row.customer_num != null ? row.customer_num : row.customerNum);
  const slsman = optionalAssignmentText(row.slsman);
  if (!id || !tenantId || !customerNum || !slsman) return null;
  return {
    id: id,
    tenantId: tenantId,
    customerNum: customerNum,
    slsman: slsman,
    territoryId: optionalAssignmentText(row.territory_id != null ? row.territory_id : row.territoryId),
    assignedByUserId: optionalAssignmentText(
      row.assigned_by_user_id != null ? row.assigned_by_user_id : row.assignedByUserId
    ),
    assignedByLabel: optionalAssignmentText(
      row.assigned_by_label != null ? row.assigned_by_label : row.assignedByLabel
    ),
    assignedAt: isoStamp(row.assigned_at != null ? row.assigned_at : row.assignedAt),
    reason: optionalAssignmentText(row.reason),
  };
}

function mapHistory(row: Record<string, unknown> | null | undefined): CrmAssignmentHistoryEntry | null {
  if (!row) return null;
  const mapped = buildAssignmentHistoryEntry({
    id: optionalAssignmentText(row.id),
    tenantId: optionalAssignmentText(row.tenant_id != null ? row.tenant_id : row.tenantId),
    customerNum: optionalAssignmentText(row.customer_num != null ? row.customer_num : row.customerNum),
    fromSlsman: optionalAssignmentText(row.from_slsman != null ? row.from_slsman : row.fromSlsman),
    toSlsman: optionalAssignmentText(row.to_slsman != null ? row.to_slsman : row.toSlsman),
    fromTerritoryId: optionalAssignmentText(
      row.from_territory_id != null ? row.from_territory_id : row.fromTerritoryId
    ),
    toTerritoryId: optionalAssignmentText(row.to_territory_id != null ? row.to_territory_id : row.toTerritoryId),
    actorUserId: optionalAssignmentText(row.actor_user_id != null ? row.actor_user_id : row.actorUserId),
    actorLabel: optionalAssignmentText(row.actor_label != null ? row.actor_label : row.actorLabel),
    assignedAt: isoStamp(row.assigned_at != null ? row.assigned_at : row.assignedAt),
    reason: optionalAssignmentText(row.reason),
  });
  if (!mapped.customerNum || !mapped.toSlsman) return null;
  return mapped;
}

export async function ensureCrmAssignmentSchema(): Promise<boolean> {
  if (ensureState === "ok") return true;
  if (ensureState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.crm_territories LIMIT 0`;
    await sql`SELECT 1 FROM public.crm_account_assignments LIMIT 0`;
    await sql`SELECT 1 FROM public.crm_account_assignment_history LIMIT 0`;
    ensureState = "ok";
    return true;
  } catch (probeErr: unknown) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      ensureState = "missing";
      return false;
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.crm_territories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id text NOT NULL,
        name text NOT NULL,
        slsman text NOT NULL,
        geo text,
        branch text,
        customer_type text,
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        created_by text
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS public.crm_account_assignments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id text NOT NULL,
        customer_num text NOT NULL,
        slsman text NOT NULL,
        territory_id uuid,
        assigned_by_user_id text,
        assigned_by_label text,
        assigned_at timestamptz NOT NULL DEFAULT now(),
        reason text,
        UNIQUE (tenant_id, customer_num)
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS public.crm_account_assignment_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id text NOT NULL,
        customer_num text NOT NULL,
        from_slsman text,
        to_slsman text NOT NULL,
        from_territory_id uuid,
        to_territory_id uuid,
        actor_user_id text,
        actor_label text,
        assigned_at timestamptz NOT NULL DEFAULT now(),
        reason text
      )
    `;
    ensureState = "ok";
    return true;
  } catch (e: unknown) {
    if (isPermissionError(e)) {
      ensureState = "missing";
      return false;
    }
    throw e;
  }
}

function tenantMatchers(tenantId: string, companyTag?: string | null): string[] {
  const out = crmTenantMatchers(tenantId);
  const tag = textKey(companyTag).toLowerCase();
  if (tag && out.indexOf(tag) < 0) out.push(tag);
  return uniqueSalesmanKeys(out);
}

export async function loadAssignedCustomerNums(opts: {
  salesmanKeys: string[];
  tenantId: string;
  companyTag?: string | null;
}): Promise<string[]> {
  const keys = uniqueSalesmanKeys(opts.salesmanKeys);
  const list = salesmanKeysSqlList(keys);
  if (list == null || !keys.length) return [];
  const ok = await ensureCrmAssignmentSchema().catch(function () {
    return false;
  });
  if (!ok) return [];
  const matchers = tenantMatchers(opts.tenantId, opts.companyTag);
  if (!matchers.length) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT DISTINCT NULLIF(TRIM(a.customer_num), '') AS customer_num
      FROM public.crm_account_assignments a
      WHERE NULLIF(TRIM(a.customer_num), '') IS NOT NULL
        AND LOWER(TRIM(a.tenant_id)) IN (
          SELECT LOWER(TRIM(x))
          FROM unnest(string_to_array(${matchers.join("\u001f")}::text, chr(31))) AS x
          WHERE NULLIF(TRIM(x), '') IS NOT NULL
        )
        AND LOWER(TRIM(a.slsman)) IN (
          SELECT LOWER(TRIM(x))
          FROM unnest(string_to_array(${list}::text, chr(31))) AS x
          WHERE NULLIF(TRIM(x), '') IS NOT NULL
        )
    `;
    const out: string[] = [];
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const num = optionalAssignmentText((rows[i] as Record<string, unknown>).customer_num);
      if (num) out.push(num);
    }
    return uniqueSalesmanKeys(out);
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

export async function listCrmTerritories(opts: {
  tenantId: string;
  slsman?: string | null;
  activeOnly?: boolean;
}): Promise<CrmTerritory[]> {
  const tenant = textKey(opts.tenantId);
  if (!tenant) return [];
  const ok = await ensureCrmAssignmentSchema();
  if (!ok) throw new Error(assignmentSetupError());
  const sql = getSql();
  const slsman = optionalAssignmentText(opts.slsman);
  const rows = slsman
    ? await sql`
        SELECT id, tenant_id, name, slsman, geo, branch, customer_type, active, created_at, updated_at, created_by
        FROM public.crm_territories
        WHERE tenant_id = ${tenant}
          AND LOWER(TRIM(slsman)) = ${slsman.toLowerCase()}
        ORDER BY name ASC, slsman ASC
      `
    : await sql`
        SELECT id, tenant_id, name, slsman, geo, branch, customer_type, active, created_at, updated_at, created_by
        FROM public.crm_territories
        WHERE tenant_id = ${tenant}
        ORDER BY name ASC, slsman ASC
      `;
  const out: CrmTerritory[] = [];
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapTerritory(rows[i] as Record<string, unknown>);
    if (!mapped) continue;
    if (opts.activeOnly && !mapped.active) continue;
    out.push(mapped);
  }
  return out;
}

export async function getCrmTerritory(opts: { tenantId: string; id: string }): Promise<CrmTerritory | null> {
  const tenant = textKey(opts.tenantId);
  const id = textKey(opts.id);
  if (!tenant || !id) return null;
  const ok = await ensureCrmAssignmentSchema();
  if (!ok) throw new Error(assignmentSetupError());
  const sql = getSql();
  const rows = await sql`
    SELECT id, tenant_id, name, slsman, geo, branch, customer_type, active, created_at, updated_at, created_by
    FROM public.crm_territories
    WHERE tenant_id = ${tenant} AND id = ${id}::uuid
    LIMIT 1
  `;
  if (!Array.isArray(rows) || !rows.length) return null;
  return mapTerritory(rows[0] as Record<string, unknown>);
}

export async function createCrmTerritory(opts: {
  tenantId: string;
  write: CrmTerritoryWrite;
  actorId?: string | null;
  actorLabel?: string | null;
}): Promise<CrmTerritory> {
  const tenant = textKey(opts.tenantId);
  if (!tenant) throw new Error("tenant is required");
  const ok = await ensureCrmAssignmentSchema();
  if (!ok) throw new Error(assignmentSetupError());
  const actor = crmAuthenticatedActor({ userId: opts.actorId, username: opts.actorLabel });
  const sql = getSql();
  const rows = await sql`
    INSERT INTO public.crm_territories (
      tenant_id, name, slsman, geo, branch, customer_type, active, created_by
    ) VALUES (
      ${tenant},
      ${opts.write.name},
      ${opts.write.slsman},
      ${opts.write.geo || null},
      ${opts.write.branch || null},
      ${opts.write.customerType || null},
      ${opts.write.active !== false},
      ${actor.actorLabel || actor.actorId || null}
    )
    RETURNING id, tenant_id, name, slsman, geo, branch, customer_type, active, created_at, updated_at, created_by
  `;
  const mapped = Array.isArray(rows) ? mapTerritory(rows[0] as Record<string, unknown>) : null;
  if (!mapped) throw new Error("Failed to create territory");
  return mapped;
}

export async function updateCrmTerritory(opts: {
  tenantId: string;
  id: string;
  patch: Partial<CrmTerritoryWrite>;
}): Promise<CrmTerritory | null> {
  const current = await getCrmTerritory({ tenantId: opts.tenantId, id: opts.id });
  if (!current) return null;
  const next: CrmTerritoryWrite = {
    name: opts.patch.name != null ? opts.patch.name : current.name,
    slsman: opts.patch.slsman != null ? opts.patch.slsman : current.slsman,
    geo: Object.prototype.hasOwnProperty.call(opts.patch, "geo") ? opts.patch.geo || "" : current.geo,
    branch: Object.prototype.hasOwnProperty.call(opts.patch, "branch") ? opts.patch.branch || "" : current.branch,
    customerType: Object.prototype.hasOwnProperty.call(opts.patch, "customerType")
      ? opts.patch.customerType || ""
      : current.customerType,
    active: opts.patch.active != null ? opts.patch.active : current.active,
  };
  const sql = getSql();
  const rows = await sql`
    UPDATE public.crm_territories
    SET name = ${next.name},
        slsman = ${next.slsman},
        geo = ${next.geo || null},
        branch = ${next.branch || null},
        customer_type = ${next.customerType || null},
        active = ${next.active !== false},
        updated_at = now()
    WHERE tenant_id = ${current.tenantId} AND id = ${current.id}::uuid
    RETURNING id, tenant_id, name, slsman, geo, branch, customer_type, active, created_at, updated_at, created_by
  `;
  if (!Array.isArray(rows) || !rows.length) return null;
  return mapTerritory(rows[0] as Record<string, unknown>);
}

export async function getCrmAccountAssignment(opts: {
  tenantId: string;
  customerNum: string;
}): Promise<CrmAccountAssignment | null> {
  const tenant = textKey(opts.tenantId);
  const customerNum = textKey(opts.customerNum);
  if (!tenant || !customerNum) return null;
  const ok = await ensureCrmAssignmentSchema().catch(function () {
    return false;
  });
  if (!ok) return null;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, customer_num, slsman, territory_id,
             assigned_by_user_id, assigned_by_label, assigned_at, reason
      FROM public.crm_account_assignments
      WHERE tenant_id = ${tenant}
        AND LOWER(TRIM(customer_num)) = ${customerNum.toLowerCase()}
      LIMIT 1
    `;
    if (!Array.isArray(rows) || !rows.length) return null;
    return mapAssignment(rows[0] as Record<string, unknown>);
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return null;
    throw e;
  }
}

export async function listCrmAccountAssignments(opts: {
  tenantId: string;
  slsman?: string | null;
  customerNum?: string | null;
  territoryId?: string | null;
}): Promise<CrmAccountAssignment[]> {
  const tenant = textKey(opts.tenantId);
  if (!tenant) return [];
  const ok = await ensureCrmAssignmentSchema();
  if (!ok) throw new Error(assignmentSetupError());
  const sql = getSql();
  const slsman = optionalAssignmentText(opts.slsman);
  const customerNum = optionalAssignmentText(opts.customerNum);
  const territoryId = optionalAssignmentText(opts.territoryId);
  const rows = await sql`
    SELECT id, tenant_id, customer_num, slsman, territory_id,
           assigned_by_user_id, assigned_by_label, assigned_at, reason
    FROM public.crm_account_assignments
    WHERE tenant_id = ${tenant}
      AND (${slsman || null}::text IS NULL OR LOWER(TRIM(slsman)) = ${slsman ? slsman.toLowerCase() : null})
      AND (${customerNum || null}::text IS NULL OR LOWER(TRIM(customer_num)) = ${
        customerNum ? customerNum.toLowerCase() : null
      })
      AND (${territoryId || null}::text IS NULL OR territory_id::text = ${territoryId || null})
    ORDER BY assigned_at DESC, customer_num ASC
  `;
  const out: CrmAccountAssignment[] = [];
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapAssignment(rows[i] as Record<string, unknown>);
    if (mapped) out.push(mapped);
  }
  return out;
}

async function insertAssignmentHistory(opts: {
  tenantId: string;
  customerNum: string;
  fromSlsman: string;
  toSlsman: string;
  fromTerritoryId: string;
  toTerritoryId: string;
  actorUserId: string;
  actorLabel: string;
  reason: string;
}): Promise<CrmAssignmentHistoryEntry | null> {
  const sql = getSql();
  const rows = await sql`
    INSERT INTO public.crm_account_assignment_history (
      tenant_id, customer_num, from_slsman, to_slsman, from_territory_id, to_territory_id,
      actor_user_id, actor_label, reason
    ) VALUES (
      ${opts.tenantId},
      ${opts.customerNum},
      ${opts.fromSlsman || null},
      ${opts.toSlsman},
      ${opts.fromTerritoryId || null},
      ${opts.toTerritoryId || null},
      ${opts.actorUserId || null},
      ${opts.actorLabel || null},
      ${opts.reason || null}
    )
    RETURNING id, tenant_id, customer_num, from_slsman, to_slsman, from_territory_id, to_territory_id,
              actor_user_id, actor_label, assigned_at, reason
  `;
  if (!Array.isArray(rows) || !rows.length) return null;
  return mapHistory(rows[0] as Record<string, unknown>);
}

export async function assignCrmAccount(opts: {
  tenantId: string;
  write: CrmAssignmentWrite;
  actorId?: string | null;
  actorLabel?: string | null;
}): Promise<{ assignment: CrmAccountAssignment; history: CrmAssignmentHistoryEntry | null; changed: boolean }> {
  const tenant = textKey(opts.tenantId);
  if (!tenant) throw new Error("tenant is required");
  const ok = await ensureCrmAssignmentSchema();
  if (!ok) throw new Error(assignmentSetupError());
  const actor = crmAuthenticatedActor({ userId: opts.actorId, username: opts.actorLabel });
  const current = await getCrmAccountAssignment({ tenantId: tenant, customerNum: opts.write.customerNum });
  const fromSlsman = current ? current.slsman : "";
  const fromTerritoryId = current ? current.territoryId : "";
  const toSlsman = opts.write.slsman;
  const toTerritoryId = opts.write.territoryId || "";
  const slsmanChanged = isAccountReassignment(fromSlsman, toSlsman);
  const territoryChanged = optionalAssignmentText(fromTerritoryId).toLowerCase() !== toTerritoryId.toLowerCase();
  const changed = !current || slsmanChanged || territoryChanged;
  const sql = getSql();
  const rows = await sql`
    INSERT INTO public.crm_account_assignments (
      tenant_id, customer_num, slsman, territory_id, assigned_by_user_id, assigned_by_label, reason
    ) VALUES (
      ${tenant},
      ${opts.write.customerNum},
      ${toSlsman},
      ${toTerritoryId || null},
      ${actor.actorId || null},
      ${actor.actorLabel || null},
      ${opts.write.reason || null}
    )
    ON CONFLICT (tenant_id, customer_num) DO UPDATE SET
      slsman = EXCLUDED.slsman,
      territory_id = EXCLUDED.territory_id,
      assigned_by_user_id = EXCLUDED.assigned_by_user_id,
      assigned_by_label = EXCLUDED.assigned_by_label,
      assigned_at = now(),
      reason = EXCLUDED.reason
    RETURNING id, tenant_id, customer_num, slsman, territory_id,
              assigned_by_user_id, assigned_by_label, assigned_at, reason
  `;
  const assignment = Array.isArray(rows) ? mapAssignment(rows[0] as Record<string, unknown>) : null;
  if (!assignment) throw new Error("Failed to assign account");
  let history: CrmAssignmentHistoryEntry | null = null;
  if (changed && slsmanChanged) {
    history = await insertAssignmentHistory({
      tenantId: tenant,
      customerNum: assignment.customerNum,
      fromSlsman: fromSlsman,
      toSlsman: toSlsman,
      fromTerritoryId: fromTerritoryId,
      toTerritoryId: toTerritoryId,
      actorUserId: actor.actorId,
      actorLabel: actor.actorLabel,
      reason: opts.write.reason || "",
    });
  }
  return { assignment: assignment, history: history, changed: changed };
}

export async function listCrmAssignmentHistory(opts: {
  tenantId: string;
  customerNum?: string | null;
  limit?: number;
}): Promise<CrmAssignmentHistoryEntry[]> {
  const tenant = textKey(opts.tenantId);
  if (!tenant) return [];
  const ok = await ensureCrmAssignmentSchema();
  if (!ok) throw new Error(assignmentSetupError());
  const sql = getSql();
  const customerNum = optionalAssignmentText(opts.customerNum);
  const limit = Math.max(1, Math.min(Number(opts.limit) || 100, 200));
  const rows = await sql`
    SELECT id, tenant_id, customer_num, from_slsman, to_slsman, from_territory_id, to_territory_id,
           actor_user_id, actor_label, assigned_at, reason
    FROM public.crm_account_assignment_history
    WHERE tenant_id = ${tenant}
      AND (${customerNum || null}::text IS NULL OR LOWER(TRIM(customer_num)) = ${
        customerNum ? customerNum.toLowerCase() : null
      })
    ORDER BY assigned_at DESC
    LIMIT ${limit}
  `;
  const out: CrmAssignmentHistoryEntry[] = [];
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapHistory(rows[i] as Record<string, unknown>);
    if (mapped) out.push(mapped);
  }
  return out;
}

export async function applyCrmTerritory(opts: {
  tenantId: string;
  territory: CrmTerritory;
  customerNums?: string[];
  accounts?: CrmTerritoryMatchTarget[];
  reason?: string | null;
  actorId?: string | null;
  actorLabel?: string | null;
}): Promise<{
  assigned: CrmAccountAssignment[];
  history: CrmAssignmentHistoryEntry[];
  matched: number;
  skipped: number;
}> {
  const provided = Array.isArray(opts.accounts) ? opts.accounts : [];
  const explicit = uniqueSalesmanKeys(opts.customerNums || []);
  const matchedAccounts = provided.length ? accountsMatchingTerritory(opts.territory, provided) : [];
  const nums: string[] = [];
  const seen: Record<string, boolean> = {};
  function pushNum(value: string) {
    const key = value.toLowerCase();
    if (!key || seen[key]) return;
    seen[key] = true;
    nums.push(value);
  }
  for (let i = 0; i < matchedAccounts.length; i++) pushNum(matchedAccounts[i].customerNum);
  for (let i = 0; i < explicit.length; i++) pushNum(explicit[i]);
  const assigned: CrmAccountAssignment[] = [];
  const history: CrmAssignmentHistoryEntry[] = [];
  let skipped = 0;
  for (let i = 0; i < nums.length; i++) {
    const result = await assignCrmAccount({
      tenantId: opts.tenantId,
      write: {
        customerNum: nums[i],
        slsman: opts.territory.slsman,
        territoryId: opts.territory.id,
        reason: opts.reason || "territory apply " + opts.territory.name,
      },
      actorId: opts.actorId,
      actorLabel: opts.actorLabel,
    });
    assigned.push(result.assignment);
    if (result.history) history.push(result.history);
    if (!result.changed) skipped += 1;
  }
  return { assigned: assigned, history: history, matched: nums.length, skipped: skipped };
}

export const CRM_ASSIGNMENT_TABLES = [
  CRM_TERRITORIES_TABLE,
  CRM_ACCOUNT_ASSIGNMENTS_TABLE,
  CRM_ACCOUNT_ASSIGNMENT_HISTORY_TABLE,
];
