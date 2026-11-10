/**
 * B2 login product access: per-membership products/tabs, selection-aware
 * allowedProducts, tag-order primary tenant, and time-gated JWT refresh.
 */

import { applyCrmUserAccessToProducts } from "./crmUserAccess";
import { loadCrmUserAccessByTenant } from "./crmUserAccessStore";
import {
  CRM_COMBINED_UNION,
  effectiveProductsForSelection,
  masterProductIds,
  productIdsForTenantClaim,
  productsTtlMs,
  sanitizeProductIds,
  sanitizeProductsByTenant,
  type ProductAccessId,
} from "./productAccess";
import { loadProductIdsByTenant } from "./productAccessStore";
import { compareTenantTagThenId, ALL_TENANTS_SELECTION } from "../tenantScopeConstants";
import { effectiveAllowedTabs, unionAllowedTabs } from "../nav/tabs";
import type { MembershipTenant } from "./users";

export { CRM_COMBINED_UNION };

export type MembershipLike = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  allowedTabs?: string[] | null;
};

export type LoginProductClaims = {
  tenantId: string | null;
  tenantCompanyTag: string | null;
  tenantName: string | null;
  tenantSelection: string | null;
  allowedTenantIds: string[];
  productsByTenant: Record<string, ProductAccessId[]>;
  allowedProducts: ProductAccessId[];
  tabsByTenant: Record<string, string[] | null>;
  allowedTabs: string[];
};

type ProductsLoader = (tenantIds: string[]) => Promise<Record<string, ProductAccessId[]>>;
type CrmGrantLoader = (userId: string, tenantIds: string[]) => Promise<Record<string, boolean>>;
type MembershipLoader = (userId: string) => Promise<MembershipTenant[]>;

let productsLoaderForTests: ProductsLoader | null = null;
let crmGrantLoaderForTests: CrmGrantLoader | null = null;
let membershipLoaderForTests: MembershipLoader | null = null;
let nowForTests: (() => number) | null = null;
let productLoadCountForTests = 0;

export function setLoginProductAccessReadersForTests(
  readers: {
    productsByTenant?: ProductsLoader | null;
    crmGrants?: CrmGrantLoader | null;
    memberships?: MembershipLoader | null;
    now?: (() => number) | null;
  } | null
) {
  productsLoaderForTests = readers && readers.productsByTenant ? readers.productsByTenant : null;
  crmGrantLoaderForTests = readers && readers.crmGrants ? readers.crmGrants : null;
  membershipLoaderForTests = readers && readers.memberships ? readers.memberships : null;
  nowForTests = readers && readers.now ? readers.now : null;
  productLoadCountForTests = 0;
}

export function loginProductLoadCountForTests() {
  return productLoadCountForTests;
}

function nowMs() {
  return nowForTests ? nowForTests() : Date.now();
}

export function primaryMembership<T extends { tenantId: string; tenantCompanyTag: string }>(
  memberships: T[] | null | undefined
): T | null {
  if (!memberships || !memberships.length) return null;
  const sorted = memberships.slice();
  sorted.sort(function (a, b) {
    return compareTenantTagThenId(
      { tag: a.tenantCompanyTag, id: a.tenantId },
      { tag: b.tenantCompanyTag, id: b.tenantId }
    );
  });
  return sorted[0];
}

export function membershipTenantIds(memberships: { tenantId: string }[]): string[] {
  const ids: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < memberships.length; i++) {
    const id = String(memberships[i].tenantId || "").trim();
    if (!id || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
  }
  return ids;
}

export function tabsByMembership(opts: {
  isMaster: boolean;
  memberships: MembershipLike[];
}): Record<string, string[] | null> {
  const out: Record<string, string[] | null> = {};
  if (opts.isMaster) return out;
  for (let i = 0; i < opts.memberships.length; i++) {
    const row = opts.memberships[i];
    const id = String(row.tenantId || "").trim();
    if (!id) continue;
    out[id] = Array.isArray(row.allowedTabs) ? row.allowedTabs.slice() : null;
  }
  return out;
}

export function effectiveTabsForSelection(opts: {
  isMaster: boolean;
  tabsByTenant: Record<string, string[] | null>;
  memberships: MembershipLike[];
  selection: string | null;
}): string[] {
  if (opts.isMaster) return effectiveAllowedTabs({ isMaster: true, stored: null });
  const selection = String(opts.selection || "").trim();
  if (!selection || selection.toLowerCase() === ALL_TENANTS_SELECTION) {
    const stored: Array<string[] | null> = [];
    for (let i = 0; i < opts.memberships.length; i++) {
      const id = String(opts.memberships[i].tenantId || "").trim();
      if (!id) continue;
      stored.push(
        Object.prototype.hasOwnProperty.call(opts.tabsByTenant, id) ? opts.tabsByTenant[id] : null
      );
    }
    return unionAllowedTabs(stored);
  }
  const stored = Object.prototype.hasOwnProperty.call(opts.tabsByTenant, selection)
    ? opts.tabsByTenant[selection]
    : null;
  return effectiveAllowedTabs({ isMaster: false, stored: stored });
}

