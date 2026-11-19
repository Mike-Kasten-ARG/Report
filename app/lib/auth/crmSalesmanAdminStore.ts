/**
 * Probe + read/write public.crm_user_salesman for the Master Settings admin UI.
 * Table is LIVE. Never CREATE. Never ALTER nte_*. Does not change book-scope resolvers.
 */

import { getSql } from "../db";
import {
  CRM_USER_ROLES,
  DEFAULT_CRM_USER_ROLE,
  MASTER_SLSMAN_WILDCARD,
  nteCompanyTagForBook,
  normalizeSalesmanKey,
  parseCrmUserRole,
  textKey,
  type CrmUserRole,
} from "./crmRoles";
import { CRM_ROLES_SETUP_PUBLIC, crmRolesSetupError, probeCrmUserSalesman } from "./crmRolesStore";
import {
  CRM_SALESMAN_WRITE_ERROR,
  collectDistinctSlsman,
  crmSalesmanWriteError,
  describeMappingBook,
  mergeAvailableSlsman,
  planEmptyTenantSeed,
  userVisibleOnTenant,
  type CrmSalesmanMapping,
  type InformSlsmanOpt,
  type PlannedMappingRow,
  type SeedPlanResult,
} from "./crmSalesmanAdmin";
import { findActiveTenantById, listActiveTenants, listUsersWithMemberships } from "./users";

