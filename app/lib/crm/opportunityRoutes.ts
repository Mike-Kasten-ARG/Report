/**
 * CRM Opportunities / Quotes routes (this coder).
 *
 * Ownership lock:
 *   Coder 5 — `/crm` layout + CRM_NAV + shared getCrmSql() (app/lib/crm/db.ts)
 *   Coder 3 — `/crm/accounts` + `/crm/accounts/[id]` (do not touch)
 *   Coder 4 — `/crm/contacts` + `/api/crm/contacts` (do not touch)
 *   This coder — `/crm/opportunities`, `/crm/opportunities/dash`, `/crm/opportunities/[id]`,
 *                `/crm/quotes`, `/api/crm/opportunities`, `/api/crm/opportunities/dash`,
 *                `/api/crm/quotes`
 *
 * Shared nav hook: Pipeline is /crm/opportunities; Manager Dashboard is /crm/opportunities/dash.
 * Activity stays reserved. Do not add a parallel opportunity store.
 *
 * Account link (Coder 3 contract): `/crm/accounts/<nteCustomerId>`
 */

import { crmAccountHref } from "./accountsRoutes";
import { appendOwnerParam } from "./ownerFilters";

export { CRM_OWNER_PARAM, ownerFilterFromParams } from "./ownerFilters";

export const CRM_OPPORTUNITIES_HREF = "/crm/opportunities";
export const CRM_OPPORTUNITIES_DASH_HREF = "/crm/opportunities/dash";
export const CRM_OPPORTUNITIES_API_HREF = "/api/crm/opportunities";
export const CRM_OPPORTUNITIES_DASH_API_HREF = "/api/crm/opportunities/dash";
export const CRM_OPPORTUNITIES_VARIANCE_API_HREF = "/api/crm/opportunities/variance";
export const CRM_QUOTES_HREF = "/crm/quotes";
export const CRM_QUOTES_API_HREF = "/api/crm/quotes";
export const CRM_ORDERS_HREF = "/crm/orders";
export const CRM_ORDERS_API_HREF = "/api/crm/orders";
export const CRM_WAREHOUSE_QUOTES_TABLE = "public.nte_quotes_h";
export const CRM_QUOTE_STATUS_PARAM = "status";
export const CRM_OPPORTUNITIES_SEARCH_PARAM = "q";
export const CRM_OPPORTUNITIES_ACCOUNT_KEYS_PARAM = "accountKeys";
export const CRM_OPPORTUNITIES_STAGE_PARAM = "stage";
export const CRM_STALE_PARAM = "stale";
export const CRM_STALE_DAYS_PARAM = "staleDays";
export const CRM_STALE_DAYS_DEFAULT = 14;

export const CRM_OPPORTUNITIES_TABLE = "public.crm_opportunities";
export const CRM_QUOTES_TABLE = "public.crm_quotes";

export function crmOpportunityHref(opportunityId?: string | null): string {
  const id = String(opportunityId == null ? "" : opportunityId).trim();
  if (!id) return CRM_OPPORTUNITIES_HREF;
  return CRM_OPPORTUNITIES_HREF + "/" + encodeURIComponent(id);
}

/** Detail URL that preselects a stage so Quote/Won/Lost can collect next_action + due. */
export function crmOpportunityStageHref(opportunityId?: string | null, stage?: string | null): string {
  const href = crmOpportunityHref(opportunityId);
  const next = String(stage == null ? "" : stage).trim();
  if (!next || href === CRM_OPPORTUNITIES_HREF) return href;
  return href + "?" + CRM_OPPORTUNITIES_STAGE_PARAM + "=" + encodeURIComponent(next);
}

export function crmOpportunitiesHref(opts?: {
  q?: string | null;
  stage?: string | null;
  stale?: boolean | string | null;
  staleDays?: number | string | null;
  owner?: string | null;
}): string {
  const params = new URLSearchParams();
  const q = String(opts && opts.q != null ? opts.q : "").trim();
  const stage = String(opts && opts.stage != null ? opts.stage : "").trim();
  if (q) params.set(CRM_OPPORTUNITIES_SEARCH_PARAM, q);
  if (stage) params.set(CRM_OPPORTUNITIES_STAGE_PARAM, stage);
  appendOwnerParam(params, opts && opts.owner);
  appendStaleParams(params, opts);
  const qs = params.toString();
  return qs ? CRM_OPPORTUNITIES_HREF + "?" + qs : CRM_OPPORTUNITIES_HREF;
}

