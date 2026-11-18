import { getAuthSession } from "../auth/sessionTenant";

/** True when the session user has no tenantId — Collections pages show Select a tenant. */
export async function collectionsPageSelectTenantDenied(): Promise<boolean> {
  const session = await getAuthSession();
  const user = session && session.user;
  if (!user) return false;
  return !String(user.tenantId || "").trim();
}
