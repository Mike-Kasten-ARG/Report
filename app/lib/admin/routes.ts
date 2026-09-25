/**
 * Ask Mike Admin — User master routes.
 *
 * Coder 1 owns Admin shell / gate. Consume askMikeAdmin + askMikeAdminGate.
 * This slice lives at /admin/users* under requireAskMikeAdminPage / Api.
 * Persistence stays public.users / public.memberships / tab grants.
 * CRM grants live on the CRM User Master (/admin/crm-users).
 * No parallel ACL. No NTE_* DDL.
 */

import {
  ASK_MIKE_ADMIN_HREF,
  ASK_MIKE_ADMIN_KICKER,
  ASK_MIKE_ADMIN_USERS_HREF,
  askMikeAdminApiHref,
} from "../auth/askMikeAdmin";

export const ADMIN_ROOT = ASK_MIKE_ADMIN_HREF;
export const ADMIN_USERS_HREF = ASK_MIKE_ADMIN_USERS_HREF;
export const ADMIN_USERS_NEW_HREF = ASK_MIKE_ADMIN_USERS_HREF + "/new";
export const ADMIN_API_USERS = askMikeAdminApiHref("users");
export const ADMIN_CRM_USERS_HREF = ASK_MIKE_ADMIN_HREF + "/crm-users";
export const ADMIN_API_CRM_USERS = askMikeAdminApiHref("crm-users");
export const ADMIN_LEGACY_USERS_HREF = "/master-settings/users";
export const ADMIN_CRM_USER_MASTER_TITLE = "CRM User Master";

export const ADMIN_PRODUCT_NAME = ASK_MIKE_ADMIN_KICKER;
export const ADMIN_USER_MASTER_TITLE = "User Master";

export function adminUserHref(userId: string): string {
  const id = String(userId || "").trim();
  return id ? ADMIN_USERS_HREF + "/" + encodeURIComponent(id) : ADMIN_USERS_HREF;
}

export function adminUserApiHref(userId: string): string {
  const id = String(userId || "").trim();
  return id ? ADMIN_API_USERS + "/" + encodeURIComponent(id) : ADMIN_API_USERS;
}

export function adminCrmUserHref(userId: string, tenantId?: string): string {
  const id = String(userId || "").trim();
  const path = id ? ADMIN_CRM_USERS_HREF + "/" + encodeURIComponent(id) : ADMIN_CRM_USERS_HREF;
  const tid = String(tenantId || "").trim();
  return tid ? path + "?tenantId=" + encodeURIComponent(tid) : path;
}

export function adminCrmUserApiHref(userId: string): string {
  const id = String(userId || "").trim();
  return id ? ADMIN_API_CRM_USERS + "/" + encodeURIComponent(id) : ADMIN_API_CRM_USERS;
}

export function isAdminUsersPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === ADMIN_USERS_HREF || path.indexOf(ADMIN_USERS_HREF + "/") === 0;
}

export function isAdminCrmUsersPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === ADMIN_CRM_USERS_HREF || path.indexOf(ADMIN_CRM_USERS_HREF + "/") === 0;
}

export function isAdminPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === ADMIN_ROOT || path.indexOf(ADMIN_ROOT + "/") === 0;
}
