/**
 * Combined-mode open-order / quotes page filters.
 *
 * Catalog values follow the #400 salesman pair convention (`tag:code`) and
 * also accept Wave 1 `tag|code`. Labels use CPG · / BF ·. Single-tenant
 * catalogs stay string[]. SQL binds an empty tenant string (not NULL) so the
 * tenant-scope NULL-escape lint does not fire.
 */

import { NextResponse } from "next/server";
import { TenantAuthError } from "./auth/sessionTenant";
import { isSalesmanScopeUnavailableError } from "./auth/userSalesmanScope";
import { combinedChartLabel } from "./combinedChartLabel";

export const OPEN_ORDERS_FAILED = "Failed to load open orders";
export const QUOTES_FAILED = "Failed to load quotes";

export type FilterCatalogItem = {
  value: string;
  label: string;
  tenant: string;
};

export type FilterCatalog = string[] | FilterCatalogItem[];

export function splitTenantQualifiedFilter(
  raw: string | null | undefined
): { value: string | null; tenant: string } {
  const text = String(raw == null ? "" : raw).trim();
  if (!text || text.toLowerCase() === "all") return { value: null, tenant: "" };
  const colon = text.indexOf(":");
  if (colon > 0 && colon < text.length - 1) {
    const tag = text.slice(0, colon).trim();
    const code = text.slice(colon + 1).trim();
    if (tag && code) return { value: code, tenant: tag };
  }
  const pipe = text.indexOf("|");
  if (pipe > 0 && pipe < text.length - 1) {
    const tag = text.slice(0, pipe).trim();
    const code = text.slice(pipe + 1).trim();
    if (tag && code) return { value: code, tenant: tag };
  }
  return { value: text, tenant: "" };
}

export function presentFilterCatalog(
  rows: Array<{ label?: unknown; tenant_tag?: unknown; tenantTag?: unknown }> | null | undefined,
  combined: boolean
): FilterCatalog {
  const list = Array.isArray(rows) ? rows : [];
  if (!combined) {
    const out: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const label = String(list[i].label || "").trim();
      if (label) out.push(label);
    }
    return out;
  }
  const out: FilterCatalogItem[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    const code = String(list[i].label || "").trim();
    const tag = String(list[i].tenant_tag || list[i].tenantTag || "").trim();
    if (!code || !tag) continue;
    const value = tag + ":" + code;
    const key = value.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push({
      value: value,
      label: combinedChartLabel({ tenant: tag }, code),
      tenant: tag,
    });
  }
  out.sort(function (a, b) {
    if (a.label < b.label) return -1;
    if (a.label > b.label) return 1;
    return 0;
  });
  return out;
}

export function mergeTenantFilterCatalogs(
  parts: Array<{ tag: string; items: string[] }>
): FilterCatalogItem[] {
  const rows: Array<{ label: string; tenant_tag: string }> = [];
  for (let i = 0; i < parts.length; i++) {
    const tag = String(parts[i].tag || "").trim();
    const items = parts[i].items || [];
    for (let j = 0; j < items.length; j++) {
      rows.push({ label: items[j], tenant_tag: tag });
    }
  }
  return presentFilterCatalog(rows, true) as FilterCatalogItem[];
}

export function tenantScopeFailedResponse(err: unknown, fallback: string): NextResponse {
  if (err instanceof TenantAuthError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (isSalesmanScopeUnavailableError(err)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  console.error("[open-orders]", err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
