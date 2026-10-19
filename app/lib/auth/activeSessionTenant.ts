/**
 * Live JWT tenant check. Isolated from users.ts so route-test auth mocks
 * do not load passwords / membership writers.
 *
 * One indexed lookup: tenants_pkey + active + deleted_at IS NULL.
 * Cached per request so requireMasterAdmin, loadSessionTenant, and
 * resolveTenantScope share a single read. Closes the deactivate hole
 * (active=false, deleted_at NULL) and delete.
 *
 * Tests inject via runWithFindActiveTenantForTests (ALS) or
 * setFindActiveTenantForTests — never via DATABASE_URL shape.
 */

import { getSql } from "../db";
import {
  findActiveTenantOverrideFn,
  findActiveTenantTestFn,
  requestActiveTenantCache,
  type ActiveSessionTenant,
} from "./activeSessionTenantState";

export type { ActiveSessionTenant, FindActiveTenantFn } from "./activeSessionTenantState";
export {
  installLiveSessionTenantForTests,
  isActiveSessionTenantLookupSql,
  liveSessionTenantForTests,
  runWithActiveTenantRequestCache,
  runWithFindActiveTenantForTests,
  setFindActiveTenantForTests,
} from "./activeSessionTenantState";

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

async function queryActiveSessionTenant(id: string): Promise<ActiveSessionTenant | null> {
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, slug, company_tag, active
    FROM public.tenants
    WHERE id = ${id}::uuid
      AND active IS TRUE
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const row = rows && rows[0] ? (rows[0] as Record<string, unknown>) : null;
  if (!row) return null;
  const companyTag = str(row.company_tag);
  if (!str(row.id) || !companyTag) return null;
  return {
    id: str(row.id),
    name: str(row.name) || companyTag,
    slug: str(row.slug) || null,
    company_tag: companyTag,
    active: row.active !== false,
  };
}

async function resolveActiveSessionTenant(id: string): Promise<ActiveSessionTenant | null> {
  const override = findActiveTenantOverrideFn();
  if (override) return override(id);
  const injected = findActiveTenantTestFn();
  if (injected) return injected(id);
  return queryActiveSessionTenant(id);
}

/**
 * JWT / session tenant check. One indexed read, cached when the request
 * entered runWithActiveTenantRequestCache.
 */
export async function lookupActiveSessionTenant(tenantId: string): Promise<ActiveSessionTenant | null> {
  const id = str(tenantId);
  if (!id) return null;
  const cache = requestActiveTenantCache();
  if (cache && cache.has(id)) return cache.get(id) as Promise<ActiveSessionTenant | null>;
  const pending = resolveActiveSessionTenant(id);
  if (cache) cache.set(id, pending);
  return pending;
}
