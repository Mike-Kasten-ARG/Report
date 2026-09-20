/**
 * Ask Mike Admin — User master routes.
 *
 * Coder 1 owns Admin shell / gate. Consume their layout, nav, and documented
 * prefixes when Ready. Until then this slice lives at /admin/users* with the
 * existing isMaster / requireMasterAdmin gate.
 *
 * Extension points:
 *   - ADMIN_* hrefs below — do not invent a second users tree
 *   - app/admin/layout.tsx is Master-only only (no competing chrome)
 *   - AdminPageHeader is a swap-in title slot for the shell
 * Persistence stays public.users / public.memberships / tab grants /
 * public.crm_user_salesman. No parallel ACL. No NTE_* DDL.
 */

export const ADMIN_ROOT = "/admin";
export const ADMIN_USERS_HREF = "/admin/users";
export const ADMIN_USERS_NEW_HREF = "/admin/users/new";
export const ADMIN_API_USERS = "/api/admin/users";
export const ADMIN_LEGACY_USERS_HREF = "/master-settings/users";

export const ADMIN_PRODUCT_NAME = "Ask Mike Admin";
export const ADMIN_USER_MASTER_TITLE = "User Master";

export function adminUserHref(userId: string): string {
  const id = String(userId || "").trim();
  return id ? ADMIN_USERS_HREF + "/" + encodeURIComponent(id) : ADMIN_USERS_HREF;
}

export function adminUserApiHref(userId: string): string {
  const id = String(userId || "").trim();
  return id ? ADMIN_API_USERS + "/" + encodeURIComponent(id) : ADMIN_API_USERS;
}

export function isAdminUsersPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === ADMIN_USERS_HREF || path.indexOf(ADMIN_USERS_HREF + "/") === 0;
}

export function isAdminPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === ADMIN_ROOT || path.indexOf(ADMIN_ROOT + "/") === 0;
}