export function crmOpportunitiesDashHref(opts?: {
  stale?: boolean | string | null;
  staleDays?: number | string | null;
  owner?: string | null;
}): string {
  const params = new URLSearchParams();
  appendOwnerParam(params, opts && opts.owner);
  appendStaleParams(params, opts);
  const qs = params.toString();
  return qs ? CRM_OPPORTUNITIES_DASH_HREF + "?" + qs : CRM_OPPORTUNITIES_DASH_HREF;
}

function staleFlag(value: unknown): boolean {
  if (value === true) return true;
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "stale" || raw === "only";
}

function staleDaysValue(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return CRM_STALE_DAYS_DEFAULT;
  return n > 365 ? 365 : n;
}

function appendStaleParams(
  params: URLSearchParams,
  opts?: { stale?: boolean | string | null; staleDays?: number | string | null } | null
): void {
  if (!opts) return;
  if (staleFlag(opts.stale)) params.set(CRM_STALE_PARAM, "1");
  if (opts.staleDays != null && String(opts.staleDays).trim() !== "") {
    const days = staleDaysValue(opts.staleDays);
    if (days !== CRM_STALE_DAYS_DEFAULT) params.set(CRM_STALE_DAYS_PARAM, String(days));
  }
}

export function crmOpportunityVarianceApiHref(ids?: string[] | null): string {
  const list = Array.isArray(ids) ? ids : [];
  const params = new URLSearchParams();
  const kept: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    const id = String(list[i] == null ? "" : list[i]).trim();
    if (!id || seen[id]) continue;
    seen[id] = true;
    kept.push(id);
  }
  if (kept.length) {
    return (
      CRM_OPPORTUNITIES_VARIANCE_API_HREF +
      "?ids=" +
      kept
        .map(function (id) {
          return encodeURIComponent(id);
        })
        .join(",")
    );
  }
  return CRM_OPPORTUNITIES_VARIANCE_API_HREF;
}

export function crmOpportunityApiHref(opportunityId?: string | null): string {
  const id = String(opportunityId == null ? "" : opportunityId).trim();
  if (!id) return CRM_OPPORTUNITIES_API_HREF;
  return CRM_OPPORTUNITIES_API_HREF + "/" + encodeURIComponent(id);
}

/** LIVE Today stage slot — PATCH next_action + due / nextActionAt aliases. */
export function crmOpportunityNextActionApiHref(opportunityId?: string | null): string {
  const href = crmOpportunityApiHref(opportunityId);
  if (href === CRM_OPPORTUNITIES_API_HREF) return href;
  return href + "/next-action";
}

export function crmQuotesHref(
  qOrOpts?: string | null | { q?: string | null; status?: string | null; owner?: string | null }
): string {
  const opts = qOrOpts && typeof qOrOpts === "object" ? qOrOpts : { q: qOrOpts };
  const params = new URLSearchParams();
  const q = String(opts && opts.q != null ? opts.q : "").trim();
  const status = String(opts && opts.status != null ? opts.status : "").trim();
  if (q) params.set(CRM_OPPORTUNITIES_SEARCH_PARAM, q);
  if (status) params.set(CRM_QUOTE_STATUS_PARAM, status);
  appendOwnerParam(params, opts && opts.owner);
  const qs = params.toString();
  return qs ? CRM_QUOTES_HREF + "?" + qs : CRM_QUOTES_HREF;
}

export function crmQuoteHref(quoteId?: string | null): string {
  const id = String(quoteId == null ? "" : quoteId).trim();
  if (!id) return CRM_QUOTES_HREF;
  return CRM_QUOTES_HREF + "/" + encodeURIComponent(id);
}

