/**
 * Tenant-scoped CRM user grants (public.crm_user_access on BI DATABASE_URL).
 *
 * Product entitlement stays tenant_product_access + Master / forceDemo overrides.
 * This layer is the per-user grant the CRM User Master edits. Missing row is
 * legacy-allow when the tenant already has CRM so nobody loses access before
 * backfill. Explicit enabled=false revokes CRM for that tenant only.
 *
 * Book role / Inform codes stay on LIVE public.crm_user_salesman.
 * No NTE_* ALTER. Do not run against CRM_DATABASE_URL.
 */

import { isForcedDemoUser } from "../demo/forceFlag";
import {
  sessionAllowsDemoProducts,
  sessionAllowsMaster,
  type ProductAccessId,
} from "./productAccess";
import { userVisibleOnTenant } from "./crmSalesmanAdmin";

export const CRM_USER_ACCESS_TABLE = "public.crm_user_access";

export const CRM_USER_ACCESS_SETUP_ERROR =
  "TODO(backend): create public.crm_user_access as the database owner (see app/lib/auth/crmUserAccess.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

export type CrmUserAccessKey = {
  userId: string;
  tenantId: string;
};

export type CrmUserAccessGrant = CrmUserAccessKey & {
  enabled: boolean;
};

export type CrmUserAccessDecisionInput = {
  isMaster?: boolean;
  is_master?: boolean;
  forceDemo?: boolean;
  force_demo?: boolean;
  username?: string | null;
  tenantCrm?: boolean | null;
  allowedProducts?: string[] | null;
  /** null / undefined = no row (legacy allow when tenant CRM is on). */
  crmUserEnabled?: boolean | null;
};

export type CrmUserAccessBackfillSource = {
  salesmanPairs?: CrmUserAccessKey[];
  demoPairs?: CrmUserAccessKey[];
  tenantCrmPairs?: CrmUserAccessKey[];
  existing?: CrmUserAccessKey[];
};

function textKey(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function pairKey(userId: string, tenantId: string): string {
  return userId + "\u001f" + tenantId;
}

export function crmUserAccessKey(userId: unknown, tenantId: unknown): CrmUserAccessKey | null {
  const uid = textKey(userId);
  const tid = textKey(tenantId);
  if (!uid || !tid) return null;
  return { userId: uid, tenantId: tid };
}

/** Same tenant membership rule as CRM salesman / User Master tenant filter. */
export function userVisibleOnCrmTenant(
  user: { isMaster?: boolean; memberships?: Array<{ tenantId?: string }> } | null | undefined,
  tenantId: string
): boolean {
  return userVisibleOnTenant(user || {}, tenantId);
}

export function uniqueCrmUserAccessKeys(values: unknown): CrmUserAccessKey[] {
  const raw = Array.isArray(values) ? values : [];
  const out: CrmUserAccessKey[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i] as { userId?: unknown; tenantId?: unknown } | null;
    const key = crmUserAccessKey(row && row.userId, row && row.tenantId);
    if (!key) continue;
    const id = pairKey(key.userId, key.tenantId);
    if (seen[id]) continue;
    seen[id] = true;
    out.push(key);
  }
  return out;
}

/** Idempotent plan: insert missing grants only. Never updates / deletes. */
export function planCrmUserAccessBackfill(source: CrmUserAccessBackfillSource): {
  insert: CrmUserAccessKey[];
  skippedExisting: number;
} {
  const existing = uniqueCrmUserAccessKeys(source.existing);
  const have: Record<string, boolean> = {};
  for (let i = 0; i < existing.length; i++) {
    have[pairKey(existing[i].userId, existing[i].tenantId)] = true;
  }
  const merged: CrmUserAccessKey[] = [];
  const groups = [source.salesmanPairs || [], source.demoPairs || [], source.tenantCrmPairs || []];
  for (let g = 0; g < groups.length; g++) {
    for (let i = 0; i < groups[g].length; i++) merged.push(groups[g][i]);
  }
  const candidates = uniqueCrmUserAccessKeys(merged);
  const insert: CrmUserAccessKey[] = [];
  let skippedExisting = 0;
  for (let i = 0; i < candidates.length; i++) {
    const row = candidates[i];
    const id = pairKey(row.userId, row.tenantId);
    if (have[id]) {
      skippedExisting += 1;
      continue;
    }
    have[id] = true;
    insert.push(row);
  }
  return { insert: insert, skippedExisting: skippedExisting };
}

export function sessionKeepsCrmOverride(
  user:
    | {
        isMaster?: boolean;
        is_master?: boolean;
        forceDemo?: boolean;
        force_demo?: boolean;
        username?: string | null;
      }
    | null
    | undefined
): boolean {
  return sessionAllowsMaster(user) || sessionAllowsDemoProducts(user) || isForcedDemoUser(user);
}

/**
 * Runtime CRM gate after tenant product flags.
 * Master + locked Demo always keep CRM (Demo Mode / Mike's Supply House).
 * Explicit enabled=false is the only user-level revoke.
 */
export function canAccessCrmForTenantUser(opts: CrmUserAccessDecisionInput): boolean {
  if (sessionKeepsCrmOverride(opts)) return true;
  if (opts.crmUserEnabled === false) return false;
  if (opts.tenantCrm === true) return true;
  const products = Array.isArray(opts.allowedProducts) ? opts.allowedProducts : [];
  for (let i = 0; i < products.length; i++) {
    if (String(products[i] || "").trim().toLowerCase() === "crm") return true;
  }
  return false;
}

export function applyCrmUserAccessToProducts(
  ids: ProductAccessId[] | string[] | null | undefined,
  opts: CrmUserAccessDecisionInput
): ProductAccessId[] {
  const raw = Array.isArray(ids) ? ids : [];
  const out: ProductAccessId[] = [];
  const keepCrm = canAccessCrmForTenantUser(
    Object.assign({}, opts, {
      allowedProducts: raw,
      tenantCrm: opts.tenantCrm != null ? opts.tenantCrm : raw.indexOf("crm") >= 0,
    })
  );
  for (let i = 0; i < raw.length; i++) {
    const id = String(raw[i] || "").trim() as ProductAccessId;
    if (!id) continue;
    if (id === "crm" && !keepCrm) continue;
    out.push(id);
  }
  return out;
}

export function crmUserAccessSetupError(e?: unknown) {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return CRM_USER_ACCESS_SETUP_ERROR + (msg ? " " + msg : "");
}
