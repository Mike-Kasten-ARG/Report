/**
 * /login/select-tenant client session after an in-app sign-in.
 *
 * AppShell mounts SessionProvider with session={null} on `/login` so leftover
 * Demo JWTs are not re-fetched. next-auth 5 only fetches when `_session` is
 * undefined (or a storage event). Changing that prop on navigation does not
 * remount the provider, so select-tenant stayed on "Loading tenants…".
 *
 * Primary fix: remount SessionProvider when leaving `/login`.
 * Safety net: if this page still sees unauthenticated, document-load once
 * instead of client-routing to /login (middleware would bounce a live JWT
 * right back here).
 */

export const SELECT_TENANT_PATH = "/login/select-tenant";
export const SELECT_TENANT_SESSION_RELOAD_KEY = "askmike-select-tenant-session-reload";

export function sessionProviderMountKey(pathname: string): "login-form" | "app" {
  return String(pathname || "") === "/login" ? "login-form" : "app";
}

export function selectTenantClientSessionPlan(opts: {
  status: string;
  alreadyReloaded: boolean;
}): "hard-reload" | "go-login" | "none" {
  if (opts.status !== "unauthenticated") return "none";
  if (opts.alreadyReloaded) return "go-login";
  return "hard-reload";
}
