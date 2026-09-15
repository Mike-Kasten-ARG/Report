import { NextResponse } from "next/server";
import { requireMasterAdmin } from "../../../lib/auth/sessionTenant";
import {
  createUser,
  listActiveTenants,
  listUsersWithMemberships,
  replaceMemberships,
  setUserActive,
} from "../../../lib/auth/users";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function stringIds(value: unknown) {
  if (!Array.isArray(value)) return [] as string[];
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const id = String(value[i] || "").trim();
    if (id) out.push(id);
  }
  return out;
}

export async function GET() {
  const scoped = await requireMasterAdmin();
  if (!scoped.ok) return scoped.response;
  try {
    const [users, tenants] = await Promise.all([listUsersWithMemberships(), listActiveTenants()]);
    return NextResponse.json({
      users: users,
      tenants: tenants.map(function (t) {
        return { id: t.id, name: t.name, companyTag: t.company_tag };
      }),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const scoped = await requireMasterAdmin();
  if (!scoped.ok) return scoped.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const user = await createUser({
      username: String(body.username || ""),
      password: String(body.password || ""),
      isMaster: !!body.isMaster,
      tenantIds: stringIds(body.tenantIds),
    });
    return NextResponse.json({
      ok: true,
      user: { id: user.id, username: user.username, isMaster: user.is_master, active: user.active },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to create user" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const scoped = await requireMasterAdmin();
  if (!scoped.ok) return scoped.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const userId = String(body.userId || "").trim();
    if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
    if (typeof body.active === "boolean") {
      await setUserActive(userId, body.active);
    }
    if (Array.isArray(body.tenantIds)) {
      await replaceMemberships(userId, stringIds(body.tenantIds));
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to update user" }, { status: 400 });
  }
}
