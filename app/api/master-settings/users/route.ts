import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import {
  createEndUser,
  findUserById,
  listActiveTenants,
  listMembershipTenants,
  listUsersWithMemberships,
  setEndUserActive,
  setEndUserPassword,
} from "../../../lib/auth/users";
import { DEFAULT_MEMBERSHIP_ROLE, MEMBERSHIP_ROLES } from "../../../lib/auth/roles";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";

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
    const tenantId = String(body.tenantId || "");
    const role = String(body.role || DEFAULT_MEMBERSHIP_ROLE);
    const username = String(body.username || "");
    const user = await createEndUser({
      username: username,
      password: String(body.password || ""),
      tenantId: tenantId,
      role: role,
    });
    await writeAuditEvent({
      request: request,
      tenantId: tenantId,
      actorUserId: gated.userId,
      actorUsername: gated.username,
      action: AUDIT_ACTIONS.USER_CREATE,
      entityType: "user",
      entityId: user.id,
      summary: "Created user " + user.username,
      after: {
        username: user.username,
        tenantId: tenantId,
        role: role,
        active: true,
        isMaster: false,
        passwordSet: true,
      },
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
    const existing = await findUserById(userId);
    const memberships = existing ? await listMembershipTenants(existing.id) : [];
    const tenantId = memberships.length ? memberships[0].tenantId : null;
    if (typeof body.active === "boolean") {
      await setEndUserActive(userId, body.active);
      await writeAuditEvent({
        request: request,
        tenantId: tenantId,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        action: AUDIT_ACTIONS.USER_ACTIVE_CHANGE,
        entityType: "user",
        entityId: userId,
        summary:
          (existing && existing.username ? existing.username : userId) +
          (body.active ? " reactivated" : " deactivated"),
        before: { active: existing ? existing.active : null },
        after: { active: body.active },
      });
    }
    if (body.password != null) {
      await setEndUserPassword(userId, String(body.password || ""));
      await writeAuditEvent({
        request: request,
        tenantId: tenantId,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        action: AUDIT_ACTIONS.USER_PASSWORD_RESET,
        entityType: "user",
        entityId: userId,
        summary: "Reset password for " + (existing && existing.username ? existing.username : userId),
        after: { passwordChanged: true },
      });
    }
    // Coder 3: when per-tab (or membership role) permissions are saved here, call
    // auditTabPermissionsSave(...) from app/lib/audit after a successful write.
    // Do not INSERT into audit_events directly. See app/lib/audit/hooks.ts.
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to update user" }, { status: 400 });
  }
}
