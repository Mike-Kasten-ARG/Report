export type ProductId = "bi" | "crm";

export type Product = {
  id: ProductId;
  name: string;
  shortName: string;
  href: string;
  description: string;
};

export const PRODUCTS: Product[] = [
  {
    id: "bi",
    name: "MCubed BI",
    shortName: "BI",
    href: "/",
    description: "Business intelligence",
  },
  {
    id: "crm",
    name: "MCubed CRM",
    shortName: "CRM",
    href: "/crm",
    description: "Coming soon",
  },
];

export function isCrmPath(pathname: string): boolean {
  const path = pathname || "/";
  return path === "/crm" || path.startsWith("/crm/");
}

export function productFromPath(pathname: string): Product {
  if (isCrmPath(pathname)) {
    for (let i = 0; i < PRODUCTS.length; i++) {
      if (PRODUCTS[i].id === "crm") return PRODUCTS[i];
    }
  }
  return PRODUCTS[0];
}
