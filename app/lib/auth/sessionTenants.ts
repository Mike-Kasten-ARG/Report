/**
 * Membership-filtered tenant list for the signed-in user.
 * Coder 5 Tenant filter MUST consume this shape (GET /api/auth/tenants and
 * session.user.tenants). Display mapping like YB → Y&B is Coder 5 — this
 * layer returns tenants.name + tenants.company_tag as stored.
 */

export type SessionTenantOpt = {
  id: string;
  name: string;
  companyTag: string;
};

export type ExistingMembershipRole = {
  tenantId: string;
  role: string;
};

export type MembershipReplacePlanItem = {
  tenantId: string;
  role: string;
  isNew: boolean;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function uniqueStringIds(value: unknown): string[] {
  if (value == null) return [];
  const raw = Array.isArray(value) ? value : [value];
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const id = str(raw[i]);
    if (!id) continue;
    let seen = false;
    for (let j = 0; j < out.length; j++) {
      if (out[j] === id) {
        seen = true;
        break;
      }
    }
    if (!seen) out.push(id);
  }
  return out;
}

/** Accept tenantIds[] and/or a legacy single tenantId. */
export function collectTenantIds(input: { tenantId?: unknown; tenantIds?: unknown }): string[] {
  const fromList = uniqueStringIds(input.tenantIds);
  const one = str(input.tenantId);
  if (!one) return fromList;
  return uniqueStringIds([one].concat(fromList));
}

export function toSessionTenant(row: {
  id: string;
  name?: string | null;
  company_tag?: string | null;
  companyTag?: string | null;
}): SessionTenantOpt | null {
  const id = str(row.id);
  const companyTag = str(row.companyTag) || str(row.company_tag);
  if (!id || !companyTag) return null;
  return {
    id: id,
    name: str(row.name) || companyTag,
    companyTag: companyTag,
  };
}

export function sessionTenantsFromRows(
  rows: {
    id: string;
    name?: string | null;
    company_tag?: string | null;
    companyTag?: string | null;
  }[]
): SessionTenantOpt[] {
  const out: SessionTenantOpt[] = [];
  for (let i = 0; i < rows.length; i++) {
    const tenant = toSessionTenant(rows[i]);
    if (tenant) out.push(tenant);
  }
  return out;
}

export function tenantIdsFromTenants(tenants: SessionTenantOpt[]): string[] {
  const ids: string[] = [];
  for (let i = 0; i < tenants.length; i++) ids.push(tenants[i].id);
  return ids;
}

export function parseSessionTenants(value: unknown): SessionTenantOpt[] {
  if (!Array.isArray(value)) return [];
  return sessionTenantsFromRows(value as { id: string; name?: string; companyTag?: string; company_tag?: string }[]);
}

export function findSessionTenant(
  tenants: SessionTenantOpt[],
  tenantId: string | null | undefined
): SessionTenantOpt | null {
  const wanted = str(tenantId);
  if (!wanted) return null;
  for (let i = 0; i < tenants.length; i++) {
    if (tenants[i].id === wanted) return tenants[i];
  }
  return null;
}

/**
 * Kept tenants retain their stored membership.role. Newly attached tenants
 * get newRole. Used so User Master / admin multi-attach does not wipe roles.
 */
export function planMembershipReplace(opts: {
  existing: ExistingMembershipRole[];
  nextTenantIds: string[];
  newRole: string;
}): MembershipReplacePlanItem[] {
  const existingById: Record<string, string> = {};
  for (let i = 0; i < opts.existing.length; i++) {
    const id = str(opts.existing[i].tenantId);
    if (!id) continue;
    existingById[id] = str(opts.existing[i].role);
  }
  const next = uniqueStringIds(opts.nextTenantIds);
  const out: MembershipReplacePlanItem[] = [];
  for (let i = 0; i < next.length; i++) {
    const tenantId = next[i];
    const prev = existingById[tenantId];
    if (prev) {
      out.push({ tenantId: tenantId, role: prev, isNew: false });
    } else {
      out.push({ tenantId: tenantId, role: opts.newRole, isNew: true });
    }
  }
  return out;
}

/** Canonical Coder 5 payload for GET /api/auth/tenants. */
export function serializeAuthTenantsPayload(opts: {
  tenants: SessionTenantOpt[];
  activeTenantId: string | null | undefined;
  isMaster: boolean;
}) {
  const tenants = opts.tenants;
  const activeTenantId = str(opts.activeTenantId) || null;
  return {
    tenants: tenants,
    tenantIds: tenantIdsFromTenants(tenants),
    activeTenantId: activeTenantId,
    activeTenant: findSessionTenant(tenants, activeTenantId),
    isMaster: !!opts.isMaster,
  };
}
