import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import {
  createEndUser,
  listActiveTenants,
  listUsersWithMemberships,
  setEndUserActive,
  setEndUserPassword,
} from "../../../lib/auth/users";
import { DEFAULT_MEMBERSHIP_ROLE, MEMBERSHIP_ROLES } from "../../../lib/auth/roles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function serializeUser(user: {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  memberships: {
    tenantId: string;
    tenantName: string;
    tenantCompanyTag: string;
    role: string;
  }[];
}) {
  return {
    id: user.id,
    username: user.username,
    active: user.active,
    memberships: user.memberships.map(function (m) {
      return {
        tenantId: m.tenantId,
        tenantName: m.tenantName,
        tenantCompanyTag: m.tenantCompanyTag,
        role: m.role,
      };
    }),
  };
}

export async function GET() {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  try {
    const [users, tenants] = await Promise.all([listUsersWithMemberships(), listActiveTenants()]);
    const endUsers = [];
    for (let i = 0; i < users.length; i++) {
      if (users[i].isMaster) continue;
      endUsers.push(serializeUser(users[i]));
    }
    return NextResponse.json({
      users: endUsers,
      tenants: tenants.map(function (t) {
        return { id: t.id, name: t.name, companyTag: t.company_tag };
      }),
      roles: MEMBERSHIP_ROLES,
      defaultRole: DEFAULT_MEMBERSHIP_ROLE,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const user = await createEndUser({
      username: String(body.username || ""),
      password: String(body.password || ""),
      tenantId: String(body.tenantId || ""),
      role: String(body.role || DEFAULT_MEMBERSHIP_ROLE),
    });
    return NextResponse.json({
      ok: true,
      user: { id: user.id, username: user.username, active: user.active, isMaster: false },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to create user" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const userId = String(body.userId || "").trim();
    if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
    if (typeof body.active === "boolean") {
      await setEndUserActive(userId, body.active);
    }
    if (body.password != null) {
      await setEndUserPassword(userId, String(body.password || ""));
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to update user" }, { status: 400 });
  }
}
