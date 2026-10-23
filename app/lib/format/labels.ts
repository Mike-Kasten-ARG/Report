/**
 * Readable field labels for customer-facing UI.
 * Query keys and warehouse column names stay unchanged; only what people see changes.
 */

import { isAcronym } from "./acronyms";

const FIELD_LABELS: Record<string, string> = {
  "writer.name": "Writer",
  writer_name: "Writer",
  writername: "Writer",
  writer: "Writer",
  yearmonth: "Month",
  year_month: "Month",
  "primary.vendor": "Primary vendor",
  primary_vendor: "Primary vendor",
  primaryvendor: "Primary vendor",
  "main.vname": "Vendor",
  main_vname: "Vendor",
  vendor: "Vendor",
  "overall.rank": "Overall rank",
  overall_rank: "Overall rank",
  overallrank: "Overall rank",
  rank: "Overall rank",
  "prod.line": "Product line",
  prod_line: "Product line",
  prodline: "Product line",
  product_line: "Product line",
  productline: "Product line",
  "prod#": "Product",
  prod: "Product",
  prodnum: "Product",
  prod_num: "Product",
  "prod.desc": "Description",
  proddesc: "Description",
  prod_desc: "Description",
  "price.group": "Price group",
  price_group: "Price group",
  pricegroup: "Price group",
  whse: "Warehouse",
  warehouse: "Warehouse",
  "qty.shp": "Shipped quantity",
  qty_shp: "Shipped quantity",
  qtyshp: "Shipped quantity",
  "qty.bo": "Backordered quantity",
  qty_bo: "Backordered quantity",
  qtybo: "Backordered quantity",
  "orig.ord.qty": "Original order quantity",
  orig_ord_qty: "Original order quantity",
  origordqty: "Original order quantity",
  "line.ext": "Line sales",
  line_ext: "Line sales",
  lineext: "Line sales",
  "line.net.gp$": "Gross profit",
  "line.net.gp": "Gross profit",
  line_net_gp: "Gross profit",
  linenetgp: "Gross profit",
  "mdse.amt": "Merchandise amount",
  mdse_amt: "Merchandise amount",
  mdseamt: "Merchandise amount",
  mdse: "Merchandise amount",
  "inv.amount": "Invoice amount",
  inv_amount: "Invoice amount",
  invamount: "Invoice amount",
  slsman: "Salesman",
  salesman: "Salesman",
  slmn_name_full: "Salesman",
  cust: "Account #",
  "cust#": "Account #",
  cust_num: "Account #",
  custnum: "Account #",
  "ord#": "Order #",
  ordnum: "Order #",
  "invoice#": "Invoice #",
  invoice_num: "Invoice #",
  invoicenum: "Invoice #",
  "ship.via": "Ship via",
  ship_via: "Ship via",
  shipvia: "Ship via",
  oh: "On hand",
  bo: "Backordered",
  group: "Group",
  name: "Name",
  label: "Name",
};

function lookupKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/\s+/g, "")
    .replace(/_+/g, ".")
    .replace(/\$/g, "$");
}

function compactKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9#$]+/g, "");
}

export function isKnownFieldKey(value: unknown): boolean {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return false;
  return !!(FIELD_LABELS[lookupKey(raw)] || FIELD_LABELS[compactKey(raw)] || FIELD_LABELS[raw.toLowerCase()]);
}

function titleCaseToken(token: string, index: number): string {
  if (!token) return token;
  if (isAcronym(token)) return token.replace(/[A-Za-z]+/g, function (part) {
    return part.toUpperCase();
  });
  const lower = token.toLowerCase();
  if (index > 0 && (lower === "of" || lower === "and" || lower === "the" || lower === "for" || lower === "to")) {
    return lower;
  }
  if (/^[a-z]{1,3}\d*$/i.test(token) && token.length <= 3 && /[0-9]/.test(token)) return token.toUpperCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** Convert UPPER.SNAKE, dotted, or camelCase keys to Title Case. */
export function fallbackFieldLabel(raw: string): string {
  const spaced = String(raw || "")
    .replace(/[._]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])(\d+)/g, "$1 $2")
    .replace(/[#]+/g, " #")
    .replace(/\s+/g, " ")
    .trim();
  if (!spaced) return "";
  return spaced
    .split(" ")
    .map(function (part, index) {
      return titleCaseToken(part, index);
    })
    .join(" ");
}

export function mappedFieldLabel(key?: unknown): string {
  const raw = String(key == null ? "" : key).trim();
  if (!raw) return "";
  return FIELD_LABELS[lookupKey(raw)] || FIELD_LABELS[compactKey(raw)] || FIELD_LABELS[raw.toLowerCase()] || "";
}

export function humanizeFieldLabel(key?: unknown): string {
  const raw = String(key == null ? "" : key).trim();
  if (!raw) return "";
  return mappedFieldLabel(raw) || fallbackFieldLabel(raw);
}
