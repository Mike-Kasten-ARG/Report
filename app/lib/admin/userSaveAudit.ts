/**
 * Diff helpers for admin user-save audits. The editor always PATCHes
 * isMaster / active / memberships; write audit rows only when the value
 * actually changed (same idea as user.email_change).
 */

import { parseTenantUserType } from "../auth/userTypes";

export type MembershipAuditInput = {
  tenantId?: unknown;
  tenantName?: unknown;
  role?: unknown;
  allowedTabs?: unknown;
  userType?: unknown;
  slsmanCodes?: unknown;
};

export type MembershipAuditSnap = {
  tenantId: string;
  tenantName: string;
  role: string;
  allowedTabs: string[] | null;
  userType: string;
  slsmanCodes: string[];
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function auditBooleanChanged(before: unknown, after: unknown) {
  return !!before !== !!after;
}

function snapStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = str(value[i]);
    if (item) out.push(item);
  }
  out.sort();
  return out;
}

/** null = all grantable tabs; [] = none. Those stay distinct. */
function snapAllowedTabs(value: unknown): string[] | null {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  return snapStringList(value);
}

function sameStringList(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

export function membershipAuditSnap(
  memberships: MembershipAuditInput[] | null | undefined
): MembershipAuditSnap[] {
  const list = Array.isArray(memberships) ? memberships : [];
  const rows: MembershipAuditSnap[] = [];
  for (let i = 0; i < list.length; i++) {
    const tenantId = str(list[i].tenantId);
    // Blank tenantId is not a membership — the editor/API skip those rows
    // the same way, so they are not a grant, revoke, or scope change.
    if (!tenantId) continue;
    rows.push({
      tenantId: tenantId,
      tenantName: str(list[i].tenantName),
      role: str(list[i].role),
      allowedTabs: snapAllowedTabs(list[i].allowedTabs),
      userType: parseTenantUserType(list[i].userType),
      slsmanCodes: snapStringList(list[i].slsmanCodes),
    });
  }
  rows.sort(function (a, b) {
    if (a.tenantId < b.tenantId) return -1;
    if (a.tenantId > b.tenantId) return 1;
    if (a.role < b.role) return -1;
    if (a.role > b.role) return 1;
    return 0;
  });
  return rows;
}

/**
 * Overlay fields the editor just wrote (tabs / userType / slsmanCodes)
 * onto the stored membership rows so after-state includes them even when
 * listMembershipTenants does not return scope columns.
 */
export function overlayMembershipAuditFields(
  stored: MembershipAuditInput[] | null | undefined,
  items: MembershipAuditInput[] | null | undefined
): MembershipAuditInput[] {
  const rows = Array.isArray(stored) ? stored : [];
  const writes = Array.isArray(items) ? items : [];
  const byId: Record<string, MembershipAuditInput> = {};
  for (let i = 0; i < writes.length; i++) {
    const tenantId = str(writes[i].tenantId);
    if (tenantId) byId[tenantId] = writes[i];
  }
  const out: MembershipAuditInput[] = [];
  for (let i = 0; i < rows.length; i++) {
    const tenantId = str(rows[i].tenantId);
    const item = tenantId ? byId[tenantId] : null;
    const next: MembershipAuditInput = {
      tenantId: rows[i].tenantId,
      tenantName: rows[i].tenantName,
      role: rows[i].role,
      allowedTabs: rows[i].allowedTabs,
      userType: rows[i].userType,
      slsmanCodes: rows[i].slsmanCodes,
    };
    if (item) {
      if (item.role !== undefined && str(item.role)) next.role = item.role;
      if (item.allowedTabs !== undefined) next.allowedTabs = item.allowedTabs;
      if (item.userType !== undefined) next.userType = item.userType;
      if (item.slsmanCodes !== undefined) next.slsmanCodes = item.slsmanCodes;
    }
    out.push(next);
  }
  return out;
}

/** Tenant, role, tabs, and salesman scope. Display name is not a membership change. */
export function membershipsAuditChanged(before: MembershipAuditSnap[], after: MembershipAuditSnap[]) {
  const left = Array.isArray(before) ? before : [];
  const right = Array.isArray(after) ? after : [];
  if (left.length !== right.length) return true;
  for (let i = 0; i < left.length; i++) {
    if (left[i].tenantId !== right[i].tenantId) return true;
    if (left[i].role !== right[i].role) return true;
    if (left[i].userType !== right[i].userType) return true;
    const leftTabs = left[i].allowedTabs;
    const rightTabs = right[i].allowedTabs;
    if (leftTabs == null && rightTabs == null) {
      // both all-tabs
    } else if (leftTabs == null || rightTabs == null) {
      return true;
    } else if (!sameStringList(leftTabs, rightTabs)) {
      return true;
    }
    if (!sameStringList(left[i].slsmanCodes, right[i].slsmanCodes)) return true;
  }
  return false;
}
