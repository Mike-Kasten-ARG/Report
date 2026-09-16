/**
 * Mike's 360 family. Customer, Vendor, Salesman, and Product ship today.
 * Product Line stays a future slot — flip `shipped` when that lands. Do not
 * reuse the product-line stub for SKU 360.
 * Nav subtabs should come from shippedMikes360Types() so a later 360 does not fork the shell.
 */

export type Mikes360Kind = "customer" | "vendor" | "salesman" | "product" | "product-line";

export type Mikes360Type = {
  id: Mikes360Kind;
  name: string;
  href: string;
  shipped: boolean;
};

export type Mikes360NavSubtab = { name: string; path: string };

export const MIKES_360_TYPES: Mikes360Type[] = [
  { id: "customer", name: "Customer 360", href: "/mikes-360/customer", shipped: true },
  { id: "vendor", name: "Vendor 360", href: "/mikes-360/vendor", shipped: true },
  { id: "salesman", name: "Salesman 360", href: "/mikes-360/salesman", shipped: true },
  { id: "product", name: "Product 360", href: "/mikes-360/product", shipped: true },
  { id: "product-line", name: "Product Line 360", href: "/mikes-360/product-line", shipped: false },
];

export function shippedMikes360Types() {
  const out: Mikes360Type[] = [];
  for (let i = 0; i < MIKES_360_TYPES.length; i++) {
    if (MIKES_360_TYPES[i].shipped) out.push(MIKES_360_TYPES[i]);
  }
  return out;
}

export function mikes360NavSubtabs(): Mikes360NavSubtab[] {
  const shipped = shippedMikes360Types();
  const out: Mikes360NavSubtab[] = [];
  for (let i = 0; i < shipped.length; i++) {
    out.push({ name: shipped[i].name, path: shipped[i].href });
  }
  return out;
}

export function mikes360HomeHref() {
  const shipped = shippedMikes360Types();
  return shipped.length ? shipped[0].href : "/mikes-360/customer";
}
