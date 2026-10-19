import { isForcedDemoUser } from "../demo/forceFlag";

/**
 * Tenant product entitlements (BI / CRM / Collections).
 * Master sessions always receive every product. Forced demo logins do too
 * so a customer can explore BI / CRM / Collections on Y&B seed (BI-only row).
 * Missing table rows default to BI only.
 */

export const PRODUCT_ACCESS_IDS = ["bi", "crm", "collections"] as const;

export type ProductAccessId = (typeof PRODUCT_ACCESS_IDS)[number];

export type TenantProductFlags = {
  bi: boolean;
  crm: boolean;
  collections: boolean;
};

export const MASTER_PRODUCT_FLAGS: TenantProductFlags = {
  bi: true,
  crm: true,
  collections: true,
};

/** Missing row / new tenant / YB+MG seed. */
export const DEFAULT_TENANT_PRODUCT_FLAGS: TenantProductFlags = {
  bi: true,
  crm: false,
  collections: false,
};

export const BI_ONLY_SEED_COMPANY_TAGS = ["yb", "mg"] as const;

export const PRODUCT_ACCESS_LABELS: Record<ProductAccessId, string> = {
  bi: "BI",
  crm: "CRM",
  collections: "Collections",
};

export function isProductAccessId(id: string): id is ProductAccessId {
  for (let i = 0; i < PRODUCT_ACCESS_IDS.length; i++) {
    if (PRODUCT_ACCESS_IDS[i] === id) return true;
  }
  return false;
}

export function allProductIds(): ProductAccessId[] {
  return PRODUCT_ACCESS_IDS.slice();
}

export function defaultProductIds(): ProductAccessId[] {
  return flagsToProductIds(DEFAULT_TENANT_PRODUCT_FLAGS);
}

export function masterProductIds(): ProductAccessId[] {
  return flagsToProductIds(MASTER_PRODUCT_FLAGS);
}

/**
 * Combined CRM stays on the JWT tenant until B3. Flip to true when CRM
 * becomes TenantScope-aware so the "All" union can include crm.
 */
export const CRM_COMBINED_UNION = false;

/** Default JWT product/tab refresh interval. Override with PRODUCTS_TTL_MS in local/preview tests only. */
export const DEFAULT_PRODUCTS_TTL_MS = 5 * 60 * 1000;

let productsTtlMsForTests: number | null = null;

export function setProductsTtlMsForTests(ms: number | null) {
  productsTtlMsForTests = ms == null ? null : ms;
}

export function productsTtlMs(): number {
  if (productsTtlMsForTests != null && Number.isFinite(productsTtlMsForTests) && productsTtlMsForTests >= 0) {
    return productsTtlMsForTests;
  }
  const raw = process.env.PRODUCTS_TTL_MS;
  if (raw == null || String(raw).trim() === "") return DEFAULT_PRODUCTS_TTL_MS;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_PRODUCTS_TTL_MS;
  return n;
}

export function sanitizeProductsByTenant(value: unknown): Record<string, ProductAccessId[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const rec = value as Record<string, unknown>;
  const out: Record<string, ProductAccessId[]> = {};
  const keys = Object.keys(rec);
  for (let i = 0; i < keys.length; i++) {
    const tenantId = String(keys[i] || "").trim();
    if (!tenantId) continue;
    out[tenantId] = sanitizeProductIds(rec[keys[i]]);
  }
  return out;
}

export function productIdsForTenantClaim(
  productsByTenant: Record<string, ProductAccessId[] | string[] | undefined> | null | undefined,
  tenantId: string | null | undefined
): ProductAccessId[] | null {
  if (!productsByTenant || typeof productsByTenant !== "object") return null;
  const id = String(tenantId || "").trim();
  if (!id || !Object.prototype.hasOwnProperty.call(productsByTenant, id)) return null;
  return sanitizeProductIds(productsByTenant[id]);
}

function unionProductIds(sets: ProductAccessId[][]): ProductAccessId[] {
  const seen: Record<string, boolean> = {};
  const out: ProductAccessId[] = [];
  for (let i = 0; i < PRODUCT_ACCESS_IDS.length; i++) {
    const id = PRODUCT_ACCESS_IDS[i];
    for (let j = 0; j < sets.length; j++) {
      const list = sets[j];
      for (let k = 0; k < list.length; k++) {
        if (list[k] === id && !seen[id]) {
          seen[id] = true;
          out.push(id);
        }
      }
    }
  }
  return out;
}

/**
 * Session product list for the current selection.
 * Single tenant → that tenant's set. "All" → union of bi/collections;
 * crm is included only when the JWT/active tenant has crm (until B3).
 */
