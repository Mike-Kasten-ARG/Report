/** Visible data-quality helpers for tables and report builder. Never emit null/undefined literals. */

import { humanizeFieldLabel } from "./format/labels";

const BLANK_TOKENS: Record<string, boolean> = {
  "": true,
  "-": true,
  "—": true,
  "–": true,
  "n/a": true,
  null: true,
  undefined: true,
  nan: true,
};

const LABEL_FIX: Record<string, string> = {
  prod: "Product",
  "prod#": "Product",
  prodnum: "Product",
  prod_num: "Product",
  proddesc: "Description",
  prod_desc: "Description",
  whse: "Warehouse",
  warehouse: "Warehouse",
  "qty.bo": "Qty backordered",
  qtybo: "Qty backordered",
  qty_bo: "Qty backordered",
  "ord#": "Order",
  ordnum: "Order",
  slsman: "Salesman",
  salesman: "Salesman",
  cust: "Account #",
  "cust#": "Account #",
  cust_num: "Account #",
  custnum: "Account #",
  name: "Name",
  label: "Name",
};

function normToken(value: unknown): string {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

export function isBlankDisplay(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "number") return !Number.isFinite(value);
  const text = String(value).trim();
  if (!text) return true;
  return !!BLANK_TOKENS[normToken(text)];
}

export function displayCell(value: unknown, formatted?: string): string {
  if (formatted != null) return isBlankDisplay(formatted) ? "—" : String(formatted);
  if (isBlankDisplay(value)) return "—";
  return String(value);
}

export function humanizeKey(key?: string): string {
  return humanizeFieldLabel(key);
}

function looksRawFieldKey(text: string): boolean {
  if (!text) return false;
  if (/[.#_]/.test(text)) return true;
  if (text === text.toUpperCase() && /[A-Z]/.test(text) && text.length <= 24) return true;
  return !!LABEL_FIX[normToken(text)];
}

export function displayLabel(label: unknown, key?: string): string {
  if (!isBlankDisplay(label)) {
    const text = String(label).trim();
    if (looksRawFieldKey(text)) {
      const mapped = humanizeFieldLabel(text) || LABEL_FIX[normToken(text)];
      if (mapped) return mapped;
    }
    if (key && text === key) {
      const pretty = humanizeFieldLabel(key);
      if (pretty) return pretty;
    }
    return text;
  }
  return humanizeFieldLabel(key) || "Column";
}
