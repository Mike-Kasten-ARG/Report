/**
 * Per-request cache + test injection for the live JWT-tenant lookup.
 * Kept off db.ts so sessionTenant can install hooks without loading Neon.
 */

import { AsyncLocalStorage } from "node:async_hooks";

export type ActiveSessionTenant = {
  id: string;
  name: string;
  slug: string | null;
  company_tag: string;
  active: boolean;
};

export type FindActiveTenantFn = (tenantId: string) => Promise<ActiveSessionTenant | null>;

const findActiveTenantOverride = new AsyncLocalStorage<FindActiveTenantFn>();
const requestCache = new AsyncLocalStorage<Map<string, Promise<ActiveSessionTenant | null>>>();
let findActiveTenantForTests: FindActiveTenantFn | null = null;

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function liveSessionTenantForTests(tenantId: string): ActiveSessionTenant {
  const id = str(tenantId);
  return { id: id, name: id, slug: null, company_tag: id, active: true };
}

/** Test hook: live-session delete/deactivate checks, isolated to the calling async scope. */
export function runWithFindActiveTenantForTests<T>(fn: FindActiveTenantFn, run: () => T): T {
  return findActiveTenantOverride.run(fn, run);
}

/**
 * Test injection for the live-tenant lookup. Process-global; ALS override wins.
 * Used by setSessionAuthForTests / the test runner — not a prod DATABASE_URL skip.
 */
export function setFindActiveTenantForTests(fn: FindActiveTenantFn | null) {
  findActiveTenantForTests = fn;
}

export function installLiveSessionTenantForTests() {
  findActiveTenantForTests = function (tenantId) {
    return Promise.resolve(liveSessionTenantForTests(tenantId));
  };
}

/** Coalesce the indexed tenant lookup for one request. */
export function runWithActiveTenantRequestCache<T>(run: () => T): T {
  if (requestCache.getStore()) return run();
  return requestCache.run(new Map(), run);
}

export function requestActiveTenantCache() {
  return requestCache.getStore();
}

export function findActiveTenantOverrideFn() {
  return findActiveTenantOverride.getStore();
}

export function findActiveTenantTestFn() {
  return findActiveTenantForTests;
}

export function isActiveSessionTenantLookupSql(text: string) {
  return (
    /FROM\s+public\.tenants/i.test(text) &&
    /active IS TRUE/i.test(text) &&
    /deleted_at IS NULL/i.test(text) &&
    /LIMIT\s+1/i.test(text)
  );
}
