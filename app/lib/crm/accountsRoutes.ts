/**
 * CRM Accounts routes (this coder).
 *
 * Ownership lock:
 *   Coder 5 — `/crm` layout + Accounts|Contacts nav + shared CRM_DATABASE_URL helper
 *   This coder — `/crm/accounts` list + `/crm/accounts/[id]` detail + `/api/crm/accounts`
 *   Customer variance (this PR) — `/api/crm/accounts/[id]/variance` + `/api/mikes-360/customers/[id]/variance`
 *   Coder 2 — Invoice Dash rollup variance (`/api/invoice/*`). Do not share helpers.
 *   Coder 4 — `/crm/contacts` + `/api/crm/contacts` (do not touch)
 *
 * Deep-link shape (stable id = nteCustomerId from public.nte_customer):
 *   Accounts list     /crm/accounts
 *   Account detail    /crm/accounts/<nteCustomerId>
 *   Contacts slot     /crm/contacts?nteCustomerId=<nteCustomerId>
 *   Customer 360      /mikes-360/customer?customer=<inform_customer_id>
 *                     only when inform_customer_id is present (existing BI 360 contract)
 *   Collections chrome stays on /collections/* — not on CRM account detail.
 */

import { customer360Href, customer360Id } from "../mikes360/customerHref";

export const CRM_ACCOUNTS_HREF = "/crm/accounts";
export const CRM_ACCOUNTS_API_HREF = "/api/crm/accounts";
export const CRM_CONTACTS_HREF = "/crm/contacts";
export const CRM_CONTACTS_QUERY_PARAM = "nteCustomerId";
export const CRM_ACCOUNTS_SEARCH_PARAM = "q";
export { CRM_OWNER_PARAM } from "./ownerFilters";

/** Tenant YB — v1 CRM accounts scope on public.nte_customer. */
export const CRM_YB_TENANT_ID = "57baba9b-11f3-4fb2-af43-a0354a48421b";
export const CRM_YB_COMPANY_TAG = "yb";

export function crmAccountHref(nteCustomerId?: string | null): string {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return CRM_ACCOUNTS_HREF;
  return CRM_ACCOUNTS_HREF + "/" + encodeURIComponent(id);
}

export function crmAccountsHref(qOrOpts?: string | null | { q?: string | null; owner?: string | null }): string {
  const opts = qOrOpts && typeof qOrOpts === "object" ? qOrOpts : { q: qOrOpts };
  const params = new URLSearchParams();
  const query = String(opts && opts.q != null ? opts.q : "").trim();
  if (query) params.set(CRM_ACCOUNTS_SEARCH_PARAM, query);
  const owner = String(opts && opts.owner != null ? opts.owner : "").trim();
  if (owner && owner.toLowerCase() !== "all") params.set("owner", owner);
  const qs = params.toString();
  return qs ? CRM_ACCOUNTS_HREF + "?" + qs : CRM_ACCOUNTS_HREF;
}

export function crmAccountsApiHref(q?: string | null): string {
  const query = String(q == null ? "" : q).trim();
  if (!query) return CRM_ACCOUNTS_API_HREF;
  return CRM_ACCOUNTS_API_HREF + "?" + CRM_ACCOUNTS_SEARCH_PARAM + "=" + encodeURIComponent(query);
}

export function crmAccountApiHref(nteCustomerId?: string | null): string {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return CRM_ACCOUNTS_API_HREF;
  return CRM_ACCOUNTS_API_HREF + "/" + encodeURIComponent(id);
}

/** In-account YTD variance. Not Invoice Dash `/api/invoice/*`. */
export function crmAccountVarianceApiHref(nteCustomerId?: string | null): string {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return CRM_ACCOUNTS_API_HREF;
  return CRM_ACCOUNTS_API_HREF + "/" + encodeURIComponent(id) + "/variance";
}

/** Server-assembled 60-second meeting Brief. Not Invoice Dash. */
export function crmAccountMeetingPrepApiHref(nteCustomerId?: string | null): string {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return CRM_ACCOUNTS_API_HREF;
  return CRM_ACCOUNTS_API_HREF + "/" + encodeURIComponent(id) + "/meeting-prep";
}

/** Coder 4 owns this route. Accounts only deep-links; it does not render Contacts. */
export function crmContactsHref(nteCustomerId?: string | null): string {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return CRM_CONTACTS_HREF;
  return CRM_CONTACTS_HREF + "?" + CRM_CONTACTS_QUERY_PARAM + "=" + encodeURIComponent(id);
}

/** Existing BI Customer 360. Empty / Unknown inform_customer_id → no link. */
export function crmAccount360Href(informCustomerId?: string | null): string {
  const id = customer360Id({ customerId: informCustomerId });
  if (!id) return "";
  return customer360Href({ customerId: id });
}

export function searchQueryFromParams(searchParams: { q?: string | string[] } | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.q;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim();
}
