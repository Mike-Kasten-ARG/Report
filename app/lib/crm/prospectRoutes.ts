/**
 * CRM Prospects (Path B). UI lives on Accounts (+ Create). Storage is
 * existing public.crm_prospects (Hermes applied). Do not CREATE. Do not
 * write crm_opportunities. Do not edit Contacts or Opps/Quotes pages.
 */

import { CRM_ACCOUNTS_HREF } from "./accountsRoutes";

export const CRM_PROSPECTS_HREF = CRM_ACCOUNTS_HREF;
export const CRM_PROSPECTS_API_HREF = "/api/crm/prospects";
export const CRM_PROSPECTS_TABLE = "public.crm_prospects";
export const CRM_PROSPECT_QUERY_PARAM = "prospect";
export const CRM_PROSPECTS_SEARCH_PARAM = "q";

export function crmProspectHref(prospectId?: string | null): string {
  const id = String(prospectId == null ? "" : prospectId).trim();
  if (!id) return CRM_ACCOUNTS_HREF;
  return CRM_ACCOUNTS_HREF + "?" + CRM_PROSPECT_QUERY_PARAM + "=" + encodeURIComponent(id);
}

export function crmProspectsHref(q?: string | null): string {
  const query = String(q == null ? "" : q).trim();
  if (!query) return CRM_ACCOUNTS_HREF;
  return CRM_ACCOUNTS_HREF + "?" + CRM_PROSPECTS_SEARCH_PARAM + "=" + encodeURIComponent(query);
}

export function crmProspectApiHref(prospectId?: string | null): string {
  const id = String(prospectId == null ? "" : prospectId).trim();
  if (!id) return CRM_PROSPECTS_API_HREF;
  return CRM_PROSPECTS_API_HREF + "/" + encodeURIComponent(id);
}

export function searchQueryFromParams(searchParams: { q?: string | string[] } | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.q;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim();
}

export function prospectIdFromParams(searchParams: { prospect?: string | string[] } | null | undefined): string {
  if (!searchParams) return "";
  const raw = searchParams.prospect;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || "").trim();
}
