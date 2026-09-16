/**
 * INJECTION POINT for Coder 3 (memberships) — server-only.
 *
 * GET /api/auth/tenants calls this. Filter UI does not query join tables.
 * Today this delegates to `pickableTenantsForUser` (public.memberships in users.ts).
 *
 * When Coder 3 lands listSessionTenantsForUser on main, swap the import here.
 * Do not hardcode tenant rows.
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
