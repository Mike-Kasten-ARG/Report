/**
 * Demo Mode name search.
 *
 * Overlay mapping is hash-based, so a partial disguised name cannot be inverted
 * in SQL. Match the deterministic display name in app code instead.
 * Numeric identity queries (customer #) still hit the warehouse id.
 * Non-Demo keeps matching real names.
 */

import { overlayCustomerName, overlayProductLinePickerLabel, overlaySalesmanName, overlayVendorName } from "./overlay";

export function isNumericIdentityQuery(query: string): boolean {
  return /^[0-9]+$/.test(String(query || "").trim());
}

export function displayNameMatchesNeedle(displayName: string, needle: string): boolean {
  const n = String(needle || "").trim().toLowerCase();
  if (!n) return true;
  return String(displayName || "").toLowerCase().indexOf(n) >= 0;
}

export function identityMatchesSearch(opts: {
  needle: string;
  displayName: string;
  rawId?: string;
  rawName?: string;
  extraDisplay?: string;
  demo: boolean;
}): boolean {
  const needle = String(opts.needle || "").trim();
  if (!needle) return true;
  if (displayNameMatchesNeedle(opts.displayName, needle)) return true;
  if (opts.extraDisplay && displayNameMatchesNeedle(opts.extraDisplay, needle)) return true;
  if (!opts.demo) {
    if (opts.rawId && displayNameMatchesNeedle(opts.rawId, needle)) return true;
    if (opts.rawName && displayNameMatchesNeedle(opts.rawName, needle)) return true;
    return false;
  }
  if (isNumericIdentityQuery(needle) && opts.rawId && displayNameMatchesNeedle(opts.rawId, needle)) {
    return true;
  }
  return false;
}

export function filterIdentitySearch<T>(
  rows: T[],
  needle: string,
  demo: boolean,
  fields: (row: T) => { displayName: string; rawId?: string; rawName?: string; extraDisplay?: string },
  limit?: number
): T[] {
  const list = Array.isArray(rows) ? rows : [];
  const cap = limit != null && Number.isFinite(Number(limit)) ? Math.max(0, Math.floor(Number(limit))) : list.length;
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    const next = fields(list[i]);
    if (!identityMatchesSearch({ needle: needle, demo: demo, displayName: next.displayName, rawId: next.rawId, rawName: next.rawName, extraDisplay: next.extraDisplay })) {
      continue;
    }
    out.push(list[i]);
    if (out.length >= cap) break;
  }
  return out;
}

export function filterCustomerSearchRows(
  rows: Array<{ cust: string; name: string }>,
  needle: string,
  demo: boolean,
  limit?: number
): Array<{ cust: string; name: string }> {
  return filterIdentitySearch(
    rows,
    needle,
    demo,
    function (row) {
      return {
        displayName: demo ? overlayCustomerName(row.cust) : row.name,
        rawId: row.cust,
        rawName: row.name,
      };
    },
    limit
  );
}

export function filterVendorSearchRows(
  rows: Array<{ vendor: string; name: string }>,
  needle: string,
  demo: boolean,
  limit?: number
): Array<{ vendor: string; name: string }> {
  return filterIdentitySearch(
    rows,
    needle,
    demo,
    function (row) {
      return {
        displayName: demo ? overlayVendorName(row.vendor || row.name) : row.name,
        rawId: row.vendor,
        rawName: row.name,
      };
    },
    limit
  );
}

export function filterSalesmanSearchRows(
  rows: Array<{ id: string; name: string; sub?: string }>,
  needle: string,
  demo: boolean,
  limit?: number
): Array<{ id: string; name: string; sub?: string }> {
  return filterIdentitySearch(
    rows,
    needle,
    demo,
    function (row) {
      return {
        displayName: demo ? overlaySalesmanName(row.id || row.name) : row.name,
        extraDisplay: row.sub,
        rawId: row.id,
        rawName: row.name,
      };
    },
    limit
  );
}

export function filterProductLineSearchRows(
  rows: Array<{ id: string; name: string }>,
  needle: string,
  demo: boolean,
  limit?: number
): Array<{ id: string; name: string }> {
  return filterIdentitySearch(
    rows,
    needle,
    demo,
    function (row) {
      return {
        displayName: demo ? overlayProductLinePickerLabel(row.id || row.name) : row.name,
        rawId: row.id,
        rawName: row.name,
      };
    },
    limit
  );
}
