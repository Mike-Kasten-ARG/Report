import { TenantAuthError } from "./auth/tenantAuthError";
import { requireApiTenantScope, type TenantScope } from "./tenant-scope";

/** Server-only. Do not import from client modules. */
export async function requireScopeForRequest(
  request: Request,
  existing?: TenantScope | null
): Promise<TenantScope> {
  if (existing) return existing;
  const scoped = await requireApiTenantScope(request);
  if (scoped.ok) return scoped.scope;
  let message = "Forbidden";
  try {
    const body = await scoped.response.clone().json();
    message = String((body && body.error) || message);
  } catch {
    /* keep default */
  }
  throw new TenantAuthError(scoped.response.status, message);
}
