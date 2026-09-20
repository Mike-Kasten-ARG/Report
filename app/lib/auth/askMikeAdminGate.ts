/**
 * Server-only Ask Mike Admin gates. Import contracts from ./askMikeAdmin.
 * Reuses Auth.js session + requireMasterAdmin — no parallel auth system.
 */

import { redirect } from "next/navigation";
import { auth } from "../../../auth";
import {
  ASK_MIKE_ADMIN_DENIED_HREF,
  ASK_MIKE_ADMIN_LOGIN_HREF,
  canAccessAskMikeAdmin,
} from "./askMikeAdmin";
import { requireMasterAdmin } from "./sessionTenant";

/** Page-level gate. Unauthenticated → login. Non-Master → clear deny page. */
export async function requireAskMikeAdminPage() {
  const session = await auth();
  const user = session && session.user;
  if (!user || !(user.userId || user.username)) {
    redirect(ASK_MIKE_ADMIN_LOGIN_HREF);
  }
  if (!canAccessAskMikeAdmin(user)) {
    redirect(ASK_MIKE_ADMIN_DENIED_HREF);
  }
}

/**
 * API gate. Reuses requireMasterAdmin — no parallel session/tenant resolver.
 * Master-only and does not require an active tenant (same as User Master APIs).
 */
export async function requireAskMikeAdminApi() {
  return requireMasterAdmin();
}
