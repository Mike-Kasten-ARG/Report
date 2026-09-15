import { NextResponse } from "next/server";
import { requireMasterAdmin } from "../../../lib/auth/sessionTenant";
import {
  createUser,
  findUserById,
  listActiveTenants,
  listMembershipTenants,
  listUsersWithMemberships,
  replaceMemberships,
  setUserActive,
} from "../../../lib/auth/users";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";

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
    const tenantIds = stringIds(body.tenantIds);
    const user = await createUser({
      username: String(body.username || ""),
      password: String(body.password || ""),
      isMaster: !!body.isMaster,
      tenantIds: tenantIds,
    });
    await writeAuditEvent({
      request: request,
      tenantId: scoped.tenant ? scoped.tenant.tenantId : tenantIds[0] || null,
      actorUserId: scoped.userId,
      actorUsername: scoped.username,
      action: AUDIT_ACTIONS.USER_CREATE,
      entityType: "user",
      entityId: user.id,
      summary: "Created user " + user.username + (user.is_master ? " (master)" : ""),
      after: {
        username: user.username,
        isMaster: user.is_master,
        tenantIds: tenantIds,
        active: true,
        passwordSet: true,
      },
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
    const existing = await findUserById(userId);
    const beforeMemberships = existing ? await listMembershipTenants(existing.id) : [];
    if (typeof body.active === "boolean") {
      await setUserActive(userId, body.active);
      await writeAuditEvent({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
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
    if (Array.isArray(body.tenantIds)) {
      const tenantIds = stringIds(body.tenantIds);
      await replaceMemberships(userId, tenantIds);
      const afterMemberships = await listMembershipTenants(userId);
      const beforeSnap: { tenantId: string; tenantName: string; role: string }[] = [];
      for (let i = 0; i < beforeMemberships.length; i++) {
        beforeSnap.push({
          tenantId: beforeMemberships[i].tenantId,
          tenantName: beforeMemberships[i].tenantName,
          role: beforeMemberships[i].role,
        });
      }
      const afterSnap: { tenantId: string; tenantName: string; role: string }[] = [];
      for (let i = 0; i < afterMemberships.length; i++) {
        afterSnap.push({
          tenantId: afterMemberships[i].tenantId,
          tenantName: afterMemberships[i].tenantName,
          role: afterMemberships[i].role,
        });
      }
      await writeAuditEvent({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : tenantIds[0] || null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        action: AUDIT_ACTIONS.USER_MEMBERSHIP_CHANGE,
        entityType: "user",
        entityId: userId,
        summary: "Updated tenant memberships for " + (existing && existing.username ? existing.username : userId),
        before: { memberships: beforeSnap },
        after: { memberships: afterSnap },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to update user" }, { status: 400 });
  }
}
