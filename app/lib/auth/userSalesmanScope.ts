/**
 * Probe + read/write public.user_salesman_scope.
 * Never ALTER nte_*. Codes are validated against nte_invoice_h.slsman ∪ nte_so_h.slsman.
 */

import { getSql } from "../db";
import { MASTER_SLSMAN_WILDCARD, textKey } from "./crmRoles";
import {
  DEFAULT_TENANT_USER_TYPE,
  mapLegacyToUserType,
  parseTenantUserType,
  type TenantUserType,
} from "./userTypes";
import { uniqueSlsmanCodes, validateAssignedSalesmanCodes } from "./salesmanFilter";

export const USER_SALESMAN_SCOPE_SETUP_ERROR =
  "TODO(backend): create public.user_salesman_scope as the database owner (see app/lib/auth/userSalesmanScope.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

export type UserSalesmanScopeRow = {
  userId: string;
  tenantId: string;
  userType: TenantUserType;
  slsmanCodes: string[];
};

export type InformCodeOpt = {
  slsman: string;
  name: string;
};

type EnsureState = "unknown" | "ok" | "missing";

let ensureState: EnsureState = "unknown";

function isPermissionError(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function codesFromRow(value: unknown): string[] {
  if (Array.isArray(value)) return uniqueSlsmanCodes(value);
  if (typeof value === "string") {
    const raw = value.trim();
    if (raw.startsWith("{") && raw.endsWith("}")) {
      return uniqueSlsmanCodes(
        raw
          .slice(1, -1)
          .split(",")
          .map(function (part) {
            return part.replace(/^"|"$/g, "").trim();
          })
      );
    }
    return uniqueSlsmanCodes(raw.split(","));
  }
  return [];
}

export function userSalesmanScopeSetupError(e?: unknown) {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return USER_SALESMAN_SCOPE_SETUP_ERROR + (msg ? " " + msg : "");
}

export async function ensureUserSalesmanScopeSchema(): Promise<boolean> {
  if (ensureState === "ok") return true;
  if (ensureState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.user_salesman_scope LIMIT 0`;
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
      CREATE TABLE IF NOT EXISTS public.user_salesman_scope (
        user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
        user_type text NOT NULL CHECK (user_type IN ('tenant_admin', 'salesman')),
        slsman_codes text[] NOT NULL DEFAULT '{}',
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, tenant_id)
      )
    `;
    ensureState = "ok";
    return true;
  } catch (createErr: unknown) {
    if (isPermissionError(createErr) || isMissingRelation(createErr)) {
      ensureState = "missing";
      return false;
    }
    throw createErr;
  }
}

function collectDistinctCodes(rows: unknown): InformCodeOpt[] {
  const out: InformCodeOpt[] = [];
  const seen: Record<string, boolean> = {};
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const slsman = textKey(row.slsman || row.value);
    const key = slsman.toLowerCase();
    if (!slsman || slsman === MASTER_SLSMAN_WILDCARD || seen[key]) continue;
    seen[key] = true;
    out.push({ slsman: slsman, name: textKey(row.name || row.label) });
  }
  return out;
}

