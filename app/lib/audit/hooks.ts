import {
  auditBooleanChanged,
  membershipAuditSnap,
  membershipsAuditChanged,
} from "../admin/userSaveAudit";
import { userEmailAuditPayload } from "../auth/userEmail";
import { AUDIT_ACTIONS } from "./actions";
import { writeAuditEvent, type WriteAuditEventInput } from "./write";

type HookInput = Omit<WriteAuditEventInput, "action" | "entityType"> & {
  entityType?: string;
};

/**
 * ---------------------------------------------------------------------------
 * Coder 2 — GL Budgets import + budget settings
 * ---------------------------------------------------------------------------
 * Do NOT insert into audit_events yourself. After a successful import:
 *
 *   import { auditGlBudgetsImport } from "../../lib/audit";
 *
 *   await auditGlBudgetsImport({
 *     request: request,
 *     tenantId: tenant.tenantId,
 *     actorUserId: tenant.userId,
 *     actorUsername: tenant.username,
 *     entityId: periodOrBatchId,           // optional
 *     summary: "Imported GL budgets from " + fileName + " (" + rowCount + " rows)",
 *     after: { fileName: fileName, rowCount: rowCount, period: period },
 *   });
 *
 * After budget settings writes (thresholds, mappings, etc.):
 *
 *   import { auditGlBudgetSettingsSave } from "../../lib/audit";
 *
 *   await auditGlBudgetSettingsSave({
 *     request: request,
 *     tenantId: tenant.tenantId,
 *     actorUserId: tenant.userId,
 *     actorUsername: tenant.username,
 *     entityId: "settings",
 *     summary: "Updated GL budget settings",
 *     before: previousSettings,
 *     after: nextSettings,
 *   });
 *
 * Action keys: "gl.budgets.import" and "gl.budget_settings.save".
 * Hook the import / settings API routes when they land; this PR does not
 * add those endpoints.
 */
export async function auditGlBudgetsImport(input: HookInput) {
  return writeAuditEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: AUDIT_ACTIONS.GL_BUDGETS_IMPORT,
    entityType: input.entityType || "gl_budget",
    entityId: input.entityId,
    summary: input.summary,
    before: input.before,
    after: input.after,
    request: input.request,
    ip: input.ip,
    userAgent: input.userAgent,
  });
}

export async function auditGlBudgetSettingsSave(input: HookInput) {
  return writeAuditEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: AUDIT_ACTIONS.GL_BUDGET_SETTINGS_SAVE,
    entityType: input.entityType || "gl_budget_settings",
    entityId: input.entityId,
    summary: input.summary,
    before: input.before,
    after: input.after,
    request: input.request,
    ip: input.ip,
    userAgent: input.userAgent,
  });
}

/**
 * ---------------------------------------------------------------------------
 * Coder 3 — per-tab permissions
 * ---------------------------------------------------------------------------
 * No tab-permissions save API exists yet. When it does, call this after a
 * successful write (likely PATCH /api/master-settings/users or a new
 * /api/master-settings/permissions route). Do NOT insert into audit_events
 * directly.
 *
 *   import { auditTabPermissionsSave } from "../../lib/audit";
 *
 *   await auditTabPermissionsSave({
 *     request: request,
 *     tenantId: membershipTenantId,        // or null if master-global
 *     actorUserId: gated.userId,
 *     actorUsername: gated.username,
 *     entityId: targetUserId,
 *     summary: "Updated tab permissions for " + targetUsername,
 *     before: previousTabs,
 *     after: nextTabs,
 *   });
 *
 * Action key: "tab.permissions.save".
 * A comment hook also lives on PATCH /api/master-settings/users.
 */
export async function auditTabPermissionsSave(input: HookInput) {
  return writeAuditEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: AUDIT_ACTIONS.TAB_PERMISSIONS_SAVE,
    entityType: input.entityType || "tab_permissions",
    entityId: input.entityId,
    summary: input.summary,
    before: input.before,
    after: input.after,
    request: input.request,
    ip: input.ip,
    userAgent: input.userAgent,
  });
}

/**
 * users.email change. Never stores the full address — only a mask plus
 * changed/cleared. No-ops when the value did not change.
 */
