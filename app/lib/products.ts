/**
 * Shared logo product-switcher catalog.
 * `masterOnly` is the hook Coder 5 uses to hide CRM/Collections from non-masters
 * and to harden `/crm`, `/collections`, and matching APIs. Do not add a second gate.
 */

export type ProductId = "bi" | "crm" | "collections";

export type Product = {
  id: ProductId;
  name: string;
  shortName: string;
  href: string;
  description: string;
  /** Visible in the logo switcher only for master login; routes/APIs also master-gated. */
  masterOnly?: boolean;
  pathPrefixes: string[];
  apiPrefixes: string[];
};

export const COLLECTIONS_HOME_HREF = "/collections/homepage";

export const PRODUCTS: Product[] = [
  {
    id: "bi",
    name: "MCubed BI",
    shortName: "BI",
    href: "/",
    description: "Business intelligence",
    pathPrefixes: [],
    apiPrefixes: [],
  },
  {
    id: "crm",
    name: "MCubed CRM",
    shortName: "CRM",
    href: "/crm",
    description: "Coming soon",
    masterOnly: true,
    pathPrefixes: ["/crm"],
    apiPrefixes: ["/api/crm"],
  },
  {
    id: "collections",
    name: "MCubed Collections",
    shortName: "Collections",
    href: COLLECTIONS_HOME_HREF,
    description: "AR collections task list",
    masterOnly: true,
    pathPrefixes: ["/collections"],
    apiPrefixes: ["/api/collections"],
  },
];

function pathMatchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

function productMatchesPath(product: Product, pathname: string, kind: "page" | "api" | "any"): boolean {
  const prefixes =
    kind === "page"
      ? product.pathPrefixes
      : kind === "api"
        ? product.apiPrefixes
        : product.pathPrefixes.concat(product.apiPrefixes);
  for (let i = 0; i < prefixes.length; i++) {
    if (pathMatchesPrefix(pathname, prefixes[i])) return true;
  }
  return false;
}

function productById(id: ProductId): Product {
  for (let i = 0; i < PRODUCTS.length; i++) {
    if (PRODUCTS[i].id === id) return PRODUCTS[i];
  }
  return PRODUCTS[0];
}

export function isCrmPath(pathname: string): boolean {
  return productMatchesPath(productById("crm"), pathname || "/", "page");
}

export function isCollectionsPath(pathname: string): boolean {
  return productMatchesPath(productById("collections"), pathname || "/", "page");
}

/** True for /crm, /collections, and their /api/* counterparts. */
export function isMasterOnlyAppPath(pathname: string): boolean {
  const path = pathname || "/";
  for (let i = 0; i < PRODUCTS.length; i++) {
    const product = PRODUCTS[i];
    if (!product.masterOnly) continue;
    if (productMatchesPath(product, path, "any")) return true;
  }
  return false;
}

/** CRM coming-soon is full-bleed. Collections has its own Task List chrome. */
export function isBareProductPath(pathname: string): boolean {
  const path = pathname || "/";
  return path.startsWith("/login") || isCrmPath(path);
}

export function canSeeProduct(product: Product, isMaster: boolean): boolean {
  return !product.masterOnly || !!isMaster;
}

export function visibleProducts(isMaster: boolean): Product[] {
  const out: Product[] = [];
  for (let i = 0; i < PRODUCTS.length; i++) {
    if (canSeeProduct(PRODUCTS[i], isMaster)) out.push(PRODUCTS[i]);
  }
  return out;
}

export function productFromPath(pathname: string): Product {
  const path = pathname || "/";
  for (let i = 0; i < PRODUCTS.length; i++) {
    const product = PRODUCTS[i];
    if (productMatchesPath(product, path, "page")) return product;
  }
  return PRODUCTS[0];
}

export function visibleProductFromPath(pathname: string, isMaster: boolean): Product {
  const current = productFromPath(pathname);
  if (canSeeProduct(current, isMaster)) return current;
  return PRODUCTS[0];
}
