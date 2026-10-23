import { NextResponse } from "next/server";
import { requireAskMikeAdminApi } from "../../../lib/auth/askMikeAdminGate";
import {
  catalogPayload,
  parseFiltersFromSearch,
  attachUserSalesmanScopes,
  saveMembershipSalesmanScopes,
  validateMembershipSalesmanScopes,
  serializeListedUsers,
  serializeTenants,
} from "../../../lib/admin/userMasterLoad";
import { parseStringIds } from "../../../lib/admin/userMaster";
import { AUDIT_ACTIONS, auditTabPermissionsSave, auditUserEmailChange, writeAuditEvent } from "../../../lib/audit";
import { adminActorIsMaster, adminUserWriteErrorResponse, bodyHasEmail } from "../../../lib/admin/userEmailWrite";
import {
  createUser,
  findUserById,
  listActiveTenants,
  listMembershipTenants,
  listUsersWithMemberships,
  replaceMemberships,
  replaceMembershipsDetailed,
  resolveAdminUserEmailWrite,
  setUserActive,
  setUserAllowedTabs,
  setUserEmail,
  setUserPassword,
} from "../../../lib/auth/users";
import { displayAllowedTabs, sanitizeGrantableTabIds } from "../../../lib/nav/tabs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function parseAllowedTabsBody(value: unknown) {
  if (value == null) return undefined as undefined;
  if (!Array.isArray(value)) throw new Error("allowedTabs must be an array");
  return sanitizeGrantableTabIds(value);
}

export async function GET(request: Request) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  try {
    const url = new URL(request.url);
    const filters = parseFiltersFromSearch(url.searchParams);
    const [users, tenants] = await Promise.all([listUsersWithMemberships(), listActiveTenants()]);
    const scopedUsers = await attachUserSalesmanScopes(users);
    const { loadAvailableSalesmanCodes } = await import("../../../lib/auth/userSalesmanScope");
    const availableSlsmanByTenant: Record<string, { slsman: string; name: string }[]> = {};
    await Promise.all(
      tenants.map(async function (tenant) {
        availableSlsmanByTenant[tenant.id] = await loadAvailableSalesmanCodes(tenant.company_tag);
      })
    );
    return NextResponse.json({
      users: serializeListedUsers(scopedUsers, filters),
      tenants: serializeTenants(tenants),
      availableSlsmanByTenant: availableSlsmanByTenant,
      filters: filters,
      ...catalogPayload(),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const tenantIds = parseStringIds(body.tenantIds);
    const allowedTabs = parseAllowedTabsBody(body.allowedTabs);
    const role = body.role != null ? String(body.role || "") : undefined;
    const email = bodyHasEmail(body)
      ? await resolveAdminUserEmailWrite({
          actorIsMaster: await adminActorIsMaster(),
          email: body.email,
        })
      : undefined;
    const user = await createUser({
      username: String(body.username || ""),
      password: String(body.password || ""),
      isMaster: !!body.isMaster,
      tenantIds: tenantIds,
      role: role,
      allowedTabs: allowedTabs,
      email: email,
    });
    if (Array.isArray(body.memberships) && body.memberships.length) {
      const items: {
        tenantId: string;
        role?: string;
        allowedTabs?: string[] | null;
        userType?: string;
        slsmanCodes?: unknown;
      }[] = [];
      for (let i = 0; i < body.memberships.length; i++) {
        const row = body.memberships[i] as {
          tenantId?: string;
          role?: string;
          allowedTabs?: unknown;
          userType?: string;
          slsmanCodes?: unknown;
        };
        const tenantId = String((row && row.tenantId) || "").trim();
        if (!tenantId) continue;
        items.push({
          tenantId: tenantId,
          role: row.role,
          allowedTabs: row.allowedTabs == null ? allowedTabs : sanitizeGrantableTabIds(row.allowedTabs),
          userType: row.userType,
          slsmanCodes: row.slsmanCodes,
        });
      }
      if (items.length) {
        await validateMembershipSalesmanScopes(user.id, items);
        await replaceMembershipsDetailed(
          user.id,
          items.map(function (row) {
            return { tenantId: row.tenantId, role: row.role, allowedTabs: row.allowedTabs };
          })
        );
        await saveMembershipSalesmanScopes(user.id, items);
      }
    }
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
        role: role || null,
        active: true,
        passwordSet: true,
        allowedTabs: allowedTabs == null ? null : allowedTabs,
      },
    });
    if (email !== undefined) {
      await auditUserEmailChange({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : tenantIds[0] || null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        targetUserId: user.id,
        targetUsername: user.username,
        beforeEmail: null,
        afterEmail: user.email,
      });
    }
    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        isMaster: user.is_master,
        active: user.active,
        email: user.email,
      },
    });
  } catch (e: any) {
    return adminUserWriteErrorResponse(e, "Failed to create user");
  }
}

export async function PATCH(request: Request) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const userId = String(body.userId || "").trim();
    if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
    let nextEmail: string | null | undefined;
    if (bodyHasEmail(body)) {
      nextEmail = await resolveAdminUserEmailWrite({
        actorIsMaster: await adminActorIsMaster(),
        email: body.email,
      });
    }
    const existing = await findUserById(userId);
    const beforeMemberships = existing ? await listMembershipTenants(existing.id) : [];
    if (nextEmail !== undefined) {
      const beforeEmail = existing ? existing.email : null;
      await setUserEmail(userId, nextEmail);
      await auditUserEmailChange({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        targetUserId: userId,
        targetUsername: existing ? existing.username : userId,
        beforeEmail: beforeEmail,
        afterEmail: nextEmail,
      });
    }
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
    if (body.password != null) {
      await setUserPassword(userId, String(body.password || ""));
      const seeded = existing && existing.username.toLowerCase() === "master";
      await writeAuditEvent({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        action: seeded ? AUDIT_ACTIONS.USER_MASTER_PASSWORD_RESET : AUDIT_ACTIONS.USER_PASSWORD_RESET,
        entityType: "user",
        entityId: userId,
        summary: "Reset password for " + (existing && existing.username ? existing.username : userId),
        after: { passwordChanged: true },
      });
    }
    if (Array.isArray(body.tenantIds)) {
      const tenantIds = parseStringIds(body.tenantIds);
      await replaceMemberships(userId, tenantIds, body.role ? String(body.role) : undefined);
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
    if (Array.isArray(body.allowedTabs) && body.tenantId) {
      const nextTabs = sanitizeGrantableTabIds(body.allowedTabs);
      await setUserAllowedTabs(userId, String(body.tenantId), nextTabs);
      await auditTabPermissionsSave({
        request: request,
        tenantId: String(body.tenantId),
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        entityId: userId,
        summary: "Updated tab permissions for " + (existing && existing.username ? existing.username : userId),
        after: { allowedTabs: displayAllowedTabs(nextTabs) },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return adminUserWriteErrorResponse(e, "Failed to update user");
  }
}
