/**
 * CRM Prospects routes (Path A).
 *
 * Ownership:
 *   Coder 5 — `/crm` layout + CRM_NAV (Prospects tab is the allowed shared-nav slot)
 *   Coder 3 — `/crm/opportunities` + `/crm/quotes` (do not edit)
 *   Coder 4 — `/crm/contacts` (do not edit; no customer-name-beside-contact work)
 *   This coder — `/crm/prospects`, `/crm/prospects/[id]`, `/api/crm/prospects`
 *
 * Storage Path A: public.crm_opportunities with stage=Lead.
 * Do not CREATE public.crm_prospects until Hermes confirms Path B.
 */

export const CRM_PROSPECTS_HREF = "/crm/prospects";
export const CRM_PROSPECTS_API_HREF = "/api/crm/prospects";
export const CRM_PROSPECTS_SEARCH_PARAM = "q";
export const CRM_PROSPECTS_TABLE_A = "public.crm_opportunities";
export const CRM_PROSPECTS_STAGE = "Lead";

export function crmProspectHref(prospectId?: string | null): string {
  const id = String(prospectId == null ? "" : prospectId).trim();
  if (!id) return CRM_PROSPECTS_HREF;
  return CRM_PROSPECTS_HREF + "/" + encodeURIComponent(id);
}

export function crmProspectsHref(q?: string | null): string {
  const query = String(q == null ? "" : q).trim();
  if (!query) return CRM_PROSPECTS_HREF;
  return CRM_PROSPECTS_HREF + "?" + CRM_PROSPECTS_SEARCH_PARAM + "=" + encodeURIComponent(query);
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
