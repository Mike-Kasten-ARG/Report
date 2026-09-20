import type { CrmAccount } from "./accountsModel";
import { mapCrmAccountRows } from "./accountsModel";
import { CRM_ACCOUNTS_API_HREF, CRM_ACCOUNTS_SEARCH_PARAM } from "./accountsRoutes";
import { CRM_OWNER_PARAM, parseOwnerFilterParam } from "./ownerFilters";
import type { GeoPoint } from "./geo";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export async function fetchCrmAccounts(
  opts: { q?: string; owner?: string; lite?: boolean; origin?: GeoPoint | null },
  fetcher: typeof fetch = fetch
): Promise<{
  accounts: CrmAccount[];
  q: string;
  truncated: boolean;
  lite: boolean;
  sort: "name" | "near";
  located: number;
  missingGeo: number;
  error: string;
  status: number;
}> {
  const params = new URLSearchParams();
  const q = text(opts.q);
  const owner = parseOwnerFilterParam(opts.owner);
  if (q) params.set(CRM_ACCOUNTS_SEARCH_PARAM, q);
  if (owner) params.set(CRM_OWNER_PARAM, owner);
  if (opts.lite) params.set("lite", "1");
  if (opts.origin) {
    params.set("sort", "near");
    params.set("lat", String(opts.origin.lat));
    params.set("lng", String(opts.origin.lng));
  }
  const qs = params.toString();
  const res = await fetcher(CRM_ACCOUNTS_API_HREF + (qs ? "?" + qs : ""));
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  const rows = Array.isArray(record.accounts) ? record.accounts : [];
  return {
    accounts: mapCrmAccountRows(rows as Record<string, unknown>[]),
    q: text(record.q) || q,
    truncated: !!record.truncated,
    lite: !!record.lite || !!opts.lite,
    sort: text(record.sort) === "near" ? "near" : "name",
    located: Number(record.located || 0),
    missingGeo: Number(record.missingGeo || 0),
    error: text(record.error) || (res.ok ? "" : "Failed to load CRM accounts"),
    status: res.status,
  };
}
