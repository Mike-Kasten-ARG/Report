import { redirect } from "next/navigation";
import { auth } from "../../../auth";
import { sessionAllowsMaster } from "./productAccess";

export type MasterPageUser = {
  userId?: string | null;
  username?: string | null;
  isMaster?: boolean;
  is_master?: boolean;
};

/** Same redirects as Master Settings: unauthenticated → /login, non-master → BI home. */
export function masterPageDenyHref(user: MasterPageUser | null | undefined): "/login" | "/" | null {
  if (!user || !(user.userId || user.username)) return "/login";
  if (!sessionAllowsMaster(user)) return "/";
  return null;
}

/** Page-level master gate. Same redirects as Master Settings: login, then BI home. */
export async function requireMasterPage() {
  const session = await auth();
  const deny = masterPageDenyHref(session && session.user);
  if (deny) redirect(deny);
}
