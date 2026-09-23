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