export async function auditUserEmailChange(input: {
  request?: Request;
  tenantId?: string | null;
  actorUserId?: string | null;
  actorUsername?: string | null;
  targetUserId: string;
  targetUsername?: string | null;
  beforeEmail: unknown;
  afterEmail: unknown;
}) {
  const snap = userEmailAuditPayload(input.beforeEmail, input.afterEmail);
  if (!snap.changed) return;
  const who = String(input.targetUsername || input.targetUserId || "user").trim() || "user";
  return writeAuditEvent({
    request: input.request,
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: AUDIT_ACTIONS.USER_EMAIL_CHANGE,
    entityType: "user",
    entityId: input.targetUserId,
    summary: snap.cleared ? "Cleared email for " + who : "Updated email for " + who,
    before: snap.before,
    after: Object.assign({}, snap.after, {
      keepSid: null,
      revokedAtSec: Math.floor(Date.now() / 1000),
    }),
  });
}

function auditWho(username: unknown, userId: unknown) {
  return String(username || userId || "user").trim() || "user";
}

/**
 * Master flag. No-ops when is_master did not change — the editor always
 * PATCHes the current checkbox.
 */
export async function auditUserMasterChange(input: {
  request?: Request;
  tenantId?: string | null;
  actorUserId?: string | null;
  actorUsername?: string | null;
  targetUserId: string;
  targetUsername?: string | null;
  beforeIsMaster: unknown;
  afterIsMaster: unknown;
}) {
  if (!auditBooleanChanged(input.beforeIsMaster, input.afterIsMaster)) return;
  const who = auditWho(input.targetUsername, input.targetUserId);
  const granted = !!input.afterIsMaster;
  return writeAuditEvent({
    request: input.request,
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: AUDIT_ACTIONS.USER_MEMBERSHIP_CHANGE,
    entityType: "user",
    entityId: input.targetUserId,
    summary: who + (granted ? " granted master" : " removed master"),
    before: { isMaster: !!input.beforeIsMaster },
    after: { isMaster: granted },
  });
}

/**
 * Active flag. No-ops when active did not change — the editor always
 * PATCHes the current status.
 */
export async function auditUserActiveChange(input: {
  request?: Request;
  tenantId?: string | null;
  actorUserId?: string | null;
  actorUsername?: string | null;
  targetUserId: string;
  targetUsername?: string | null;
  beforeActive: unknown;
  afterActive: unknown;
}) {
  if (!auditBooleanChanged(input.beforeActive, input.afterActive)) return;
  const who = auditWho(input.targetUsername, input.targetUserId);
  const next = !!input.afterActive;
  return writeAuditEvent({
    request: input.request,
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: AUDIT_ACTIONS.USER_ACTIVE_CHANGE,
    entityType: "user",
    entityId: input.targetUserId,
    summary: who + (next ? " reactivated" : " deactivated"),
    before: { active: !!input.beforeActive },
    after: { active: next },
  });
}

/**
 * Tenant memberships (tenant, role, allowedTabs, userType, slsmanCodes).
 * No-ops when the set is unchanged — the editor always PATCHes the current list.
 */
export async function auditUserMembershipChange(input: {
  request?: Request;
  tenantId?: string | null;
  actorUserId?: string | null;
  actorUsername?: string | null;
  targetUserId: string;
  targetUsername?: string | null;
  beforeMemberships: Array<{
    tenantId?: unknown;
    tenantName?: unknown;
    role?: unknown;
    allowedTabs?: unknown;
    userType?: unknown;
    slsmanCodes?: unknown;
  }>;
  afterMemberships: Array<{
    tenantId?: unknown;
    tenantName?: unknown;
    role?: unknown;
    allowedTabs?: unknown;
    userType?: unknown;
    slsmanCodes?: unknown;
  }>;
}) {
  const before = membershipAuditSnap(input.beforeMemberships);
  const after = membershipAuditSnap(input.afterMemberships);
  if (!membershipsAuditChanged(before, after)) return;
  const who = auditWho(input.targetUsername, input.targetUserId);
  return writeAuditEvent({
    request: input.request,
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: AUDIT_ACTIONS.USER_MEMBERSHIP_CHANGE,
    entityType: "user",
    entityId: input.targetUserId,
    summary: "Updated tenant memberships for " + who,
    before: { memberships: before },
    after: { memberships: after },
  });
}
