import { NextResponse } from "next/server";
import { requireAskMikeAdminApi } from "../../../../lib/auth/askMikeAdminGate";
import { parseStringIds } from "../../../../lib/admin/userMaster";
import { adminActorIsMaster, adminUserWriteErrorResponse, bodyHasEmail } from "../../../../lib/admin/userEmailWrite";
import {
  attachUserSalesmanScopes,
  attachViewCostMarginToUsers,
  catalogPayload,
  saveMembershipSalesmanScopes,
  validateMembershipSalesmanScopes,
  serializeListedUsers,
  serializeTenants,
} from "../../../../lib/admin/userMasterLoad";
import { loadAvailableSalesmanCodes } from "../../../../lib/auth/userSalesmanScope";
import {
  AUDIT_ACTIONS,
  auditTabPermissionsSave,
  auditUserActiveChange,
  auditUserEmailChange,
  auditUserMasterChange,
  auditUserMembershipChange,
  writeAuditEvent,
} from "../../../../lib/audit";
import {
  findUserById,
  listActiveTenants,
  listMembershipTenants,
  listUsersWithMemberships,
  replaceMembershipsDetailed,
  resolveAdminUserEmailWrite,
  setUserActive,
  setUserAllowedTabs,
  setUserEmail,
  setUserMasterFlag,
  setUserPassword,
} from "../../../../lib/auth/users";
import { displayAllowedTabs, sanitizeGrantableTabIds } from "../../../../lib/nav/tabs";
import { internalErrorResponse } from "../../../../lib/http/internalError";
import { getFieldSql, SELF_USER_WRITE_ERROR, selfUserWriteError } from "../../../../lib/auth/fieldPermissions";
import {
  membershipsHaveViewCostMargin,
  requestTouchesViewCostMargin,
  saveMembershipViewCostMargins,
} from "../../../../lib/service/costMarginAccess";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function userIdFrom(params: { id?: string }) {
  return String((params && params.id) || "").trim();
}

