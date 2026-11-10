import { getSql } from "../db";
import { normalizeCompanyTag } from "./tenantMaster";
import {
  DEFAULT_TENANT_PRODUCT_FLAGS,
  flagsToProductIds,
  type ProductAccessId,
  type TenantProductFlags,
} from "./productAccess";

export const PRODUCT_ACCESS_SETUP_ERROR =
  "TODO(backend): create public.tenant_product_access as the database owner (see app/lib/auth/productAccess.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

type EnsureState = "unknown" | "ok" | "missing";

let ensureState: EnsureState = "unknown";
let loadAllowedProductIdsForTests: ((tenantId: string) => Promise<ProductAccessId[]>) | null = null;

export function setLoadAllowedProductIdsForTests(
  loader: ((tenantId: string) => Promise<ProductAccessId[]>) | null
) {
  loadAllowedProductIdsForTests = loader;
}

function isPermissionError(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = String(value == null ? "" : value).trim().toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function mapFlags(row: Record<string, unknown> | null | undefined): TenantProductFlags {
  if (!row) return { ...DEFAULT_TENANT_PRODUCT_FLAGS };
  return {
    bi: row.bi == null ? true : boolish(row.bi),
    crm: boolish(row.crm),
    collections: boolish(row.collections),
  };
}

export function productAccessSetupError(e?: unknown) {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return PRODUCT_ACCESS_SETUP_ERROR + (msg ? " " + msg : "");
}

export async function ensureProductAccessSchema(): Promise<boolean> {
  if (ensureState === "ok") return true;
  if (ensureState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.tenant_product_access LIMIT 0`;
    ensureState = "ok";
    await seedBiOnlyTenants();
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
      CREATE TABLE IF NOT EXISTS public.tenant_product_access (
        tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
        bi boolean NOT NULL DEFAULT TRUE,
        crm boolean NOT NULL DEFAULT FALSE,
        collections boolean NOT NULL DEFAULT FALSE,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    ensureState = "ok";
    await seedBiOnlyTenants();
    return true;
  } catch (e: unknown) {
    if (isPermissionError(e)) {
      ensureState = "missing";
      return false;
    }
    throw e;
  }
}

async function seedBiOnlyTenants() {
  const sql = getSql();
  try {
    await sql`
      INSERT INTO public.tenant_product_access (tenant_id, bi, crm, collections, updated_at)
      SELECT t.id, TRUE, FALSE, FALSE, now()
      FROM public.tenants t
      WHERE LOWER(TRIM(t.company_tag)) IN ('yb', 'mg')
        AND t.deleted_at IS NULL
      ON CONFLICT (tenant_id) DO NOTHING
    `;
  } catch {
    // Seed is best-effort. Owner SQL in productAccess.sql covers Hermes/Big Dog.
  }
}

export async function productAccessWritePrivileges() {
  const ok = await ensureProductAccessSchema();
  if (!ok) {
    return { canInsert: false, canUpdate: false };
  }
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT
        has_table_privilege(current_user, 'public.tenant_product_access', 'INSERT') as can_insert,
        has_table_privilege(current_user, 'public.tenant_product_access', 'UPDATE') as can_update
    `;
    const row = (rows && rows[0]) as { can_insert?: unknown; can_update?: unknown } | undefined;
    return {
      canInsert: boolish(row && row.can_insert),
      canUpdate: boolish(row && row.can_update),
    };
  } catch {
    return { canInsert: false, canUpdate: false };
  }
}

export async function loadTenantProductFlags(tenantId: string): Promise<TenantProductFlags> {
  const id = str(tenantId);
  if (!id) return { ...DEFAULT_TENANT_PRODUCT_FLAGS };
  const ok = await ensureProductAccessSchema();
  if (!ok) return { ...DEFAULT_TENANT_PRODUCT_FLAGS };
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT bi, crm, collections
      FROM public.tenant_product_access
      WHERE tenant_id = ${id}::uuid
      LIMIT 1
    `;
    return mapFlags(rows && rows[0] ? (rows[0] as Record<string, unknown>) : null);
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      ensureState = "missing";
      return { ...DEFAULT_TENANT_PRODUCT_FLAGS };
    }
    throw e;
  }
}

export async function loadAllowedProductIds(tenantId: string | null | undefined): Promise<ProductAccessId[]> {
  const id = str(tenantId);
  if (!id) return flagsToProductIds(DEFAULT_TENANT_PRODUCT_FLAGS);
  if (loadAllowedProductIdsForTests) return loadAllowedProductIdsForTests(id);
  const flags = await loadTenantProductFlags(id);
  return flagsToProductIds(flags);
}

function uniqueTenantIds(tenantIds: string[] | null | undefined): string[] {
  if (!Array.isArray(tenantIds)) return [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < tenantIds.length; i++) {
    const id = str(tenantIds[i]);
    if (!id || seen[id]) continue;
    seen[id] = true;
    out.push(id);
  }
  return out;
}

/** One SELECT for the user's active memberships. Missing rows default to BI-only. */
export async function loadProductIdsByTenant(
  tenantIds: string[] | null | undefined
): Promise<Record<string, ProductAccessId[]>> {
  const ids = uniqueTenantIds(tenantIds);
  const out: Record<string, ProductAccessId[]> = {};
  const defaults = flagsToProductIds(DEFAULT_TENANT_PRODUCT_FLAGS);
  for (let i = 0; i < ids.length; i++) out[ids[i]] = defaults.slice();
  if (!ids.length) return out;
  const ok = await ensureProductAccessSchema();
  if (!ok) return out;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT tenant_id, bi, crm, collections
      FROM public.tenant_product_access
      WHERE tenant_id::text = ANY(${ids}::text[])
    `;
    if (!Array.isArray(rows)) return out;
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j] as Record<string, unknown>;
      const tenantId = str(row.tenant_id);
      if (!tenantId) continue;
      out[tenantId] = flagsToProductIds(mapFlags(row));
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

export async function loadAllTenantProductFlags(): Promise<Record<string, TenantProductFlags>> {
  const out: Record<string, TenantProductFlags> = {};
  const ok = await ensureProductAccessSchema();
  if (!ok) return out;
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT tenant_id, bi, crm, collections
      FROM public.tenant_product_access
    `;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      const tenantId = str(row.tenant_id);
      if (!tenantId) continue;
      out[tenantId] = mapFlags(row);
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

export async function setTenantProductAccess(tenantId: string, flags: TenantProductFlags): Promise<TenantProductFlags> {
  const id = str(tenantId);
  if (!id) throw new Error("tenantId is required");
  const ok = await ensureProductAccessSchema();
  if (!ok) throw new Error(PRODUCT_ACCESS_SETUP_ERROR);
  const next: TenantProductFlags = {
    bi: !!flags.bi,
    crm: !!flags.crm,
    collections: !!flags.collections,
  };
  const sql = getSql();
  try {
    await sql`
      INSERT INTO public.tenant_product_access (tenant_id, bi, crm, collections, updated_at)
      VALUES (${id}::uuid, ${next.bi}, ${next.crm}, ${next.collections}, now())
      ON CONFLICT (tenant_id) DO UPDATE SET
        bi = EXCLUDED.bi,
        crm = EXCLUDED.crm,
        collections = EXCLUDED.collections,
        updated_at = now()
    `;
    return next;
  } catch (e: unknown) {
    if (isPermissionError(e) || isMissingRelation(e)) {
      ensureState = "missing";
      throw new Error(productAccessSetupError(e));
    }
    throw e;
  }
}

export function defaultFlagsForCompanyTag(companyTag: string): TenantProductFlags {
  const tag = normalizeCompanyTag(companyTag);
  if (tag === "yb" || tag === "mg") return { ...DEFAULT_TENANT_PRODUCT_FLAGS };
  return { ...DEFAULT_TENANT_PRODUCT_FLAGS };
}
