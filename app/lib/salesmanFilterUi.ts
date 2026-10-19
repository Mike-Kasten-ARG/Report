/**
 * Client-safe salesman filter UI helpers.
 * URL param: `salesman` as CSV (`salesman=CT,H`) or repeated values.
 * Omit / empty / `all` means All (tenant admin) or All mine (salesman).
 */

import { parseSalesmanPairParam, parseSalesmanValue, uniqueSlsmanCodes } from "./auth/salesmanFilter";
import { setCsvParam, type CsvSearchParams } from "./dimensionFilters";

export const SALESMAN_FILTER_PARAM = "salesman";
export const SALESMAN_ALL_LABEL = "All";
export const SALESMAN_ALL_MINE_LABEL = "All mine";

export type SalesmanFilterOption = {
  value: string;
  label: string;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function isSalesmanUserType(userType?: string | null): boolean {
  return str(userType).toLowerCase() === "salesman";
}

/** Demo overlay keys on the Inform code. Combined values are `tag:code`. */
export function salesmanCodeForOverlay(value: unknown): string {
  const token = str(value);
  const idx = token.indexOf(":");
  if (idx > 0 && idx < token.length - 1) return token.slice(idx + 1);
  return token;
}

/** Tenant Admin / Master / Demo → All. Salesman → All mine. */
export function salesmanAllOptionLabel(userType?: string | null): string {
  return isSalesmanUserType(userType) ? SALESMAN_ALL_MINE_LABEL : SALESMAN_ALL_LABEL;
}

function namesEqual(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

function labelAlreadyHasCode(label: string, code: string) {
  const lower = label.toLowerCase();
  const needle = code.toLowerCase();
  return (
    lower.indexOf("(" + needle + ")") >= 0 ||
    lower.lastIndexOf(" " + needle) === lower.length - (needle.length + 1)
  );
}

/** Display name plus Inform code: `Chris Thompson (CT)`. Combined server labels stay as-is. */
export function formatSalesmanOptionLabel(option: { value?: string; label?: string } | string): string {
  if (typeof option === "string") return str(option);
  const code = str(option.value);
  const name = str(option.label);
  if (!code) return name;
  if (code.indexOf(":") > 0) return name || code;
  if (!name || namesEqual(name, code)) return code;
  if (labelAlreadyHasCode(name, code)) return name;
  return name + " (" + code + ")";
}

export function normalizeSalesmanOptions(raw: unknown): SalesmanFilterOption[] {
  if (!Array.isArray(raw)) return [];
  const out: SalesmanFilterOption[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    let value = "";
    let label = "";
    if (typeof row === "string" || typeof row === "number") {
      value = str(row);
      label = value;
    } else if (row && typeof row === "object") {
      const rec = row as { value?: unknown; id?: unknown; label?: unknown; name?: unknown };
      value = str(rec.value != null ? rec.value : rec.id);
      label = str(rec.label != null ? rec.label : rec.name);
    }
    const key = value.toLowerCase();
    if (!value || key === "all" || seen[key]) continue;
    seen[key] = true;
    out.push({ value: value, label: label || value });
  }
  return out;
}

export function parseSalesmanCsv(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : String(value == null ? "" : value).split(",");
  return uniqueSlsmanCodes(raw);
}

export function parseSalesmanSearchParam(searchParams: CsvSearchParams): string[] {
  return parseSalesmanPairParam(searchParams);
}

/** CSV for the URL / fetch suffix. Empty / all → omit (null). Keeps `tag:code` pairs. */
export function serializeSalesmanParam(values: unknown): string | null {
  const codes = parseSalesmanCsv(values);
  return codes.length ? codes.join(",") : null;
}

function pairToken(tag: string, code: string) {
  if (code.indexOf(":") >= 0) return code;
  return tag ? tag + ":" + code : code;
}

/** Overview / variance / trends drill: codes when present, else the visible label. Combined rows emit `tag:code`. */
export function invoiceSalesmanDrillValue(row: {
  slsmanCodes?: unknown;
  slsman_codes?: unknown;
  salesman?: unknown;
  label?: unknown;
  name?: unknown;
  id?: unknown;
  tenantTag?: unknown;
  tenant_tag?: unknown;
}): string {
  const tag = str(row.tenantTag != null ? row.tenantTag : row.tenant_tag);
  const rawCodes = row.slsmanCodes != null ? row.slsmanCodes : row.slsman_codes;
  const codes = uniqueSlsmanCodes(Array.isArray(rawCodes) ? rawCodes : String(rawCodes == null ? "" : rawCodes).split(","));
  if (codes.length) {
    if (!tag) return codes.join(",");
    const paired: string[] = [];
    for (let i = 0; i < codes.length; i++) paired.push(pairToken(tag, codes[i]));
    return paired.join(",");
  }
  const bare = str(row.salesman != null ? row.salesman : row.label != null ? row.label : row.name != null ? row.name : row.id);
  return tag && bare ? pairToken(tag, bare) : bare;
}

export function writeSalesmanSearchParam(params: URLSearchParams, values: unknown) {
  setCsvParam(params, SALESMAN_FILTER_PARAM, parseSalesmanCsv(values));
}

export function isReadOnlySalesmanFilter(input: {
  userType?: string | null;
  assignedCodes?: unknown;
  options?: Array<{ value: string }> | null;
}): boolean {
  if (!isSalesmanUserType(input.userType)) return false;
  const assigned = uniqueSlsmanCodes(input.assignedCodes);
  if (assigned.length === 1) return true;
  const options = input.options || [];
  return options.length === 1;
}

/** Keep only values present in the loaded options. Empty options → none (no stale/foreign pick). */
export function pruneSalesmanSelection(
  values: string[],
  options: Array<{ value: string }> | null | undefined
): string[] {
  const list = Array.isArray(values) ? values : [];
  const opts = Array.isArray(options) ? options : [];
  if (!list.length || !opts.length) return [];
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const value = String(list[i] || "").trim();
    if (!value) continue;
    if (salesmanOptionByValue(opts as SalesmanFilterOption[], value)) out.push(value);
  }
  return out;
}

export function salesmanOptionByValue(
  options: SalesmanFilterOption[],
  value: string
): SalesmanFilterOption | null {
  const needle = str(value).toLowerCase();
  if (!needle) return null;
  for (let i = 0; i < options.length; i++) {
    if (options[i].value.toLowerCase() === needle) return options[i];
  }
  return null;
}

export function displaySalesmanSelection(
  values: string[],
  options: SalesmanFilterOption[],
  allLabel: string
): string {
  if (!values.length) return allLabel;
  if (values.length === 1) {
    const match = salesmanOptionByValue(options, values[0]);
    const label = match ? str(match.label) : "";
    // Trigger / summary chip: use the option label as-is (already includes the
    // visible code, or a Demo-masked code). Never append the raw Inform value.
    // Unknown URL codes fall back to the code alone, not "label (code)".
    return label || str(values[0]);
  }
  return values.length + " reps";
}
