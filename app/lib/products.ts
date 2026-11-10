/**
 * Shared logo product-switcher catalog.
 * Append a row to PRODUCTS to register a product (id, label, href, pathPrefixes).
 * ProductSwitcher maps this array — do not fork the component for a new product.
 *
 * Tenant product access (public.tenant_product_access) decides who sees CRM / Collections.
 * Master sessions always receive every product. `masterOnly` still marks CRM/Collections
 * as entitlement-gated (path helpers + tests). Middleware uses gatedProductIdForPath()
 * plus canAccessProduct() — do not treat those prefixes as master-login-only.
 * CRM B0 chrome: app/crm/layout.tsx. Accounts (Coder 3) / Contacts (Coder 4) nest under /crm.
 */

import { COLLECTIONS_PRODUCT_NAME, CRM_PRODUCT_NAME, PRODUCT_NAME } from "./brand";
import { COLLECTIONS_HOME_HREF, COLLECTIONS_LANDING_HREF } from "./collections/routes";
import {
  canAccessProduct,
  effectiveAllowedProducts,
  sessionAllowsMaster,
} from "./auth/productAccess";

export { COLLECTIONS_HOME_HREF, COLLECTIONS_LANDING_HREF };

export type ProductChrome = "app" | "bare";

export type Product = {
  id: string;
  /** Wordmark / current-product title in the logo switcher header. */
  label: string;
  href: string;
  /** Dropdown detail under the menu item (short name). */
  description: string;
  /**
   * When true, this product is entitlement-gated (CRM / Collections).
   * Visibility is tenant_product_access + master override, not login-isMaster alone.
   */
  masterOnly?: boolean;
  /**
   * Path prefixes that select this product as current.
   * Empty prefixes = default product (BI) for unmatched routes.
   */
  pathPrefixes: string[];
  /** Optional API prefixes gated with the same masterOnly flag. */
  apiPrefixes?: string[];
  /** "bare" = full-viewport product shell (no BI sidebar). */
  chrome: ProductChrome;
};

export const PRODUCTS: Product[] = [
  {
    id: "bi",
    label: PRODUCT_NAME,
    href: "/",
    description: "Business intelligence",
    masterOnly: false,
    pathPrefixes: [],
    chrome: "app",
  },
  {
    id: "crm",
    label: CRM_PRODUCT_NAME,
    href: "/crm",
    description: "CRM",
    masterOnly: true,
    pathPrefixes: ["/crm"],
    apiPrefixes: ["/api/crm"],
    chrome: "bare",
  },
  {
    id: "collections",
    label: COLLECTIONS_PRODUCT_NAME,
    href: COLLECTIONS_LANDING_HREF,
    description: "Collections",
    masterOnly: true,
    pathPrefixes: ["/collections"],
    apiPrefixes: ["/api/collections"],
    chrome: "app",
  },
];

function pathMatchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

export function defaultProduct(): Product {
  return PRODUCTS[0];
}

export function productFromPath(pathname: string): Product {
  const path = pathname || "/";
  for (let i = 0; i < PRODUCTS.length; i++) {
    const product = PRODUCTS[i];
    for (let j = 0; j < product.pathPrefixes.length; j++) {
      if (pathMatchesPrefix(path, product.pathPrefixes[j])) return product;
    }
  }
  return defaultProduct();
}

export function isBareProductPath(pathname: string): boolean {
  return productFromPath(pathname).chrome === "bare";
}

export function isCrmPath(pathname: string): boolean {
  return productFromPath(pathname).id === "crm";
}

export function isCollectionsPath(pathname: string): boolean {
  return productFromPath(pathname).id === "collections";
}

/** True for /crm, /collections, and their /api/* counterparts. */
export function isMasterOnlyAppPath(pathname: string): boolean {
  const path = pathname || "/";
  for (let i = 0; i < PRODUCTS.length; i++) {
    const product = PRODUCTS[i];
    if (!product.masterOnly) continue;
    for (let j = 0; j < product.pathPrefixes.length; j++) {
      if (pathMatchesPrefix(path, product.pathPrefixes[j])) return true;
    }
    const apis = product.apiPrefixes || [];
    for (let k = 0; k < apis.length; k++) {
      if (pathMatchesPrefix(path, apis[k])) return true;
    }
  }
  return false;
}

/** True for master sessions. Accepts camelCase isMaster and snake_case is_master. */
export function sessionIsMaster(
  user: { isMaster?: boolean; is_master?: boolean } | null | undefined
): boolean {
  return sessionAllowsMaster(user);
}

export type ProductSession = {
  isMaster?: boolean;
  is_master?: boolean;
  forceDemo?: boolean;
  force_demo?: boolean;
  username?: string | null;
  allowedProducts?: string[] | null;
};

/** Products the logo switcher should list for this session. */
export function productsForSession(user: ProductSession | null | undefined): Product[] {
  const allowed = effectiveAllowedProducts(user);
  const out: Product[] = [];
  for (let i = 0; i < PRODUCTS.length; i++) {
    const product = PRODUCTS[i];
    for (let j = 0; j < allowed.length; j++) {
      if (allowed[j] === product.id) {
        out.push(product);
        break;
      }
    }
  }
  return out;
}

const SHARED_AUTH_PREFIXES = [
  "/login",
  "/no-access",
  "/forbidden",
  "/master-settings",
  "/admin",
  "/profile",
  "/api/auth",
  "/api/cron",
  "/api/master-settings",
  "/api/admin",
  "/api/settings",
  "/api/me",
];

function isSharedAuthPath(path: string): boolean {
  for (let i = 0; i < SHARED_AUTH_PREFIXES.length; i++) {
    if (pathMatchesPrefix(path, SHARED_AUTH_PREFIXES[i])) return true;
  }
  return false;
}

/**
 * Product entitlement to enforce for this path.
 * Shared auth/admin chrome returns null (not tenant-product gated).
 */
export function gatedProductIdForPath(pathname: string): string | null {
  const path = pathname || "/";
  if (isSharedAuthPath(path)) return null;
  for (let i = 0; i < PRODUCTS.length; i++) {
    const product = PRODUCTS[i];
    for (let j = 0; j < product.pathPrefixes.length; j++) {
      if (pathMatchesPrefix(path, product.pathPrefixes[j])) return product.id;
    }
    const apis = product.apiPrefixes || [];
    for (let k = 0; k < apis.length; k++) {
      if (pathMatchesPrefix(path, apis[k])) return product.id;
    }
  }
  return defaultProduct().id;
}

export function firstAllowedProductHref(user: ProductSession | null | undefined): string {
  const items = productsForSession(user);
  if (items.length) return items[0].href;
  return "/no-access";
}

export function sessionCanAccessProductPath(
  user: ProductSession | null | undefined,
  pathname: string
): boolean {
  const productId = gatedProductIdForPath(pathname);
  if (!productId) return true;
  return canAccessProduct(user, productId);
}
