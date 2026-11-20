import { redirect } from "next/navigation";
import { sessionAllowsMaster } from "./productAccess";
import { requireLiveSessionOrRedirect } from "./requireProductPage";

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

/** Page-level master gate. Inactive → /login/expired. Then same redirects as Master Settings. */
export async function requireMasterPage() {
  const session = await requireLiveSessionOrRedirect();
  const user = session && session.user;
  const deny = masterPageDenyHref(
    user
      ? {
          userId: user.userId == null ? null : String(user.userId),
          username: user.username == null ? null : String(user.username),
          isMaster: !!user.isMaster,
        }
      : null
  );
  if (deny) redirect(deny);
}
