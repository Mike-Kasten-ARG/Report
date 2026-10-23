/**
 * Diff helpers for admin user-save audits. The editor always PATCHes
 * isMaster / active / memberships; write audit rows only when the value
 * actually changed (same idea as user.email_change).
 */

export type MembershipAuditSnap = {
  tenantId: string;
  tenantName: string;
  role: string;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function auditBooleanChanged(before: unknown, after: unknown) {
  return !!before !== !!after;
}

export function membershipAuditSnap(
  memberships: Array<{ tenantId?: unknown; tenantName?: unknown; role?: unknown }> | null | undefined
): MembershipAuditSnap[] {
  const list = Array.isArray(memberships) ? memberships : [];
  const rows: MembershipAuditSnap[] = [];
  for (let i = 0; i < list.length; i++) {
    const tenantId = str(list[i].tenantId);
    if (!tenantId) continue;
    rows.push({
      tenantId: tenantId,
      tenantName: str(list[i].tenantName),
      role: str(list[i].role),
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

/** Tenant + role only. Display name is not a membership change. */
export function membershipsAuditChanged(before: MembershipAuditSnap[], after: MembershipAuditSnap[]) {
  const left = Array.isArray(before) ? before : [];
  const right = Array.isArray(after) ? after : [];
  if (left.length !== right.length) return true;
  for (let i = 0; i < left.length; i++) {
    if (left[i].tenantId !== right[i].tenantId) return true;
    if (left[i].role !== right[i].role) return true;
  }
  return false;
}
