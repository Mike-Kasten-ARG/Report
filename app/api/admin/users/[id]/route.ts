import { NextResponse } from "next/server";
import { requireAskMikeAdminApi } from "../../../../lib/auth/askMikeAdminGate";
import { parseStringIds } from "../../../../lib/admin/userMaster";
import {
  attachUserSalesmanScopes,
  catalogPayload,
  loadUserCrmBooks,
  saveMembershipSalesmanScopes,
  saveUserCrmBook,
  serializeListedUsers,
  serializeTenants,
} from "../../../../lib/admin/userMasterLoad";
import { AUDIT_ACTIONS, auditTabPermissionsSave, writeAuditEvent } from "../../../../lib/audit";
import {
  findUserById,
  listActiveTenants,
  listMembershipTenants,
  listUsersWithMemberships,
  replaceMembershipsDetailed,
  setUserActive,
  setUserAllowedTabs,
  setUserMasterFlag,
  setUserPassword,
} from "../../../../lib/auth/users";
import { displayAllowedTabs, sanitizeGrantableTabIds } from "../../../../lib/nav/tabs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function userIdFrom(params: { id?: string }) {
  return String((params && params.id) || "").trim();
}

async function loadDetail(userId: string) {
  const [listedUsers, tenants] = await Promise.all([listUsersWithMemberships(), listActiveTenants()]);
  const allUsers = await attachUserSalesmanScopes(listedUsers);
  let listed = null as (typeof allUsers)[number] | null;
  for (let i = 0; i < allUsers.length; i++) {
    if (allUsers[i].id === userId) {
      listed = allUsers[i];
      break;
    }
  }
  if (!listed) return null;
  const crm = await loadUserCrmBooks(listed);
  return {
    user: serializeListedUsers([listed])[0],
    crmBooks: crm.books,
    crmSetupError: crm.setupError,
    tenants: serializeTenants(tenants),
    ...catalogPayload(),
  };
}

export async function GET(_request: Request, context: { params: { id: string } }) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  const userId = userIdFrom(context.params);
  if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
  try {
    const detail = await loadDetail(userId);
    if (!detail) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json(detail);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load user" }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  const userId = userIdFrom(context.params);
  if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const existing = await findUserById(userId);
    if (!existing) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const beforeMemberships = await listMembershipTenants(existing.id);

    if (typeof body.isMaster === "boolean") {
      await setUserMasterFlag(userId, body.isMaster);
      await writeAuditEvent({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        action: AUDIT_ACTIONS.USER_MEMBERSHIP_CHANGE,
        entityType: "user",
        entityId: userId,
        summary: existing.username + (body.isMaster ? " granted master" : " removed master"),
        before: { isMaster: existing.is_master },
        after: { isMaster: body.isMaster },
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
        summary: existing.username + (body.active ? " reactivated" : " deactivated"),
        before: { active: existing.active },
        after: { active: body.active },
      });
    }

    if (body.password != null) {
      await setUserPassword(userId, String(body.password || ""));
      const seeded = existing.username.toLowerCase() === "master";
      await writeAuditEvent({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        action: seeded ? AUDIT_ACTIONS.USER_MASTER_PASSWORD_RESET : AUDIT_ACTIONS.USER_PASSWORD_RESET,
        entityType: "user",
        entityId: userId,
        summary: "Reset password for " + existing.username,
        after: { passwordChanged: true },
      });
    }

    if (Array.isArray(body.memberships)) {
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
          allowedTabs: row.allowedTabs == null ? undefined : sanitizeGrantableTabIds(row.allowedTabs),
          userType: row.userType,
          slsmanCodes: row.slsmanCodes,
        });
      }
      await replaceMembershipsDetailed(
        userId,
        items.map(function (row) {
          return { tenantId: row.tenantId, role: row.role, allowedTabs: row.allowedTabs };
        })
      );
      await saveMembershipSalesmanScopes(userId, items);
      const afterMemberships = await listMembershipTenants(userId);
      await writeAuditEvent({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : items[0] ? items[0].tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        action: AUDIT_ACTIONS.USER_MEMBERSHIP_CHANGE,
        entityType: "user",
        entityId: userId,
        summary: "Updated tenant memberships for " + existing.username,
        before: {
          memberships: beforeMemberships.map(function (m) {
            return { tenantId: m.tenantId, tenantName: m.tenantName, role: m.role };
          }),
        },
        after: {
          memberships: afterMemberships.map(function (m) {
            return { tenantId: m.tenantId, tenantName: m.tenantName, role: m.role };
          }),
        },
      });
    } else if (Array.isArray(body.tenantIds)) {
      const tenantIds = parseStringIds(body.tenantIds);
      const items = tenantIds.map(function (tenantId) {
        return { tenantId: tenantId, role: body.role ? String(body.role) : undefined };
      });
      await replaceMembershipsDetailed(userId, items);
    }

    if (Array.isArray(body.allowedTabs)) {
      const wantedTenant = String(body.tenantId || "");
      const nextTabs = sanitizeGrantableTabIds(body.allowedTabs);
      const tenantId = await setUserAllowedTabs(userId, wantedTenant, nextTabs);
      await auditTabPermissionsSave({
        request: request,
        tenantId: tenantId,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        entityId: userId,
        summary: "Updated tab permissions for " + existing.username,
        after: { allowedTabs: displayAllowedTabs(nextTabs) },
      });
    }

    if (body.crm && typeof body.crm === "object") {
      const crm = body.crm as { tenantId?: string; role?: string; slsmanCodes?: unknown };
      const tenantId = String(crm.tenantId || "").trim();
      if (!tenantId) throw new Error("crm.tenantId is required");
      // saveUserCrmBook → planUserMappings + replaceUserCrmSalesman (existing CRM ACL).
      const after = await saveUserCrmBook({
        userId: userId,
        tenantId: tenantId,
        role: crm.role,
        slsmanCodes: crm.slsmanCodes,
      });
      await writeAuditEvent({
        request: request,
        tenantId: tenantId,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        action: AUDIT_ACTIONS.CRM_USER_SALESMAN_CHANGE,
        entityType: "crm_user_salesman",
        entityId: userId,
        summary: "Updated CRM book role for " + existing.username,
        after: after,
      });
    }

    const detail = await loadDetail(userId);
    return NextResponse.json({ ok: true, ...(detail || {}) });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to update user" }, { status: 400 });
  }
}
