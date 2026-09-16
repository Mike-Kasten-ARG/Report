/**
 * INJECTION POINT for Coder 3 (memberships) — server-only.
 *
 * Filter UI does not query join tables. Today this delegates to
 * `pickableTenantsForUser` (existing memberships SQL in users.ts).
 *
 * When Coder 3 lands membership-filtered GET /api/.../tenants, replace this
 * body (or change TENANT_FILTER_LIST_PATH). Do not hardcode tenant rows here.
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
