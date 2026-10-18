/**
 * Readable field labels for customer-facing UI.
 * Query keys and warehouse column names stay unchanged; only what people see changes.
 */

const FIELD_LABELS: Record<string, string> = {
  "writer.name": "Writer",
  writer_name: "Writer",
  writername: "Writer",
  writer: "Writer",
  yearmonth: "Month",
  year_month: "Month",
  "primary.vendor": "Primary Vendor",
  primary_vendor: "Primary Vendor",
  primaryvendor: "Primary Vendor",
  "overall.rank": "Overall Rank",
  overall_rank: "Overall Rank",
  overallrank: "Overall Rank",
  rank: "Overall Rank",
  "prod.line": "Product Line",
  prod_line: "Product Line",
  prodline: "Product Line",
  product_line: "Product Line",
  productline: "Product Line",
  "prod#": "Product",
  prod: "Product",
  prodnum: "Product",
  prod_num: "Product",
  proddesc: "Description",
  prod_desc: "Description",
  "price.group": "Price Group",
  price_group: "Price Group",
  pricegroup: "Price Group",
  whse: "Warehouse",
  warehouse: "Warehouse",
  "qty.shp": "Qty Shipped",
  qty_shp: "Qty Shipped",
  qtyshp: "Qty Shipped",
  "qty.bo": "Qty Backordered",
  qty_bo: "Qty Backordered",
  qtybo: "Qty Backordered",
  "orig.ord.qty": "Original Order Qty",
  orig_ord_qty: "Original Order Qty",
  "line.ext": "Line Amount / Sales",
  line_ext: "Line Amount / Sales",
  "line.net.gp$": "Gross Profit",
  "line.net.gp": "Gross Profit",
  line_net_gp: "Gross Profit",
  "mdse.amt": "Merchandise Amount",
  mdse_amt: "Merchandise Amount",
  mdseamt: "Merchandise Amount",
  "main.vname": "Vendor",
  main_vname: "Vendor",
  vendor: "Vendor",
  slsman: "Salesman",
  salesman: "Salesman",
  slmn_name_full: "Salesman",
  cust: "Account #",
  "cust#": "Account #",
  cust_num: "Account #",
  custnum: "Account #",
  "ord#": "Order",
  ordnum: "Order",
  "invoice#": "Invoice",
  invoice_num: "Invoice",
  invoicenum: "Invoice",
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

function titleCaseToken(token: string, index: number): string {
  if (!token) return token;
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

export function humanizeFieldLabel(key?: unknown): string {
  const raw = String(key == null ? "" : key).trim();
  if (!raw) return "";
  const dotted = lookupKey(raw);
  const compact = compactKey(raw);
  const mapped = FIELD_LABELS[dotted] || FIELD_LABELS[compact] || FIELD_LABELS[raw.toLowerCase()];
  if (mapped) return mapped;
  return fallbackFieldLabel(raw);
}