export function crmQuoteApiHref(quoteId?: string | null): string {
  const id = String(quoteId == null ? "" : quoteId).trim();
  if (!id) return CRM_QUOTES_API_HREF;
  return CRM_QUOTES_API_HREF + "/" + encodeURIComponent(id);
}

export function crmOrderHref(orderNum?: string | null): string {
  const id = String(orderNum == null ? "" : orderNum).trim();
  if (!id) return CRM_ORDERS_HREF;
  return CRM_ORDERS_HREF + "/" + encodeURIComponent(id);
}

export function crmOrderApiHref(orderNum?: string | null): string {
  const id = String(orderNum == null ? "" : orderNum).trim();
  if (!id) return CRM_ORDERS_API_HREF;
  return CRM_ORDERS_API_HREF + "/" + encodeURIComponent(id);
}

export function crmOpportunityAccountHref(nteCustomerId?: string | null): string | null {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return null;
  return crmAccountHref(id);
}

export const CRM_OPPORTUNITIES_ACCOUNT_PARAM = "nteCustomerId";
export const CRM_OPPORTUNITIES_NEW_PARAM = "new";

/** Pipeline create form prefilled with this account. */
export function crmNewOpportunityHref(nteCustomerId?: string | null): string {
  const params = new URLSearchParams();
  params.set(CRM_OPPORTUNITIES_NEW_PARAM, "1");
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (id) params.set(CRM_OPPORTUNITIES_ACCOUNT_PARAM, id);
  return CRM_OPPORTUNITIES_HREF + "?" + params.toString();
}

export function newOpportunityFromParams(
  searchParams: { new?: string | string[] } | null | undefined
): boolean {
  if (!searchParams) return false;
  const raw = searchParams.new;
  const value = String(Array.isArray(raw) ? raw[0] : raw || "")
    .trim()
    .toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "new";
}

export function accountIdFromOpportunityParams(
  searchParams:
    | { nteCustomerId?: string | string[]; nte_customer_id?: string | string[]; account?: string | string[] }
    | null
    | undefined
): string {
  if (!searchParams) return "";
  const raw =
    searchParams.nteCustomerId != null
      ? searchParams.nteCustomerId
      : searchParams.nte_customer_id != null
        ? searchParams.nte_customer_id
        : searchParams.account;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = String(value == null ? "" : value).trim();
  if (!id || id === "undefined" || id === "null" || id.length > 200) return "";
  return id;
}

export function searchQueryFromParams(searchParams: { q?: string | string[] } | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.q;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim();
}

export function accountKeysFromParams(
  searchParams: { accountKeys?: string | string[] } | null | undefined
): string[] {
  if (!searchParams) return [];
  const raw = searchParams.accountKeys;
  const value = Array.isArray(raw) ? raw.join(",") : raw;
  const parts = String(value || "").split(",");
  const out: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < parts.length; i++) {
    const key = String(parts[i] || "").trim();
    if (!key) continue;
    const folded = key.toLowerCase();
    if (seen[folded]) continue;
    seen[folded] = true;
    out.push(key);
  }
  return out;
}

export function crmOpportunitiesApiHref(opts?: {
  q?: string | null;
  accountKeys?: string[] | null;
  stage?: string | null;
}): string {
  const params = new URLSearchParams();
  const q = String(opts && opts.q != null ? opts.q : "").trim();
  const stage = String(opts && opts.stage != null ? opts.stage : "").trim();
  const keys = opts && Array.isArray(opts.accountKeys) ? opts.accountKeys : [];
  if (q) params.set(CRM_OPPORTUNITIES_SEARCH_PARAM, q);
  if (keys.length) params.set(CRM_OPPORTUNITIES_ACCOUNT_KEYS_PARAM, keys.join(","));
  if (stage) params.set(CRM_OPPORTUNITIES_STAGE_PARAM, stage);
  const qs = params.toString();
  return qs ? CRM_OPPORTUNITIES_API_HREF + "?" + qs : CRM_OPPORTUNITIES_API_HREF;
}

export function stageQueryFromParams(searchParams: { stage?: string | string[] } | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.stage;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim();
}

export function quoteStatusFromParams(searchParams: { status?: string | string[] } | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.status;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim().toLowerCase();
}