export async function productsForMemberships(opts: {
  isMaster: boolean;
  forceDemo?: boolean;
  memberships: { tenantId: string }[];
  userId?: string | null;
  username?: string | null;
}): Promise<Record<string, ProductAccessId[]>> {
  const ids = membershipTenantIds(opts.memberships);
  const out: Record<string, ProductAccessId[]> = {};
  if (opts.isMaster || opts.forceDemo) {
    const all = masterProductIds();
    for (let i = 0; i < ids.length; i++) out[ids[i]] = all.slice();
    return out;
  }
  if (!ids.length) return out;
  productLoadCountForTests += 1;
  const loaded = productsLoaderForTests
    ? await productsLoaderForTests(ids)
    : await loadProductIdsByTenant(ids);
  const userId = String(opts.userId || "").trim();
  const grants = userId
    ? crmGrantLoaderForTests
      ? await crmGrantLoaderForTests(userId, ids)
      : await loadCrmUserAccessByTenant(userId, ids)
    : {};
  for (let j = 0; j < ids.length; j++) {
    const tenantId = ids[j];
    const raw = Object.prototype.hasOwnProperty.call(loaded, tenantId)
      ? sanitizeProductIds(loaded[tenantId])
      : sanitizeProductIds(null);
    const enabled = Object.prototype.hasOwnProperty.call(grants, tenantId) ? grants[tenantId] : null;
    out[tenantId] = applyCrmUserAccessToProducts(raw, {
      isMaster: opts.isMaster,
      forceDemo: opts.forceDemo,
      username: opts.username,
      crmUserEnabled: enabled,
    });
  }
  return out;
}

export function buildLoginProductClaims(opts: {
  isMaster: boolean;
  forceDemo?: boolean;
  username?: string | null;
  memberships: MembershipLike[];
  productsByTenant: Record<string, ProductAccessId[]>;
  selection: string | null;
  activeTenantId?: string | null;
  activeTenantCompanyTag?: string | null;
  activeTenantName?: string | null;
}): LoginProductClaims {
  const memberships = opts.memberships || [];
  const primary = primaryMembership(memberships);
  const selectionRaw = String(opts.selection || "").trim();
  const isAll = !selectionRaw || selectionRaw.toLowerCase() === ALL_TENANTS_SELECTION;
  const pickedId = isAll
    ? String((primary && primary.tenantId) || opts.activeTenantId || "").trim() || null
    : selectionRaw;
  let tenantId = pickedId;
  let tenantCompanyTag: string | null = null;
  let tenantName: string | null = null;
  if (pickedId) {
    for (let i = 0; i < memberships.length; i++) {
      if (memberships[i].tenantId === pickedId) {
        tenantCompanyTag = memberships[i].tenantCompanyTag;
        tenantName = memberships[i].tenantName;
        tenantId = memberships[i].tenantId;
        break;
      }
    }
  }
  if (opts.isMaster && isAll) {
    tenantId = String(opts.activeTenantId || "").trim() || null;
    if (!tenantId) {
      tenantCompanyTag = null;
      tenantName = null;
    }
  }
  if (opts.isMaster && tenantId && !tenantCompanyTag) {
    tenantCompanyTag = String(opts.activeTenantCompanyTag || "").trim() || null;
    tenantName = String(opts.activeTenantName || "").trim() || null;
  }
  const productsByTenant = sanitizeProductsByTenant(opts.productsByTenant);
  const tabsByTenant = tabsByMembership({ isMaster: opts.isMaster, memberships: memberships });
  const tenantSelection = opts.isMaster
    ? !selectionRaw
      ? null
      : isAll
        ? ALL_TENANTS_SELECTION
        : selectionRaw
    : memberships.length > 1 && isAll
      ? ALL_TENANTS_SELECTION
      : tenantId;
  const allowedProducts = effectiveProductsForSelection({
    productsByTenant: productsByTenant,
    selection: isAll ? ALL_TENANTS_SELECTION : tenantId,
    activeTenantId: tenantId,
    isMaster: opts.isMaster,
    forceDemo: opts.forceDemo,
    username: opts.username,
  });
  const allowedTabs = effectiveTabsForSelection({
    isMaster: opts.isMaster,
    tabsByTenant: tabsByTenant,
    memberships: memberships,
    selection: isAll ? ALL_TENANTS_SELECTION : tenantId,
  });
  return {
    tenantId: tenantId,
    tenantCompanyTag: tenantCompanyTag,
    tenantName: tenantName,
    tenantSelection: tenantSelection,
    allowedTenantIds: membershipTenantIds(memberships),
    productsByTenant: productsByTenant,
    allowedProducts: allowedProducts,
    tabsByTenant: tabsByTenant,
    allowedTabs: allowedTabs,
  };
}

function membershipStillHas(memberships: { tenantId: string }[], tenantId: string | null | undefined) {
  const id = String(tenantId || "").trim();
  if (!id) return false;
  for (let i = 0; i < memberships.length; i++) {
    if (memberships[i].tenantId === id) return true;
  }
  return false;
}

