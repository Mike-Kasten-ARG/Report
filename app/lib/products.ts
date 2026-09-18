/**
 * Shared logo product-switcher catalog.
 * Append a row to PRODUCTS to register a product (id, label, href, pathPrefixes).
 * ProductSwitcher maps this array — do not fork the component for a new product.
 *
 * `masterOnly` is the one flag for CRM and Collections:
 * hide in the logo dropdown unless sessionIsMaster(), and reject matching
 * page/API prefixes in middleware via isMasterOnlyAppPath().
 * CRM B0 chrome: app/crm/layout.tsx. Accounts (Coder 3) / Contacts (Coder 4) nest under /crm.
 */

import { COLLECTIONS_PRODUCT_NAME, CRM_PRODUCT_NAME, PRODUCT_NAME } from "./brand";
import { COLLECTIONS_HOME_HREF } from "./collections/routes";

export { COLLECTIONS_HOME_HREF };

export type ProductChrome = "app" | "bare";

export type Product = {
  id: string;
  /** Wordmark / current-product title in the logo switcher header. */
  label: string;
  href: string;
  /** Dropdown detail under the menu item (short name). */
  description: string;
  /**
   * When true, the switcher hides this entry unless sessionIsMaster() is true.
   * Matching pathPrefixes and apiPrefixes are also master-gated in middleware.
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
    href: COLLECTIONS_HOME_HREF,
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
  if (!user) return false;
  return !!(user.isMaster || user.is_master);
}

/** Products the logo switcher should list for this session. */
export function productsForSession(
  user: { isMaster?: boolean; is_master?: boolean } | null | undefined
): Product[] {
  const isMaster = sessionIsMaster(user);
  const out: Product[] = [];
  for (let i = 0; i < PRODUCTS.length; i++) {
    const product = PRODUCTS[i];
    if (product.masterOnly && !isMaster) continue;
    out.push(product);
  }
  return out;
}
