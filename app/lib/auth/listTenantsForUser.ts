/**
 * INJECTION POINT for Coder 3 (memberships) — server-only.
 *
 * Return the tenants the signed-in user may pick in the left-rail filter
 * (`GET /api/auth/tenants`). Do not add membership join SQL here.
 *
 * Default: delegates to `pickableTenantsForUser` in `users.ts`, which already
 * reads `public.memberships`. Replace this one-line delegate (or that function)
 * to feed a membership-filtered list. Filter UI imports `tenantFilter.ts` only.
 */
import { pickableTenantsForUser } from "./users";
import { toFilterTenant, type FilterTenant } from "./tenantFilter";

export async function listTenantsForUser(opts: { userId: string; isMaster: boolean }): Promise<FilterTenant[]> {
  const rows = await pickableTenantsForUser(opts);
  const out: FilterTenant[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push(toFilterTenant(rows[i]));
  }
  return out;
}