export function claimsDropRemovedMemberships(
  claims: LoginProductClaims,
  memberships: MembershipLike[]
): LoginProductClaims {
  const allowed = membershipTenantIds(memberships);
  const keep: Record<string, true> = {};
  for (let i = 0; i < allowed.length; i++) keep[allowed[i]] = true;
  const productsByTenant: Record<string, ProductAccessId[]> = {};
  const productKeys = Object.keys(claims.productsByTenant);
  for (let j = 0; j < productKeys.length; j++) {
    if (keep[productKeys[j]]) productsByTenant[productKeys[j]] = claims.productsByTenant[productKeys[j]];
  }
  const tabsByTenant: Record<string, string[] | null> = {};
  const tabKeys = Object.keys(claims.tabsByTenant);
  for (let k = 0; k < tabKeys.length; k++) {
    if (keep[tabKeys[k]]) tabsByTenant[tabKeys[k]] = claims.tabsByTenant[tabKeys[k]];
  }
  return Object.assign({}, claims, {
    allowedTenantIds: allowed,
    productsByTenant: productsByTenant,
    tabsByTenant: tabsByTenant,
  });
}

export type ProductClaimRefresh = {
  claims: LoginProductClaims;
  memberships: MembershipTenant[];
};

const refreshInflight = new Map<string, Promise<ProductClaimRefresh | null>>();

function refreshInflightKey(opts: {
  userId: string;
  tenantId?: string | null;
  tenantSelection?: string | null;
}) {
  return [
    String(opts.userId || "").trim(),
    String(opts.tenantSelection || "").trim(),
    String(opts.tenantId || "").trim(),
  ].join("\0");
}

export function productsClaimIsFresh(productsAt: unknown, now = nowMs()): boolean {
  const at = Number(productsAt || 0);
  if (!Number.isFinite(at) || at <= 0) return false;
  return now - at <= productsTtlMs();
}

export async function refreshLoginProductClaims(opts: {
  userId: string;
  isMaster: boolean;
  forceDemo?: boolean;
  username?: string | null;
  tenantId?: string | null;
  tenantSelection?: string | null;
  tenantCompanyTag?: string | null;
  tenantName?: string | null;
  productsAt?: unknown;
}): Promise<ProductClaimRefresh | null> {
  if (productsClaimIsFresh(opts.productsAt)) return null;
  const userId = String(opts.userId || "").trim();
  if (!userId) return null;
  const inflightKey = refreshInflightKey({
    userId: userId,
    tenantId: opts.tenantId,
    tenantSelection: opts.tenantSelection,
  });
  const existing = refreshInflight.get(inflightKey);
  if (existing) return existing;
  const pending = (async function () {
    try {
      const memberships = membershipLoaderForTests
        ? await membershipLoaderForTests(userId)
        : await (await import("./users")).listMembershipTenants(userId);
      const productsByTenant = await productsForMemberships({
        isMaster: opts.isMaster,
        forceDemo: opts.forceDemo,
        memberships: memberships,
        userId: userId,
        username: opts.username,
      });
      const selectionRaw = String(opts.tenantSelection || "").trim();
      const isExplicitAll = selectionRaw.toLowerCase() === ALL_TENANTS_SELECTION;
      const isAll = opts.isMaster ? isExplicitAll : !selectionRaw || isExplicitAll;
      let activeId = String(opts.tenantId || "").trim() || null;
      if (!opts.isMaster) {
        if (!isAll && !membershipStillHas(memberships, activeId)) {
          const primary = primaryMembership(memberships);
          activeId = primary ? primary.tenantId : null;
        }
        if (isAll) {
          const primary = primaryMembership(memberships);
          activeId = primary ? primary.tenantId : null;
        }
      }
      const claims = buildLoginProductClaims({
        isMaster: opts.isMaster,
        forceDemo: opts.forceDemo,
        username: opts.username,
        memberships: memberships,
        productsByTenant: productsByTenant,
        selection: opts.isMaster
          ? isExplicitAll
            ? ALL_TENANTS_SELECTION
            : selectionRaw || null
          : isAll
            ? ALL_TENANTS_SELECTION
            : activeId,
        activeTenantId: activeId,
        activeTenantCompanyTag: opts.tenantCompanyTag,
        activeTenantName: opts.tenantName,
      });
      return { claims: claims, memberships: memberships };
    } catch (err: unknown) {
      const msg = err && typeof err === "object" && "message" in err ? String((err as { message?: string }).message) : String(err || "");
      console.error("[auth] product claim refresh failed", msg);
      return null;
    }
  })();
  refreshInflight.set(inflightKey, pending);
  try {
    return await pending;
  } finally {
    refreshInflight.delete(inflightKey);
  }
}

export function tenantHasProduct(
  productsByTenant: Record<string, ProductAccessId[] | string[] | undefined> | null | undefined,
  tenantId: string | null | undefined,
  productId: string
): boolean | null {
  const ids = productIdsForTenantClaim(productsByTenant, tenantId);
  if (!ids) return null;
  const wanted = String(productId || "").trim();
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === wanted) return true;
  }
  return false;
}
