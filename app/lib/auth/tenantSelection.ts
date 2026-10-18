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
    if (opts.isMaster || opts.forceDemo || memberships.length < 2) {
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
 * Accept only 'all' or a uuid that is in memberships. Tags and foreign ids
 * keep the previous tenantSelection.
 */
export function sanitizeJwtTenantSelection(
  requested: unknown,
  membershipIds: string[],
  previous: string | null | undefined
): string | null {
  const prev = str(previous) || null;
  const raw = normalizeTenantSelection(requested);
  if (!raw) return prev;
  if (raw.toLowerCase() === ALL_TENANTS_SELECTION) return ALL_TENANTS_SELECTION;
  if (!isUuid(raw)) return prev;
  const ids = Array.isArray(membershipIds) ? membershipIds : [];
  for (let i = 0; i < ids.length; i++) {
    if (str(ids[i]) === raw) return raw;
  }
  return prev;
}
