/**
 * CRM shell chrome routes. Nav tabs only.
 * Coder 3 owns /crm/accounts + /crm/accounts/[id] and nests Quotes/Opps under /crm/opportunities.
 * Coder 4 owns /crm/contacts + /api/crm/contacts.
 * Coder 2 owns Account↔Collections bridge on /crm/accounts/[id].
 * Create Prospect is on Accounts (+ Create) → public.crm_prospects. No Prospects nav item.
 * Activity nav is chrome after Opportunities (B6). B5 owns notes/last-touch on public.crm_activities.
 * Audit is tenant-facing create log at /crm/audit (crm_audit_events). Do not fold into Activity notes.
 * Do not insert above Contacts. Do not edit /crm/opportunities pages.
 */

export const CRM_HOME_HREF = "/crm/accounts";
export const CRM_ACCOUNTS_HREF = "/crm/accounts";
export const CRM_CONTACTS_HREF = "/crm/contacts";
export const CRM_OPPORTUNITIES_HREF = "/crm/opportunities";
export const CRM_ACTIVITY_HREF = "/crm/activity";
/** Coder 2 owns /crm/audit UI. Exported so writeCrmAuditEvent can share the href constant. */
export const CRM_AUDIT_HREF = "/crm/audit";

export type CrmNavItem = {
  id: "accounts" | "contacts" | "opportunities" | "activity" | "audit";
  name: string;
  path: string;
};

export const CRM_NAV: CrmNavItem[] = [
  { id: "accounts", name: "Accounts", path: CRM_ACCOUNTS_HREF },
  { id: "contacts", name: "Contacts", path: CRM_CONTACTS_HREF },
  { id: "opportunities", name: "Opportunities", path: CRM_OPPORTUNITIES_HREF },
  { id: "activity", name: "Activity", path: CRM_ACTIVITY_HREF },
  { id: "audit", name: "Audit", path: CRM_AUDIT_HREF },
];

export function crmNavActive(pathname: string, path: string): boolean {
  const current = pathname || "";
  return current === path || current.startsWith(path + "/");
}
