/**
 * UC8 tenantSelection guards.
 * Select-tenant API: uuid or company tag must be in public.memberships.
 * JWT update: only 'all' or a membership uuid — tags and foreign ids are ignored.
 */

import { isUuid } from "../dashboards/ids";
import { ALL_TENANTS_SELECTION, FORBIDDEN_TENANT } from "../tenantScopeConstants";

export { FORBIDDEN_TENANT, SELECT_TENANT_API_PATH } from "../tenantScopeConstants";

export type SelectableMembership = {
  tenantId: string;
  tenantCompanyTag?: string | null;
  companyTag?: string | null;
};

type MembershipsReader = (userId: string) => Promise<SelectableMembership[]>;
let membershipsReaderForTests: MembershipsReader | null = null;

export function setSelectTenantMembershipsForTests(reader: MembershipsReader | null) {
  membershipsReaderForTests = reader;
}

export async function loadSelectTenantMemberships(
  userId: string,
  fallback: (userId: string) => Promise<SelectableMembership[]>
): Promise<SelectableMembership[]> {
  if (membershipsReaderForTests) return membershipsReaderForTests(userId);
  return fallback(userId);
}

export type SelectTenantOk = {
  ok: true;
  tenantSelection: string;
  tenantId: string | null;
  tag: string | null;
};

export type SelectTenantDenied = {
  ok: false;
  error: typeof FORBIDDEN_TENANT;
  status: 403;
};

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function normalizeTenantSelection(value: unknown): string {
  return str(value);
}

export function requestedSelectTenantValue(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const rec = body as Record<string, unknown>;
  return (
    normalizeTenantSelection(rec.tenantSelection) ||
    normalizeTenantSelection(rec.tenantId) ||
    normalizeTenantSelection(rec.tenant) ||
    normalizeTenantSelection(rec.companyTag)
  );
}

export function matchMembershipTenantSelection(
  requested: string,
  memberships: SelectableMembership[]
): { tenantId: string; tag: string } | null {
  const wanted = normalizeTenantSelection(requested);
  if (!wanted || wanted.toLowerCase() === ALL_TENANTS_SELECTION) return null;
  const lower = wanted.toLowerCase();
  const list = Array.isArray(memberships) ? memberships : [];
  for (let i = 0; i < list.length; i++) {
    const id = str(list[i].tenantId);
    const tag = str(list[i].tenantCompanyTag || list[i].companyTag);
    if (id && id === wanted) return { tenantId: id, tag: tag };
    if (tag && (tag === wanted || tag.toLowerCase() === lower)) {
      return { tenantId: id, tag: tag };
    }
  }
  return null;
}

/** 'all' is only for users with 2+ memberships who are not Master and not Demo. */
export function canSelectAllTenants(opts: {
  isMaster?: boolean;
  forceDemo?: boolean;
  membershipCount: number;
}): boolean {
  return !opts.isMaster && !opts.forceDemo && Number(opts.membershipCount) >= 2;
}

/**
 * Select-tenant server route. Uuid or tag must be in memberships.
 * 'all' is allowed only for multi-tenant, non-Master, non-demo users.
 */
export function validateSelectTenantRequest(opts: {
  requested: unknown;
  memberships: SelectableMembership[];
  isMaster?: boolean;
  forceDemo?: boolean;
}): SelectTenantOk | SelectTenantDenied {
  const requested = normalizeTenantSelection(opts.requested);
  const memberships = Array.isArray(opts.memberships) ? opts.memberships : [];
  if (!requested) {
    return { ok: false, error: FORBIDDEN_TENANT, status: 403 };
  }
  if (requested.toLowerCase() === ALL_TENANTS_SELECTION) {
    if (!canSelectAllTenants({ isMaster: opts.isMaster, forceDemo: opts.forceDemo, membershipCount: memberships.length })) {
      return { ok: false, error: FORBIDDEN_TENANT, status: 403 };
    }
    return { ok: true, tenantSelection: ALL_TENANTS_SELECTION, tenantId: null, tag: null };
  }
  const match = matchMembershipTenantSelection(requested, memberships);
  if (!match || !match.tenantId) {
    return { ok: false, error: FORBIDDEN_TENANT, status: 403 };
  }
  return {
    ok: true,
    tenantSelection: match.tenantId,
    tenantId: match.tenantId,
    tag: match.tag,
  };
}

/**
 * JWT trigger==='update' defense in depth.
 * Accept only 'all' (2+ memberships, not Master, not Demo) or a uuid that is
 * in memberships. Tags, foreign ids, and forged 'all' keep the previous value.
 */
export function sanitizeJwtTenantSelection(
  requested: unknown,
  membershipIds: string[],
  previous: string | null | undefined,
  opts?: { isMaster?: boolean; forceDemo?: boolean }
): string | null {
  const prev = str(previous) || null;
  const raw = normalizeTenantSelection(requested);
  if (!raw) return prev;
  const ids = Array.isArray(membershipIds) ? membershipIds : [];
  if (raw.toLowerCase() === ALL_TENANTS_SELECTION) {
    if (
      !canSelectAllTenants({
        isMaster: opts && opts.isMaster,
        forceDemo: opts && opts.forceDemo,
        membershipCount: ids.length,
      })
    ) {
      return prev;
    }
    return ALL_TENANTS_SELECTION;
  }
  if (!isUuid(raw)) return prev;
  for (let i = 0; i < ids.length; i++) {
    if (str(ids[i]) === raw) return raw;
  }
  return prev;
}
