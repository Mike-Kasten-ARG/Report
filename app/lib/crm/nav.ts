/**
 * CRM shell chrome routes. Nav tabs only.
 * Home is /crm (command-center landing). /crm/homepage redirects there.
 * Coder 3 owns /crm/accounts + /crm/accounts/[id] and nests Quotes/Opps under /crm/opportunities.
 * Coder 4 owns /crm/contacts + /api/crm/contacts.
 * Collections chrome (PTP, logo, Aging/Letters/Task List) stays on /collections/* only.
 * Create Prospect is on Accounts (+ Create) → public.crm_prospects. No Prospects nav item.
 * Activity nav is chrome after Pipeline / Manager Dashboard (B6). B5 owns notes/last-touch on public.crm_activities.
 * Today is CRM #2 follow-ups due (/crm/today) after Activity. /crm/field aliases Today. Do not fold into Collections.
 * Audit is tenant-facing create log at /crm/audit (crm_audit_events). Do not fold into Activity notes.
 * Do not insert above Contacts.
 */

export const CRM_HOME_HREF = "/crm";
export const CRM_HOMEPAGE_HREF = "/crm/homepage";
export const CRM_ACCOUNTS_HREF = "/crm/accounts";
export const CRM_CONTACTS_HREF = "/crm/contacts";
export const CRM_OPPORTUNITIES_HREF = "/crm/opportunities";
export const CRM_OPPORTUNITIES_DASH_HREF = "/crm/opportunities/dash";
export const CRM_ACTIVITY_HREF = "/crm/activity";
export const CRM_TODAY_HREF = "/crm/today";
/** Alias — /crm/field redirects to /crm/today. */
export const CRM_FIELD_HREF = "/crm/field";
/** Field-sales route list — day’s + nearby stops. Today nav stays active. */
export const CRM_ROUTE_HREF = "/crm/route";
/** Coder 2 owns /crm/audit UI. Exported so writeCrmAuditEvent can share the href constant. */
export const CRM_AUDIT_HREF = "/crm/audit";
/** Manager coaching workspace. Not a header tab — Home tile + /crm/coaching. */
export const CRM_COACHING_HREF = "/crm/coaching";

export type CrmNavItem = {
  id: "home" | "accounts" | "contacts" | "opportunities" | "dash" | "activity" | "today" | "audit";
  name: string;
  path: string;
};

export const CRM_NAV: CrmNavItem[] = [
  { id: "home", name: "Home", path: CRM_HOME_HREF },
  { id: "accounts", name: "Accounts", path: CRM_ACCOUNTS_HREF },
  { id: "contacts", name: "Contacts", path: CRM_CONTACTS_HREF },
  { id: "opportunities", name: "Pipeline", path: CRM_OPPORTUNITIES_HREF },
  { id: "dash", name: "Manager Dashboard", path: CRM_OPPORTUNITIES_DASH_HREF },
  { id: "activity", name: "Activity", path: CRM_ACTIVITY_HREF },
  { id: "today", name: "Today", path: CRM_TODAY_HREF },
  { id: "audit", name: "Audit", path: CRM_AUDIT_HREF },
];

export function isCrmHomePath(pathname: string): boolean {
  const current = pathname || "";
  return (
    current === CRM_HOME_HREF ||
    current === CRM_HOME_HREF + "/" ||
    current === CRM_HOMEPAGE_HREF ||
    current === CRM_HOMEPAGE_HREF + "/"
  );
}

export function isCrmOpportunitiesDashPath(pathname: string): boolean {
  const current = pathname || "";
  return current === CRM_OPPORTUNITIES_DASH_HREF || current.startsWith(CRM_OPPORTUNITIES_DASH_HREF + "/");
}

export function crmNavActive(pathname: string, path: string): boolean {
  const current = pathname || "";
  if (path === CRM_HOME_HREF || path === CRM_HOMEPAGE_HREF) {
    return isCrmHomePath(current);
  }
  if (path === CRM_TODAY_HREF || path === CRM_FIELD_HREF || path === CRM_ROUTE_HREF) {
    return (
      current === CRM_TODAY_HREF ||
      current.startsWith(CRM_TODAY_HREF + "/") ||
      current === CRM_FIELD_HREF ||
      current.startsWith(CRM_FIELD_HREF + "/") ||
      current === CRM_ROUTE_HREF ||
      current.startsWith(CRM_ROUTE_HREF + "/")
    );
  }
  if (path === CRM_OPPORTUNITIES_DASH_HREF) {
    return isCrmOpportunitiesDashPath(current);
  }
  if (path === CRM_OPPORTUNITIES_HREF) {
    if (isCrmOpportunitiesDashPath(current)) return false;
    return current === path || current.startsWith(path + "/");
  }
  return current === path || current.startsWith(path + "/");
}