function isPermissionError(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

/** Inform codes from the same NTE reads book-scope / filters already use. Never invents codes. */
export async function loadAvailableInformSlsman(companyTag: string): Promise<InformSlsmanOpt[]> {
  const tag = textKey(companyTag).toLowerCase();
  if (!tag) return [];
  const sql = getSql();
  try {
    const soRows = await sql`
      SELECT DISTINCT NULLIF(TRIM(h.slsman), '') as slsman
      FROM public.nte_so_h h
      WHERE NULLIF(TRIM(h.slsman), '') IS NOT NULL
        AND TRIM(h.slsman) <> ${MASTER_SLSMAN_WILDCARD}
        AND LOWER(TRIM(h.tenant_id::text)) = ${tag}
      ORDER BY 1
    `;
    const fromSo = collectDistinctSlsman(soRows);
    if (fromSo.length) return fromSo;
  } catch (e: unknown) {
    if (!isMissingRelation(e) && !isPermissionError(e)) throw e;
  }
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
    return collectDistinctSlsman(invRows);
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

export async function loadTenantCrmSalesmanRows(tenantId: string): Promise<CrmSalesmanMapping[]> {
  const tid = textKey(tenantId);
  if (!tid) return [];
  const ok = await probeCrmUserSalesman();
  if (!ok) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT user_id, slsman, role
      FROM public.crm_user_salesman
      WHERE tenant_id = ${tid}::uuid
      ORDER BY slsman
    `;
    const out: CrmSalesmanMapping[] = [];
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      const userId = textKey(row.user_id);
      const slsman = textKey(row.slsman);
      if (!userId || !slsman) continue;
      out.push({
        userId: userId,
        slsman: slsman,
        role: parseCrmUserRole(row.role, DEFAULT_CRM_USER_ROLE),
      });
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

export async function replaceUserCrmSalesman(opts: {
  userId: string;
  tenantId: string;
  rows: PlannedMappingRow[];
}): Promise<CrmSalesmanMapping[]> {
  const uid = textKey(opts.userId);
  const tid = textKey(opts.tenantId);
  if (!uid || !tid) throw new Error("userId and tenantId are required");
  const ok = await probeCrmUserSalesman();
  if (!ok) throw new Error(crmRolesSetupError());
  const sql = getSql();
  try {
    await sql`
      DELETE FROM public.crm_user_salesman
      WHERE user_id = ${uid}::uuid AND tenant_id = ${tid}::uuid
    `;
    const saved: CrmSalesmanMapping[] = [];
    for (let i = 0; i < opts.rows.length; i++) {
      const row = opts.rows[i];
      await sql`
        INSERT INTO public.crm_user_salesman (user_id, tenant_id, slsman, role)
        VALUES (${uid}::uuid, ${tid}::uuid, ${row.slsman}, ${row.role})
      `;
      saved.push({ userId: uid, slsman: row.slsman, role: row.role });
    }
    return saved;
  } catch (e: unknown) {
    throw new Error(crmSalesmanWriteError(e));
  }
}

export async function deleteCrmSalesmanMapping(opts: {
  userId: string;
  tenantId: string;
  slsman: string;
}): Promise<number> {
  const uid = textKey(opts.userId);
  const tid = textKey(opts.tenantId);
  const slsman = textKey(opts.slsman);
  if (!uid || !tid || !slsman) throw new Error("userId, tenantId, and slsman are required");
  const ok = await probeCrmUserSalesman();
  if (!ok) throw new Error(crmRolesSetupError());
  const sql = getSql();
  try {
    const rows = await sql`
      DELETE FROM public.crm_user_salesman
      WHERE user_id = ${uid}::uuid
        AND tenant_id = ${tid}::uuid
        AND LOWER(TRIM(slsman)) = LOWER(${slsman})
      RETURNING slsman
    `;
    return Array.isArray(rows) ? rows.length : 0;
  } catch (e: unknown) {
    throw new Error(crmSalesmanWriteError(e));
  }
}

export async function seedEmptyTenantCrmSalesman(opts: {
  tenantId: string;
  users: Array<{ id: string; isMaster?: boolean }>;
}): Promise<SeedPlanResult & { inserted: number }> {
  const tid = textKey(opts.tenantId);
  if (!tid) throw new Error("tenantId is required");
  const existing = await loadTenantCrmSalesmanRows(tid);
  const plan = planEmptyTenantSeed({ existingCount: existing.length, users: opts.users });
  if (!plan.seeded) {
    return { seeded: false, rows: [], inserted: 0 };
  }
  const ok = await probeCrmUserSalesman();
  if (!ok) throw new Error(crmRolesSetupError());
  const sql = getSql();
  let inserted = 0;
  try {
    for (let i = 0; i < plan.rows.length; i++) {
      const row = plan.rows[i];
      await sql`
        INSERT INTO public.crm_user_salesman (user_id, tenant_id, slsman, role)
        VALUES (${row.userId}::uuid, ${tid}::uuid, ${row.slsman}, ${row.role})
      `;
      inserted += 1;
    }
  } catch (e: unknown) {
    throw new Error(crmSalesmanWriteError(e));
  }
  return { seeded: true, rows: plan.rows, inserted: inserted };
}

export type CrmSalesmanAdminPayload = {
  tenant: { id: string; name: string; companyTag: string } | null;
  tenants: Array<{ id: string; name: string; companyTag: string }>;
  users: Array<{
    id: string;
    username: string;
    active: boolean;
    isMaster: boolean;
    book: string;
    mappings: CrmSalesmanMapping[];
  }>;
  availableSlsman: InformSlsmanOpt[];
  empty: boolean;
  roles: readonly CrmUserRole[];
  setupError: string | null;
};

export async function loadCrmSalesmanAdmin(tenantId?: string | null): Promise<CrmSalesmanAdminPayload> {
  const tenants = await listActiveTenants();
  const tenantOpts = tenants.map(function (t) {
    return { id: t.id, name: t.name, companyTag: t.company_tag };
  });
  const wanted = textKey(tenantId);
  let tenant = null as { id: string; name: string; companyTag: string } | null;
  if (wanted) {
    const found = await findActiveTenantById(wanted);
    if (found) {
      tenant = { id: found.id, name: found.name, companyTag: found.company_tag };
    }
  } else if (tenantOpts[0]) {
    tenant = tenantOpts[0];
  }
  if (!tenant) {
    return {
      tenant: null,
      tenants: tenantOpts,
      users: [],
      availableSlsman: [],
      empty: true,
      roles: CRM_USER_ROLES,
      setupError: null,
    };
  }
  const ok = await probeCrmUserSalesman();
  const [allUsers, mappings, nteCodes] = await Promise.all([
    listUsersWithMemberships(),
    ok ? loadTenantCrmSalesmanRows(tenant.id) : Promise.resolve([] as CrmSalesmanMapping[]),
    loadAvailableInformSlsman(
      nteCompanyTagForBook({ companyTag: tenant.companyTag, tenantId: tenant.id }) || tenant.companyTag
    ),
  ]);
  const byUser: Record<string, CrmSalesmanMapping[]> = {};
  const assigned: string[] = [];
  for (let i = 0; i < mappings.length; i++) {
    const row = mappings[i];
    if (!byUser[row.userId]) byUser[row.userId] = [];
    byUser[row.userId].push(row);
    assigned.push(row.slsman);
  }
  const nteKeys: string[] = [];
  for (let i = 0; i < nteCodes.length; i++) nteKeys.push(nteCodes[i].slsman);
  const mergedKeys = mergeAvailableSlsman(nteKeys, assigned);
  const available: InformSlsmanOpt[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < nteCodes.length; i++) {
    const opt = nteCodes[i];
    const norm = normalizeSalesmanKey(opt.slsman);
    if (!norm || seen[norm]) continue;
    seen[norm] = true;
    available.push(opt);
  }
  for (let i = 0; i < mergedKeys.length; i++) {
    const code = mergedKeys[i];
    const norm = normalizeSalesmanKey(code);
    if (!norm || seen[norm]) continue;
    seen[norm] = true;
    available.push({ slsman: code, name: "" });
  }
  const users: CrmSalesmanAdminPayload["users"] = [];
  for (let i = 0; i < allUsers.length; i++) {
    const user = allUsers[i];
    if (!userVisibleOnTenant(user, tenant.id)) continue;
    const rows = byUser[user.id] || [];
    users.push({
      id: user.id,
      username: user.username,
      active: user.active,
      isMaster: user.isMaster,
      book: describeMappingBook(rows),
      mappings: rows,
    });
  }
  return {
    tenant: tenant,
    tenants: tenantOpts,
    users: users,
    availableSlsman: available,
    empty: mappings.length === 0,
    roles: CRM_USER_ROLES,
    setupError: ok ? null : CRM_ROLES_SETUP_PUBLIC,
  };
}

export { CRM_SALESMAN_WRITE_ERROR };
