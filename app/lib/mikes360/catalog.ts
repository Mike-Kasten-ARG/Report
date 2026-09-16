/**
 * Mike's 360 family. Only Customer 360 ships today.
 * Vendor / Salesman / Product Line plug in as later subtabs under the same parent.
 */

export type Mikes360Kind = "customer" | "vendor" | "salesman" | "product-line";

export type Mikes360Type = {
  id: Mikes360Kind;
  name: string;
  href: string;
  shipped: boolean;
};

export const MIKES_360_TYPES: Mikes360Type[] = [
  { id: "customer", name: "Customer 360", href: "/mikes-360/customer", shipped: true },
  { id: "vendor", name: "Vendor 360", href: "/mikes-360/vendor", shipped: false },
  { id: "salesman", name: "Salesman 360", href: "/mikes-360/salesman", shipped: false },
  { id: "product-line", name: "Product Line 360", href: "/mikes-360/product-line", shipped: false },
];

export function shippedMikes360Types() {
  const out: Mikes360Type[] = [];
  for (let i = 0; i < MIKES_360_TYPES.length; i++) {
    if (MIKES_360_TYPES[i].shipped) out.push(MIKES_360_TYPES[i]);
  }
  return out;
}