async function loadDetail(userId: string) {
  const [listedUsers, tenants] = await Promise.all([listUsersWithMemberships(), listActiveTenants()]);
  const allUsers = await attachViewCostMarginToUsers(await attachUserSalesmanScopes(listedUsers));
  let listed = null as (typeof allUsers)[number] | null;
  for (let i = 0; i < allUsers.length; i++) {
    if (allUsers[i].id === userId) {
      listed = allUsers[i];
      break;
    }
  }
  if (!listed) return null;
  const availableSlsmanByTenant: Record<string, { slsman: string; name: string }[]> = {};
  await Promise.all(
    tenants.map(async function (tenant) {
      availableSlsmanByTenant[tenant.id] = await loadAvailableSalesmanCodes(tenant.company_tag);
    })
  );
  return {
    user: serializeListedUsers([listed])[0],
    tenants: serializeTenants(tenants),
    availableSlsmanByTenant: availableSlsmanByTenant,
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
    return internalErrorResponse(e, "admin/users/id");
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
    let nextEmail: string | null | undefined;
    if (bodyHasEmail(body)) {
      nextEmail = await resolveAdminUserEmailWrite({
        actorIsMaster: await adminActorIsMaster(),
        email: body.email,
      });
    }
    const existing = await findUserById(userId);
    if (!existing) return NextResponse.json({ error: "User not found" }, { status: 404 });
    if (requestTouchesViewCostMargin(body)) {
      const selfErr = selfUserWriteError(scoped.userId, userId);
      if (selfErr) return NextResponse.json({ error: SELF_USER_WRITE_ERROR }, { status: 403 });
    }
    const beforeMemberships = await listMembershipTenants(existing.id);

    if (nextEmail !== undefined) {
      const beforeEmail = existing.email;
      await setUserEmail(userId, nextEmail);
      await auditUserEmailChange({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        targetUserId: userId,
        targetUsername: existing.username,
        beforeEmail: beforeEmail,
        afterEmail: nextEmail,
      });
    }

    if (typeof body.isMaster === "boolean") {
      await setUserMasterFlag(userId, body.isMaster);
      const storedMaster = await findUserById(userId);
      await auditUserMasterChange({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        targetUserId: userId,
        targetUsername: existing.username,
        beforeIsMaster: existing.is_master,
        afterIsMaster: storedMaster ? storedMaster.is_master : false,
      });
    }

    if (typeof body.active === "boolean") {
      await setUserActive(userId, body.active);
      await auditUserActiveChange({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        targetUserId: userId,
        targetUsername: existing.username,
        beforeActive: existing.active,
        afterActive: body.active,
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
        viewCostMargin?: boolean | null;
      }[] = [];
      for (let i = 0; i < body.memberships.length; i++) {
        const row = body.memberships[i] as {
          tenantId?: string;
          role?: string;
          allowedTabs?: unknown;
          userType?: string;
          slsmanCodes?: unknown;
          viewCostMargin?: unknown;
        };
        const tenantId = String((row && row.tenantId) || "").trim();
        if (!tenantId) continue;
        const item: (typeof items)[number] = {
          tenantId: tenantId,
          role: row.role,
          allowedTabs: row.allowedTabs == null ? undefined : sanitizeGrantableTabIds(row.allowedTabs),
          userType: row.userType,
          slsmanCodes: row.slsmanCodes,
        };
        if (Object.prototype.hasOwnProperty.call(row, "viewCostMargin")) {
          item.viewCostMargin = row.viewCostMargin == null ? null : !!row.viewCostMargin;
        }
        items.push(item);
      }
      const beforeScoped = await attachUserSalesmanScopes([
        {
          id: existing.id,
          username: existing.username,
          active: existing.active,
          isMaster: existing.is_master,
          email: existing.email,
          memberships: beforeMemberships,
        },
      ]);
      await validateMembershipSalesmanScopes(userId, items);
      await replaceMembershipsDetailed(
        userId,
        items.map(function (row) {
          return { tenantId: row.tenantId, role: row.role, allowedTabs: row.allowedTabs };
        })
      );
      await saveMembershipSalesmanScopes(userId, items);
      const afterStored = await listMembershipTenants(userId);
      const afterScoped = await attachUserSalesmanScopes([
        {
          id: existing.id,
          username: existing.username,
          active: existing.active,
          isMaster: existing.is_master,
          email: existing.email,
          memberships: afterStored,
        },
      ]);
      await auditUserMembershipChange({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : items[0] ? items[0].tenantId : null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        targetUserId: userId,
        targetUsername: existing.username,
        beforeMemberships: beforeScoped[0] ? beforeScoped[0].memberships : beforeMemberships,
        afterMemberships: afterScoped[0] ? afterScoped[0].memberships : afterStored,
      });
      if (membershipsHaveViewCostMargin(items)) {
        await saveMembershipViewCostMargins(getFieldSql(), scoped.userId, userId, items);
      }
    } else if (Array.isArray(body.tenantIds)) {
      const tenantIds = parseStringIds(body.tenantIds);
      const items = tenantIds.map(function (tenantId) {
        return { tenantId: tenantId, role: body.role ? String(body.role) : undefined };
      });
      await replaceMembershipsDetailed(userId, items);
      const afterStored = await listMembershipTenants(userId);
      await auditUserMembershipChange({
        request: request,
        tenantId: scoped.tenant ? scoped.tenant.tenantId : tenantIds[0] || null,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        targetUserId: userId,
        targetUsername: existing.username,
        beforeMemberships: beforeMemberships,
        afterMemberships: afterStored,
      });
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

    if (Object.prototype.hasOwnProperty.call(body, "viewCostMargin")) {
      const tenantId = String(
        body.tenantId || (beforeMemberships[0] && beforeMemberships[0].tenantId) || ""
      );
      await saveMembershipViewCostMargins(getFieldSql(), scoped.userId, userId, [
        { tenantId: tenantId, viewCostMargin: body.viewCostMargin == null ? null : !!body.viewCostMargin },
      ]);
    }

    const detail = await loadDetail(userId);
    return NextResponse.json({ ok: true, ...(detail || {}) });
  } catch (e: any) {
    return adminUserWriteErrorResponse(e, "Failed to update user");
  }
}
