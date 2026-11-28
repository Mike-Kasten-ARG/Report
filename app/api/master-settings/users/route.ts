import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import { adminActorIsMaster, adminUserWriteErrorResponse, bodyHasEmail } from "../../../lib/admin/userEmailWrite";
import {
  createEndUser,
  findUserById,
  listActiveTenants,
  listMembershipTenants,
  listUsersWithMemberships,
  resolveAdminUserEmailWrite,
  setEndUserActive,
  setEndUserAllowedTabs,
  setEndUserMemberships,
  setEndUserPassword,
  setUserEmail,
} from "../../../lib/auth/users";
import { collectTenantIds } from "../../../lib/auth/sessionTenants";
import { DEFAULT_MEMBERSHIP_ROLE, MEMBERSHIP_ROLES } from "../../../lib/auth/roles";
import { displayAllowedTabs, GRANTABLE_TABS, sanitizeGrantableTabIds } from "../../../lib/nav/tabs";
import {
  AUDIT_ACTIONS,
  auditTabPermissionsSave,
  auditUserActiveChange,
  auditUserEmailChange,
  auditUserMembershipChange,
  writeAuditEvent,
} from "../../../lib/audit";
import { clientError } from "../../../lib/http/curatedRouteError";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { SELF_USER_WRITE_ERROR, selfUserWriteError } from "../../../lib/auth/fieldPermissions";
import { requestTouchesViewCostMargin } from "../../../lib/service/costMarginAccess";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function serializeUser(user: {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  email?: string | null;
  memberships: {
    tenantId: string;
    tenantName: string;
    tenantCompanyTag: string;
    role: string;
    allowedTabs: string[] | null;
  }[];
}) {
  return {
    id: user.id,
    username: user.username,
    active: user.active,
    email: user.email || null,
    memberships: user.memberships.map(function (m) {
      return {
        tenantId: m.tenantId,
        tenantName: m.tenantName,
        tenantCompanyTag: m.tenantCompanyTag,
        role: m.role,
        allowedTabs: displayAllowedTabs(m.allowedTabs),
      };
    }),
  };
}

function parseAllowedTabsBody(value: unknown) {
  if (value == null) return undefined as undefined;
  if (!Array.isArray(value)) throw clientError(400, "allowedTabs must be an array");
  return sanitizeGrantableTabIds(value);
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
      grantableTabs: GRANTABLE_TABS.map(function (tab) {
        return { id: tab.id, name: tab.name };
      }),
    });
  } catch (e: any) {
    return internalErrorResponse(e, "master-settings/users");
  }
}

export async function POST(request: Request) {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const tenantIds = collectTenantIds({ tenantId: body.tenantId, tenantIds: body.tenantIds });
    const role = String(body.role || DEFAULT_MEMBERSHIP_ROLE);
    const username = String(body.username || "");
    const allowedTabs = parseAllowedTabsBody(body.allowedTabs);
    const email = bodyHasEmail(body)
      ? await resolveAdminUserEmailWrite({
          actorIsMaster: await adminActorIsMaster(),
          email: body.email,
        })
      : undefined;
    const user = await createEndUser({
      username: username,
      password: String(body.password || ""),
      tenantIds: tenantIds,
      role: role,
      allowedTabs: allowedTabs,
      email: email,
    });
    await writeAuditEvent({
      request: request,
      tenantId: tenantIds[0] || null,
      actorUserId: gated.userId,
      actorUsername: gated.username,
      action: AUDIT_ACTIONS.USER_CREATE,
      entityType: "user",
      entityId: user.id,
      summary: "Created user " + user.username,
      after: {
        username: user.username,
        tenantId: tenantIds[0] || null,
        tenantIds: tenantIds,
        role: role,
        active: true,
        isMaster: false,
        passwordSet: true,
        allowedTabs: allowedTabs == null ? null : allowedTabs,
      },
    });
    if (email !== undefined) {
      await auditUserEmailChange({
        request: request,
        tenantId: tenantIds[0] || null,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        targetUserId: user.id,
        targetUsername: user.username,
        beforeEmail: null,
        afterEmail: user.email,
      });
    }
    return NextResponse.json({
      ok: true,
      user: { id: user.id, username: user.username, active: user.active, isMaster: false, email: user.email },
    });
  } catch (e: any) {
    return adminUserWriteErrorResponse(e, "Failed to create user");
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
      const selfErr = selfUserWriteError(gated.userId, userId);
      if (selfErr) return NextResponse.json({ error: SELF_USER_WRITE_ERROR }, { status: 403 });
    }
    const memberships = await listMembershipTenants(existing.id);
    const tenantId = memberships.length ? memberships[0].tenantId : null;
    if (nextEmail !== undefined) {
      const beforeEmail = existing ? existing.email : null;
      await setUserEmail(userId, nextEmail);
      await auditUserEmailChange({
        request: request,
        tenantId: tenantId,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        targetUserId: userId,
        targetUsername: existing ? existing.username : userId,
        beforeEmail: beforeEmail,
        afterEmail: nextEmail,
      });
    }
    if (typeof body.active === "boolean") {
      await setEndUserActive(userId, body.active);
      await auditUserActiveChange({
        request: request,
        tenantId: tenantId,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        targetUserId: userId,
        targetUsername: existing && existing.username ? existing.username : userId,
        beforeActive: existing ? existing.active : null,
        afterActive: body.active,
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
    if (Array.isArray(body.tenantIds)) {
      const tenantIds = collectTenantIds({ tenantIds: body.tenantIds });
      const afterMemberships = await setEndUserMemberships(userId, tenantIds, body.role ? String(body.role) : undefined);
      await auditUserMembershipChange({
        request: request,
        tenantId: tenantIds[0] || tenantId,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        targetUserId: userId,
        targetUsername: existing && existing.username ? existing.username : userId,
        beforeMemberships: memberships,
        afterMemberships: afterMemberships,
      });
    }
    if (Array.isArray(body.allowedTabs)) {
      const wantedTenant = String(body.tenantId || tenantId || "");
      const nextTabs = sanitizeGrantableTabIds(body.allowedTabs);
      let previousTabs: string[] | null = null;
      for (let i = 0; i < memberships.length; i++) {
        if (!wantedTenant || memberships[i].tenantId === wantedTenant) {
          previousTabs = memberships[i].allowedTabs;
          break;
        }
      }
      await setEndUserAllowedTabs(userId, wantedTenant, nextTabs);
      await auditTabPermissionsSave({
        request: request,
        tenantId: wantedTenant || tenantId || null,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        entityId: userId,
        summary: "Updated tab permissions for " + (existing && existing.username ? existing.username : userId),
        before: { allowedTabs: displayAllowedTabs(previousTabs) },
        after: { allowedTabs: displayAllowedTabs(nextTabs) },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return adminUserWriteErrorResponse(e, "Failed to update user");
  }
}