/** Distinct Inform codes for the tenant. Invoice header first; SO header fills gaps. */
export async function loadAvailableSalesmanCodes(companyTag: string): Promise<InformCodeOpt[]> {
  const tag = textKey(companyTag).toLowerCase();
  if (!tag) return [];
  const sql = getSql();
  let fromInv: InformCodeOpt[] = [];
  try {
    const invRows = await sql`
      SELECT DISTINCT NULLIF(TRIM(h.slsman), '') as slsman,
        NULLIF(TRIM(h.slmn_name_full), '') as name
      FROM public.nte_invoice_h h
      WHERE NULLIF(TRIM(h.slsman), '') IS NOT NULL
        AND TRIM(h.slsman) <> ${MASTER_SLSMAN_WILDCARD}
        AND LOWER(TRIM(h.tenant_id::text)) = ${tag}
      ORDER BY 1
    `;
    fromInv = collectDistinctCodes(invRows);
  } catch (e: unknown) {
    if (!isMissingRelation(e) && !isPermissionError(e)) throw e;
  }
  try {
    const soRows = await sql`
      SELECT DISTINCT NULLIF(TRIM(h.slsman), '') as slsman
      FROM public.nte_so_h h
      WHERE NULLIF(TRIM(h.slsman), '') IS NOT NULL
        AND TRIM(h.slsman) <> ${MASTER_SLSMAN_WILDCARD}
        AND LOWER(TRIM(h.tenant_id::text)) = ${tag}
      ORDER BY 1
    `;
    const fromSo = collectDistinctCodes(soRows);
    const seen: Record<string, boolean> = {};
    const out: InformCodeOpt[] = [];
    for (let i = 0; i < fromInv.length; i++) {
      seen[fromInv[i].slsman.toLowerCase()] = true;
      out.push(fromInv[i]);
    }
    for (let i = 0; i < fromSo.length; i++) {
      const key = fromSo[i].slsman.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      out.push(fromSo[i]);
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return fromInv;
    throw e;
  }
}

function mapScopeRow(row: Record<string, unknown> | null | undefined): UserSalesmanScopeRow | null {
  if (!row) return null;
  const userId = str(row.user_id || row.userId);
  const tenantId = str(row.tenant_id || row.tenantId);
  if (!userId || !tenantId) return null;
  const userType = parseTenantUserType(row.user_type || row.userType);
  return {
    userId: userId,
    tenantId: tenantId,
    userType: userType,
    slsmanCodes: userType === "salesman" ? codesFromRow(row.slsman_codes || row.slsmanCodes) : [],
  };
}

export async function loadUserSalesmanScope(
  userId: string,
  tenantId: string
): Promise<UserSalesmanScopeRow | null> {
  const uid = str(userId);
  const tid = str(tenantId);
  if (!uid || !tid) return null;
  const ok = await ensureUserSalesmanScopeSchema();
  if (!ok) return null;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT user_id, tenant_id, user_type, slsman_codes
      FROM public.user_salesman_scope
      WHERE user_id = ${uid}::uuid AND tenant_id = ${tid}::uuid
      LIMIT 1
    `;
    return mapScopeRow((rows && rows[0]) as Record<string, unknown>);
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return null;
    throw e;
  }
}

export async function loadUserSalesmanScopes(userId: string): Promise<UserSalesmanScopeRow[]> {
  const uid = str(userId);
  if (!uid) return [];
  const ok = await ensureUserSalesmanScopeSchema();
  if (!ok) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT user_id, tenant_id, user_type, slsman_codes
      FROM public.user_salesman_scope
      WHERE user_id = ${uid}::uuid
    `;
    const out: UserSalesmanScopeRow[] = [];
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const row = mapScopeRow(rows[i] as Record<string, unknown>);
      if (row) out.push(row);
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

export async function loadAllUserSalesmanScopes(): Promise<UserSalesmanScopeRow[]> {
  const ok = await ensureUserSalesmanScopeSchema();
  if (!ok) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT user_id, tenant_id, user_type, slsman_codes
      FROM public.user_salesman_scope
    `;
    const out: UserSalesmanScopeRow[] = [];
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const row = mapScopeRow(rows[i] as Record<string, unknown>);
      if (row) out.push(row);
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

export async function saveUserSalesmanScope(opts: {
  userId: string;
  tenantId: string;
  userType: unknown;
  slsmanCodes?: unknown;
  availableCodes?: Array<string | InformCodeOpt>;
}): Promise<UserSalesmanScopeRow> {
  const uid = str(opts.userId);
  const tid = str(opts.tenantId);
  if (!uid || !tid) throw new Error("userId and tenantId are required");
  const userType = parseTenantUserType(opts.userType);
  let codes: string[] = [];
  if (userType === "salesman") {
    const available = opts.availableCodes || [];
    const checked = validateAssignedSalesmanCodes(opts.slsmanCodes, available);
    if (!checked.ok) throw new Error(checked.error);
    if (!checked.codes.length) {
      throw new Error("Salesman users need at least one Inform slsman from nte_invoice_h / nte_so_h.");
    }
    codes = checked.codes;
  }
  const ok = await ensureUserSalesmanScopeSchema();
  if (!ok) throw new Error(USER_SALESMAN_SCOPE_SETUP_ERROR);
  const sql = getSql();
  await sql`
    INSERT INTO public.user_salesman_scope (user_id, tenant_id, user_type, slsman_codes, updated_at)
    VALUES (${uid}::uuid, ${tid}::uuid, ${userType}, ${codes}, now())
    ON CONFLICT (user_id, tenant_id)
    DO UPDATE SET user_type = EXCLUDED.user_type, slsman_codes = EXCLUDED.slsman_codes, updated_at = now()
  `;
  return {
    userId: uid,
    tenantId: tid,
    userType: userType,
    slsmanCodes: codes,
  };
}

export async function deleteUserSalesmanScopesNotIn(userId: string, tenantIds: string[]) {
  const uid = str(userId);
  if (!uid) return;
  const ok = await ensureUserSalesmanScopeSchema();
  if (!ok) return;
  const sql = getSql();
  const keep = tenantIds.filter(Boolean);
  if (!keep.length) {
    await sql`DELETE FROM public.user_salesman_scope WHERE user_id = ${uid}::uuid`;
    return;
  }
  await sql`
    DELETE FROM public.user_salesman_scope
    WHERE user_id = ${uid}::uuid
      AND NOT (tenant_id = ANY(${keep}::uuid[]))
  `;
}

export async function migrateUserSalesmanScopeIfMissing(opts: {
  userId: string;
  tenantId: string;
  isMaster?: boolean;
  forceDemo?: boolean;
  username?: string;
  membershipRole?: string | null;
  crmRole?: string | null;
  crmSlsmanCodes?: string[] | null;
}): Promise<UserSalesmanScopeRow> {
  const existing = await loadUserSalesmanScope(opts.userId, opts.tenantId);
  if (existing) return existing;
  const mapped = mapLegacyToUserType({
    isMaster: opts.isMaster,
    forceDemo: opts.forceDemo,
    username: opts.username,
    membershipRole: opts.membershipRole,
    crmRole: opts.crmRole,
    crmSlsmanCodes: opts.crmSlsmanCodes,
  });
  const ok = await ensureUserSalesmanScopeSchema();
  if (!ok) {
    return {
      userId: str(opts.userId),
      tenantId: str(opts.tenantId),
      userType: mapped.userType,
      slsmanCodes: mapped.slsmanCodes,
    };
  }
  try {
    return await saveUserSalesmanScope({
      userId: opts.userId,
      tenantId: opts.tenantId,
      userType: mapped.userType,
      slsmanCodes: mapped.slsmanCodes,
      availableCodes: mapped.slsmanCodes,
    });
  } catch {
    return {
      userId: str(opts.userId),
      tenantId: str(opts.tenantId),
      userType: mapped.userType,
      slsmanCodes: mapped.userType === "salesman" ? mapped.slsmanCodes : [],
    };
  }
}

export function defaultScopeRow(userId: string, tenantId: string): UserSalesmanScopeRow {
  return {
    userId: userId,
    tenantId: tenantId,
    userType: DEFAULT_TENANT_USER_TYPE,
    slsmanCodes: [],
  };
}

async function loadCrmHints(
  userId: string,
  tenantId: string
): Promise<{ crmRole: string | null; crmSlsmanCodes: string[] }> {
  const uid = str(userId);
  const tid = str(tenantId);
  if (!uid || !tid) return { crmRole: null, crmSlsmanCodes: [] };
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT slsman, role
      FROM public.crm_user_salesman
      WHERE user_id = ${uid}::uuid AND tenant_id = ${tid}::uuid
    `;
    const codes: string[] = [];
    let role: string | null = null;
    if (Array.isArray(rows)) {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i] as Record<string, unknown>;
        const slsman = textKey(row.slsman);
        if (slsman && slsman !== MASTER_SLSMAN_WILDCARD) codes.push(slsman);
        if (!role) role = textKey(row.role) || null;
      }
    }
    return { crmRole: role, crmSlsmanCodes: uniqueSlsmanCodes(codes) };
  } catch {
    return { crmRole: null, crmSlsmanCodes: [] };
  }
}

