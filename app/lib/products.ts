/**
 * Shared logo product-switcher catalog.
 * Append a row to PRODUCTS to register a product (id, label, href, pathPrefixes).
 * ProductSwitcher maps this array — do not fork the component for a new product.
 */

export type ProductChrome = "app" | "bare";

export type Product = {
  id: string;
  /** Wordmark / menu label. */
  label: string;
  href: string;
  description: string;
  /**
   * When true, the switcher hides this entry unless sessionIsMaster() is true.
   * Route hardening for master-only products is owned separately.
   */
  masterOnly?: boolean;
  /**
   * Path prefixes that select this product as current.
   * Empty prefixes = default product (BI) for unmatched routes.
   */
  pathPrefixes: string[];
  /** "bare" = full-viewport product shell (no BI sidebar). */
  chrome: ProductChrome;
};

export const PRODUCTS: Product[] = [
  {
    id: "bi",
    label: "MCubed BI",
    href: "/",
    description: "Business intelligence",
    masterOnly: false,
    pathPrefixes: [],
    chrome: "app",
  },
  {
    id: "crm",
    label: "MCubed CRM",
    href: "/crm",
    description: "Coming soon",
    masterOnly: true,
    pathPrefixes: ["/crm"],
    chrome: "bare",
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
