import { canAccessAskMikeAdmin, type AskMikeAdminAccess } from "../auth/askMikeAdmin";

export type McubedArAdminAccess = AskMikeAdminAccess & {
  forceDemo?: boolean;
  demoMode?: boolean;
  userId?: string | null;
  username?: string | null;
};

/** Access = isMaster && !forceDemo && !demoMode. Safe to import from tests. */
export function canAccessMcubedArAdmin(user?: McubedArAdminAccess | null): boolean {
  if (!canAccessAskMikeAdmin(user)) return false;
  if (!user) return false;
  if (user.forceDemo) return false;
  if (user.demoMode) return false;
  return true;
}
