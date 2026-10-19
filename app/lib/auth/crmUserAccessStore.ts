/**
 * Probe + read/write public.crm_user_access on BI DATABASE_URL.
 * App-owned WEB table. Probe first, then CREATE IF NOT EXISTS.
 * Never ALTER nte_*. Do not use CRM_DATABASE_URL.
 */

import { getSql } from "../db";
import { DEMO_CRM_BOOK_ROLE, DEMO_CRM_BOOK_SLSMAN, DEMO_LOGIN_USERNAME } from "./demoLogin";
import {
  CRM_USER_ACCESS_SETUP_ERROR,
  crmUserAccessSetupError,
  planCrmUserAccessBackfill,
  uniqueCrmUserAccessKeys,
  type CrmUserAccessGrant,
  type CrmUserAccessKey,
} from "./crmUserAccess";
import { probeCrmUserSalesman } from "./crmRolesStore";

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

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = str(value).toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

export async function ensureCrmUserAccessSchema(): Promise<boolean> {
  if (ensureState === "ok") return true;
  if (ensureState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.crm_user_access LIMIT 0`;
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
      CREATE TABLE IF NOT EXISTS public.crm_user_access (
        user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
        enabled boolean NOT NULL DEFAULT TRUE,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, tenant_id)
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

export async function loadCrmUserAccessByTenant(
  userId: string,
  tenantIds: string[] | null | undefined
): Promise<Record<string, boolean>> {
  const uid = str(userId);
  const out: Record<string, boolean> = {};
  if (!uid || !Array.isArray(tenantIds) || !tenantIds.length) return out;
  const ids: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < tenantIds.length; i++) {
    const id = str(tenantIds[i]);
    if (!id || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
  }
  if (!ids.length) return out;
  const ok = await ensureCrmUserAccessSchema();
  if (!ok) return out;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT tenant_id, enabled
      FROM public.crm_user_access
      WHERE user_id = ${uid}::uuid
        AND tenant_id::text = ANY(${ids}::text[])
    `;
    if (!Array.isArray(rows)) return out;
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j] as Record<string, unknown>;
      const tenantId = str(row.tenant_id);
      if (!tenantId) continue;
      out[tenantId] = boolish(row.enabled);
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      ensureState = "missing";
      return out;
    }
    throw e;
  }
}

export async function loadCrmUserAccessEnabled(
  userId: string,
  tenantId: string
): Promise<boolean | null> {
  const uid = str(userId);
  const tid = str(tenantId);
  if (!uid || !tid) return null;
  const ok = await ensureCrmUserAccessSchema();
  if (!ok) return null;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT enabled
      FROM public.crm_user_access
      WHERE user_id = ${uid}::uuid AND tenant_id = ${tid}::uuid
      LIMIT 1
    `;
    if (!rows || !rows[0]) return null;
    return boolish((rows[0] as Record<string, unknown>).enabled);
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      ensureState = "missing";
      return null;
    }
    throw e;
  }
}

export async function loadCrmUserAccessForTenant(tenantId: string): Promise<Record<string, boolean>> {
  const tid = str(tenantId);
  const out: Record<string, boolean> = {};
  if (!tid) return out;
  const ok = await ensureCrmUserAccessSchema();
  if (!ok) return out;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT user_id, enabled
      FROM public.crm_user_access
      WHERE tenant_id = ${tid}::uuid
    `;
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      const userId = str(row.user_id);
      if (!userId) continue;
      out[userId] = boolish(row.enabled);
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      ensureState = "missing";
      return out;
    }
    throw e;
  }
}

export async function upsertCrmUserAccess(opts: {
  userId: string;
  tenantId: string;
  enabled: boolean;
}): Promise<CrmUserAccessGrant> {
  const uid = str(opts.userId);
  const tid = str(opts.tenantId);
  if (!uid || !tid) throw new Error("userId and tenantId are required");
  const ok = await ensureCrmUserAccessSchema();
  if (!ok) throw new Error(CRM_USER_ACCESS_SETUP_ERROR);
  const enabled = !!opts.enabled;
  const sql = getSql();
  try {
    await sql`
      INSERT INTO public.crm_user_access (user_id, tenant_id, enabled, updated_at)
      VALUES (${uid}::uuid, ${tid}::uuid, ${enabled}, now())
      ON CONFLICT (user_id, tenant_id) DO UPDATE SET
        enabled = EXCLUDED.enabled,
        updated_at = now()
    `;
    return { userId: uid, tenantId: tid, enabled: enabled };
  } catch (e: unknown) {
    if (isPermissionError(e) || isMissingRelation(e)) {
      ensureState = "missing";
      throw new Error(crmUserAccessSetupError(e));
    }
    throw e;
  }
}

