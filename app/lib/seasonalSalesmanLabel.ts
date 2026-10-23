/**
 * Seasonal No-Show salesman display only.
 * Filter values stay Inform codes / `tag:code` pairs. Other pages keep
 * formatSalesmanOptionLabel (`Name (code)` / pair labels).
 */

import { formatDateTimeET } from "./format/datetime";

export const SEASONAL_SALESMAN_NOTE =
  "Counts only seasons sold under the selected salesman code. Customers recently moved from another rep may not appear until they have two seasons under this code.";

export function showSeasonalSalesmanNote(input: {
  salesmanFilter?: string | null;
  salesmanRestricted?: boolean | null;
}): boolean {
  const filter = String(input && input.salesmanFilter ? input.salesmanFilter : "").trim();
  if (filter && filter.toLowerCase() !== "all") return true;
  return !!(input && input.salesmanRestricted);
}

export function seasonalSalesmanNoteText(input: {
  salesmanFilter?: string | null;
  salesmanRestricted?: boolean | null;
}): string | null {
  return showSeasonalSalesmanNote(input) ? SEASONAL_SALESMAN_NOTE : null;
}

export function formatSeasonalInvoiceThisSeason(value: unknown): string {
  if (value == null || value === "") return "None";
  const text = String(value).trim();
  if (!text) return "None";
  return formatDateTimeET(text, "None");
}

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function titleCaseWords(text: string): string {
  const parts = text.split(/\s+/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const word = parts[i];
    if (!word) continue;
    out.push(word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  }
  return out.join(" ");
}

/** "MAYES, ELLEN" → "Ellen Mayes"; "ELLEN MAYES" → "Ellen Mayes". */
export function normalizeSeasonalSalesmanName(name: unknown): string {
  const raw = str(name);
  if (!raw) return "";
  const comma = raw.indexOf(",");
  if (comma > 0 && comma < raw.length - 1) {
    const last = raw.slice(0, comma).trim();
    const first = raw.slice(comma + 1).trim();
    if (last && first && first.indexOf(",") < 0) {
      return titleCaseWords(first + " " + last);
    }
  }
  return titleCaseWords(raw);
}

function nameMissing(name: string, code: string): boolean {
  if (!name) return true;
  const lower = name.toLowerCase();
  if (lower === "unknown") return true;
  if (code && lower === code.toLowerCase()) return true;
  return false;
}

export function isSeasonalNoShowPath(pathname: unknown): boolean {
  const path = str(pathname).replace(/\/+$/, "");
  return path === "/invoice-dash/seasonal-no-show" || path.endsWith("/invoice-dash/seasonal-no-show");
}

function pairFromValue(value: unknown): { tag: string; code: string } {
  const token = str(value);
  const idx = token.indexOf(":");
  if (idx > 0 && idx < token.length - 1) {
    return { tag: token.slice(0, idx).trim(), code: token.slice(idx + 1).trim() };
  }
  return { tag: "", code: token };
}

function nameFromPairLabel(label: string, tag: string, code: string): string {
  let name = str(label);
  if (!name) return "";
  const mid = name.indexOf(" \u00b7 ");
  if (mid >= 0) name = name.slice(mid + 3).trim();
  else {
    const ascii = name.indexOf(" - ");
    const en = name.indexOf(" \u2013 ");
    const cut = ascii >= 0 ? ascii : en;
    if (cut >= 0) name = name.slice(cut + 3).trim();
  }
  if (!name) return "";
  if (code && name.toLowerCase() === code.toLowerCase()) return "";
  const tagUp = str(tag).toUpperCase();
  if (tagUp && name.toUpperCase() === tagUp) return "";
  return name;
}

export function formatSeasonalSalesmanLabel(input: {
  code?: unknown;
  name?: unknown;
  tenantTag?: unknown;
}): string {
  const code = str(input && input.code);
  const tenant = str(input && input.tenantTag).toUpperCase();
  const pretty = normalizeSeasonalSalesmanName(input && input.name);
  if (!code) return pretty;
  const prefix = tenant ? tenant + " " + code : code;
  if (nameMissing(pretty, code)) return prefix;
  return prefix + " - " + pretty;
}

export function formatSeasonalSalesmanOptionLabel(option: {
  value?: unknown;
  label?: unknown;
  tenantTag?: unknown;
} | string): string {
  if (typeof option === "string") {
    const pair = pairFromValue(option);
    return formatSeasonalSalesmanLabel({
      code: pair.code,
      name: "",
      tenantTag: pair.tag,
    });
  }
  const pair = pairFromValue(option && option.value);
  const tagged = pair.tag || str(option && option.tenantTag);
  const combined = !!pair.tag;
  return formatSeasonalSalesmanLabel({
    code: pair.code,
    name: nameFromPairLabel(str(option && option.label), tagged, pair.code),
    tenantTag: combined ? tagged : "",
  });
}
