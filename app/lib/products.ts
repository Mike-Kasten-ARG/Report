export type ProductId = "bi" | "collections" | "crm";

export type Product = {
  id: ProductId;
  name: string;
  shortName: string;
  href: string;
  description: string;
};

/**
 * Shared logo-menu catalog. BI, Collections, and CRM share one ProductSwitcher.
 * CRM is a coming-soon shell until that product lands its own auth.
 */
export const PRODUCTS: Product[] = [
  {
    id: "bi",
    name: "MCubed BI",
    shortName: "BI",
    href: "/",
    description: "Business intelligence",
  },
  {
    id: "collections",
    name: "MCubed Collections",
    shortName: "Collections",
    href: "/collections/homepage",
    description: "AR collections task list",
  },
  {
    id: "crm",
    name: "MCubed CRM",
    shortName: "CRM",
    href: "/crm",
    description: "Coming soon",
  },
];

export const COLLECTIONS_HOME_HREF = "/collections/homepage";

function findProduct(id: ProductId): Product {
  for (let i = 0; i < PRODUCTS.length; i++) {
    if (PRODUCTS[i].id === id) return PRODUCTS[i];
  }
  return PRODUCTS[0];
}

export function isCrmPath(pathname: string): boolean {
  const path = pathname || "/";
  return path === "/crm" || path.startsWith("/crm/");
}

export function isCollectionsPath(pathname: string): boolean {
  const path = pathname || "/";
  return path === "/collections" || path.startsWith("/collections/");
}

/** Login and CRM are full-bleed; Collections has its own product chrome. */
export function isBareProductPath(pathname: string): boolean {
  const path = pathname || "/";
  return path.startsWith("/login") || isCrmPath(path);
}

export function productFromPath(pathname: string): Product {
  if (isCollectionsPath(pathname)) return findProduct("collections");
  if (isCrmPath(pathname)) return findProduct("crm");
  return findProduct("bi");
}