export function effectiveProductsForSelection(opts: {
  productsByTenant?: Record<string, ProductAccessId[] | string[] | undefined> | null;
  selection?: string | null;
  activeTenantId?: string | null;
  isMaster?: boolean;
  forceDemo?: boolean;
  username?: string | null;
}): ProductAccessId[] {
  if (sessionAllowsMaster({ isMaster: opts.isMaster }) || sessionAllowsDemoProducts(opts)) {
    return masterProductIds();
  }
  const map = sanitizeProductsByTenant(opts.productsByTenant);
  const selection = String(opts.selection == null ? "" : opts.selection).trim();
  const activeId = String(opts.activeTenantId || "").trim();
  if (!selection || selection.toLowerCase() === "all") {
    const keys = Object.keys(map);
    const sets: ProductAccessId[][] = [];
    for (let i = 0; i < keys.length; i++) sets.push(map[keys[i]]);
    const union = unionProductIds(sets);
    if (CRM_COMBINED_UNION) return union;
    const pinned = activeId ? productIdsForTenantClaim(map, activeId) : [];
    const jwtHasCrm = !!(pinned && pinned.indexOf("crm") >= 0);
    if (jwtHasCrm) return union;
    const out: ProductAccessId[] = [];
    for (let j = 0; j < union.length; j++) {
      if (union[j] !== "crm") out.push(union[j]);
    }
    return out;
  }
  return productIdsForTenantClaim(map, selection) || [];
}

export function flagsToProductIds(flags: TenantProductFlags): ProductAccessId[] {
  const out: ProductAccessId[] = [];
  for (let i = 0; i < PRODUCT_ACCESS_IDS.length; i++) {
    const id = PRODUCT_ACCESS_IDS[i];
    if (flags[id]) out.push(id);
  }
  return out;
}

export function productIdsToFlags(ids: string[] | null | undefined): TenantProductFlags {
  const flags: TenantProductFlags = { bi: false, crm: false, collections: false };
  if (!ids) return { ...DEFAULT_TENANT_PRODUCT_FLAGS };
  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i] || "").trim();
    if (isProductAccessId(id)) flags[id] = true;
  }
  return flags;
}

export function sanitizeProductIds(ids: unknown): ProductAccessId[] {
  if (!Array.isArray(ids)) return [];
  const out: ProductAccessId[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i] == null ? "" : ids[i]).trim();
    if (!isProductAccessId(id) || seen[id]) continue;
    seen[id] = true;
    out.push(id);
  }
  return out;
}

export function parseProductFlags(input: unknown): TenantProductFlags {
  if (!input || typeof input !== "object") {
    throw new Error("products is required");
  }
  const raw = input as Record<string, unknown>;
  if (Array.isArray(raw.allowedProducts) || Array.isArray(raw.products)) {
    const list = Array.isArray(raw.allowedProducts) ? raw.allowedProducts : raw.products;
    return productIdsToFlags(sanitizeProductIds(list));
  }
  const nested =
    raw.products && typeof raw.products === "object" && !Array.isArray(raw.products)
      ? (raw.products as Record<string, unknown>)
      : raw;
  return {
    bi: boolish(nested.bi),
    crm: boolish(nested.crm),
    collections: boolish(nested.collections),
  };
}

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = String(value == null ? "" : value).trim().toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

export function sessionAllowsMaster(
  user: { isMaster?: boolean; is_master?: boolean } | null | undefined
): boolean {
  if (!user) return false;
  return !!(user.isMaster || user.is_master);
}

export function sessionAllowsDemoProducts(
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
  return isForcedDemoUser(user);
}

export function effectiveAllowedProducts(
  user:
    | {
        isMaster?: boolean;
        is_master?: boolean;
        forceDemo?: boolean;
        force_demo?: boolean;
        username?: string | null;
        allowedProducts?: string[] | null;
      }
    | null
    | undefined
): ProductAccessId[] {
  if (sessionAllowsMaster(user) || sessionAllowsDemoProducts(user)) return masterProductIds();
  if (!user || user.allowedProducts == null) return defaultProductIds();
  return sanitizeProductIds(user.allowedProducts);
}

export function canAccessProduct(
  user:
    | {
        isMaster?: boolean;
        is_master?: boolean;
        forceDemo?: boolean;
        force_demo?: boolean;
        username?: string | null;
        allowedProducts?: string[] | null;
      }
    | null
    | undefined,
  productId: string
): boolean {
  if (!isProductAccessId(productId)) return false;
  const allowed = effectiveAllowedProducts(user);
  for (let i = 0; i < allowed.length; i++) {
    if (allowed[i] === productId) return true;
  }
  return false;
}

export function isBiOnlySeedTag(companyTag: string): boolean {
  const tag = String(companyTag || "")
    .replace(/[\s\u00a0]+/g, "")
    .toLowerCase();
  for (let i = 0; i < BI_ONLY_SEED_COMPANY_TAGS.length; i++) {
    if (BI_ONLY_SEED_COMPANY_TAGS[i] === tag) return true;
  }
  return false;
}
