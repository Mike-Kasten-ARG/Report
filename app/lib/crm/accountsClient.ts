import type { CrmAccount } from "./accountsModel";
import { mapCrmAccountRows } from "./accountsModel";
import { CRM_ACCOUNTS_API_HREF, CRM_ACCOUNTS_SEARCH_PARAM } from "./accountsRoutes";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export async function fetchCrmAccounts(
  opts: { q?: string; lite?: boolean },
  fetcher: typeof fetch = fetch
): Promise<{
  accounts: CrmAccount[];
  q: string;
  truncated: boolean;
  lite: boolean;
  error: string;
  status: number;
}> {
  const params = new URLSearchParams();
  const q = text(opts.q);
  if (q) params.set(CRM_ACCOUNTS_SEARCH_PARAM, q);
  if (opts.lite) params.set("lite", "1");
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
    error: text(record.error) || (res.ok ? "" : "Failed to load CRM accounts"),
    status: res.status,
  };
}