/** JWT / session snapshot for the active tenant. Master + Demo stay unrestricted. */
export async function resolveSessionSalesmanScope(opts: {
  userId: string;
  tenantId: string | null;
  isMaster: boolean;
  forceDemo: boolean;
  username: string;
  membershipRole?: string | null;
}): Promise<{ userType: TenantUserType; slsmanCodes: string[] }> {
  const tenantId = str(opts.tenantId);
  if (opts.isMaster || opts.forceDemo || !tenantId) {
    return { userType: DEFAULT_TENANT_USER_TYPE, slsmanCodes: [] };
  }
  const existing = await loadUserSalesmanScope(opts.userId, tenantId);
  if (existing) {
    return { userType: existing.userType, slsmanCodes: existing.slsmanCodes };
  }
  const crm = await loadCrmHints(opts.userId, tenantId);
  const migrated = await migrateUserSalesmanScopeIfMissing({
    userId: opts.userId,
    tenantId: tenantId,
    isMaster: opts.isMaster,
    forceDemo: opts.forceDemo,
    username: opts.username,
    membershipRole: opts.membershipRole,
    crmRole: crm.crmRole,
    crmSlsmanCodes: crm.crmSlsmanCodes,
  });
  return { userType: migrated.userType, slsmanCodes: migrated.slsmanCodes };
}
