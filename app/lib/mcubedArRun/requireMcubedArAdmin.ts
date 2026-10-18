// TODO(PR A): replace with app/lib/mcubedAr/...
import { NextResponse } from "next/server";
import { auth } from "../../../auth";

export type McubedArAdminUser = {
  userId?: string | null;
  username?: string | null;
  isMaster?: boolean;
  is_master?: boolean;
  forceDemo?: boolean;
  force_demo?: boolean;
  demoMode?: boolean;
  demo_mode?: boolean;
  userType?: string | null;
};

export type McubedArAdminOk = { ok: true; userId: string; username: string };
export type McubedArAdminDeny = { ok: false; response: NextResponse };
export type McubedArAdminResult = McubedArAdminOk | McubedArAdminDeny;

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = String(value == null ? "" : value).trim().toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

/** isMaster && !forceDemo && !demoMode. Tenant admin, salesman, Demo, and Master+demo-mode are denied. */
export function canAccessMcubedArAdmin(user?: McubedArAdminUser | null) {
  if (!user) return false;
  const isMaster = boolish(user.isMaster) || boolish(user.is_master);
  const forceDemo = boolish(user.forceDemo) || boolish(user.force_demo);
  const demoMode = boolish(user.demoMode) || boolish(user.demo_mode);
  return isMaster && !forceDemo && !demoMode;
}

export async function requireMcubedArAdmin(
  readSession: typeof auth = auth
): Promise<McubedArAdminResult> {
  const session = await readSession();
  const user = session && session.user;
  if (!user || !(user.userId || user.username)) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!canAccessMcubedArAdmin(user)) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return {
    ok: true,
    userId: String(user.userId || ""),
    username: String(user.username || ""),
  };
}
