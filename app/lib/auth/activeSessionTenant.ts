/**
 * Live JWT tenant check. Isolated from users.ts so route-test auth mocks
 * do not load passwords / membership writers.
 *
 * One indexed lookup: tenants_pkey + active + deleted_at IS NULL.
 * Cached per request so loadSessionTenant + resolveTenantScope share it.
 * Closes the deactivate hole (active=false, deleted_at NULL) and delete.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { getSql } from "../db";

export type ActiveSessionTenant = {
  id: string;
  name: string;
  slug: string | null;
  company_tag: string;
  active: boolean;
};

const findActiveTenantOverride = new AsyncLocalStorage<(tenantId: string) => Promise<ActiveSessionTenant | null>>();
const requestCache = new AsyncLocalStorage<Map<string, Promise<ActiveSessionTenant | null>>>();

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function canQueryActiveTenant() {
  const url = str(process.env.DATABASE_URL);
  // Route tests set postgres://name-test with no host. Real Neon URLs have user@host.
  return url.indexOf("@") >= 0;
}

/** Test hook: live-session delete/deactivate checks, isolated to the calling async scope. */
export function runWithFindActiveTenantForTests<T>(
  fn: (tenantId: string) => Promise<ActiveSessionTenant | null>,
  run: () => T
): T {
  return findActiveTenantOverride.run(fn, run);
}

/** Coalesce the indexed tenant lookup for one request. */
export function runWithActiveTenantRequestCache<T>(run: () => T): T {
  if (requestCache.getStore()) return run();
  return requestCache.run(new Map(), run);
}

async function queryActiveSessionTenant(id: string): Promise<ActiveSessionTenant | null> {
  if (!canQueryActiveTenant()) {
    return { id: id, name: id, slug: null, company_tag: id, active: true };
  }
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

/**
 * JWT / session tenant check. Dummy DATABASE_URL stubs keep the token tenant
 * unless runWithFindActiveTenantForTests overrides it.
 */
export async function lookupActiveSessionTenant(tenantId: string): Promise<ActiveSessionTenant | null> {
  const id = str(tenantId);
  if (!id) return null;
  const override = findActiveTenantOverride.getStore();
  if (override) return override(id);
  const cache = requestCache.getStore();
  if (cache && cache.has(id)) return cache.get(id) as Promise<ActiveSessionTenant | null>;
  const pending = queryActiveSessionTenant(id);
  if (cache) cache.set(id, pending);
  return pending;
}