async function loadExistingAccessKeys(): Promise<CrmUserAccessKey[]> {
  const ok = await ensureCrmUserAccessSchema();
  if (!ok) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT user_id, tenant_id
      FROM public.crm_user_access
    `;
    return uniqueCrmUserAccessKeys(
      (Array.isArray(rows) ? rows : []).map(function (row) {
        const rec = row as Record<string, unknown>;
        return { userId: rec.user_id, tenantId: rec.tenant_id };
      })
    );
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

async function loadSalesmanPairs(): Promise<CrmUserAccessKey[]> {
  const ok = await probeCrmUserSalesman();
  if (!ok) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT DISTINCT user_id, tenant_id
      FROM public.crm_user_salesman
    `;
    return uniqueCrmUserAccessKeys(
      (Array.isArray(rows) ? rows : []).map(function (row) {
        const rec = row as Record<string, unknown>;
        return { userId: rec.user_id, tenantId: rec.tenant_id };
      })
    );
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

async function loadDemoPairs(): Promise<CrmUserAccessKey[]> {
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT u.id as user_id, m.tenant_id
      FROM public.users u
      INNER JOIN public.memberships m ON m.user_id = u.id
      WHERE LOWER(TRIM(u.username)) = ${DEMO_LOGIN_USERNAME.toLowerCase()}
         OR u.force_demo IS TRUE
    `;
    return uniqueCrmUserAccessKeys(
      (Array.isArray(rows) ? rows : []).map(function (row) {
        const rec = row as Record<string, unknown>;
        return { userId: rec.user_id, tenantId: rec.tenant_id };
      })
    );
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

async function loadTenantCrmMemberPairs(): Promise<CrmUserAccessKey[]> {
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT m.user_id, m.tenant_id
      FROM public.memberships m
      INNER JOIN public.tenant_product_access p ON p.tenant_id = m.tenant_id
      WHERE p.crm IS TRUE
    `;
    return uniqueCrmUserAccessKeys(
      (Array.isArray(rows) ? rows : []).map(function (row) {
        const rec = row as Record<string, unknown>;
        return { userId: rec.user_id, tenantId: rec.tenant_id };
      })
    );
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

async function insertAccessGrant(row: CrmUserAccessKey): Promise<boolean> {
  const sql = getSql();
  try {
    const written = await sql`
      INSERT INTO public.crm_user_access (user_id, tenant_id, enabled, updated_at)
      VALUES (${row.userId}::uuid, ${row.tenantId}::uuid, TRUE, now())
      ON CONFLICT (user_id, tenant_id) DO NOTHING
      RETURNING user_id
    `;
    return Array.isArray(written) && written.length > 0;
  } catch (e: unknown) {
    if (isPermissionError(e) || isMissingRelation(e)) return false;
    throw e;
  }
}

/** Keep Demo's existing CRM book if the LIVE mapping table is present. Never DELETE. */
async function ensureDemoCrmBook(): Promise<number> {
  const ok = await probeCrmUserSalesman();
  if (!ok) return 0;
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.crm_user_salesman (user_id, tenant_id, slsman, role)
      SELECT u.id, m.tenant_id, ${DEMO_CRM_BOOK_SLSMAN}, ${DEMO_CRM_BOOK_ROLE}
      FROM public.users u
      INNER JOIN public.memberships m ON m.user_id = u.id
      WHERE (
        LOWER(TRIM(u.username)) = ${DEMO_LOGIN_USERNAME.toLowerCase()}
        OR u.force_demo IS TRUE
      )
        AND NOT EXISTS (
          SELECT 1
          FROM public.crm_user_salesman r
          WHERE r.user_id = u.id AND r.tenant_id = m.tenant_id
        )
      RETURNING user_id
    `;
    return Array.isArray(rows) ? rows.length : 0;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return 0;
    throw e;
  }
}

export type CrmUserAccessBackfillResult = {
  inserted: number;
  skippedExisting: number;
  demoBookInserted: number;
};

/**
 * Idempotent, non-destructive backfill. Inserts missing grants only.
 * Existing enabled=false rows stay false. Demo book is INSERT-if-missing.
 */
export async function backfillCrmUserAccess(): Promise<CrmUserAccessBackfillResult> {
  const ok = await ensureCrmUserAccessSchema();
  if (!ok) {
    return { inserted: 0, skippedExisting: 0, demoBookInserted: 0 };
  }
  const [existing, salesmanPairs, demoPairs, tenantCrmPairs] = await Promise.all([
    loadExistingAccessKeys(),
    loadSalesmanPairs(),
    loadDemoPairs(),
    loadTenantCrmMemberPairs(),
  ]);
  const plan = planCrmUserAccessBackfill({
    existing: existing,
    salesmanPairs: salesmanPairs,
    demoPairs: demoPairs,
    tenantCrmPairs: tenantCrmPairs,
  });
  let inserted = 0;
  for (let i = 0; i < plan.insert.length; i++) {
    if (await insertAccessGrant(plan.insert[i])) inserted += 1;
  }
  const demoBookInserted = await ensureDemoCrmBook();
  return {
    inserted: inserted,
    skippedExisting: plan.skippedExisting,
    demoBookInserted: demoBookInserted,
  };
}
