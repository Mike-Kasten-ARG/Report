/**
 * CRM shell chrome routes. Nav tabs only.
 * Coder 3 owns /crm/accounts + /crm/accounts/[id] and nests Quotes/Opps under /crm/opportunities.
 * Coder 4 owns /crm/contacts + /api/crm/contacts.
 * Activity is B6 chrome — append after Opportunities; do not insert above Contacts.
 */

export const CRM_HOME_HREF = "/crm/accounts";
export const CRM_ACCOUNTS_HREF = "/crm/accounts";
export const CRM_CONTACTS_HREF = "/crm/contacts";
export const CRM_OPPORTUNITIES_HREF = "/crm/opportunities";
export const CRM_ACTIVITY_HREF = "/crm/activity";

export type CrmNavItem = {
  id: "accounts" | "contacts" | "opportunities" | "activity";
  name: string;
  path: string;
};

export const CRM_NAV: CrmNavItem[] = [
  { id: "accounts", name: "Accounts", path: CRM_ACCOUNTS_HREF },
  { id: "contacts", name: "Contacts", path: CRM_CONTACTS_HREF },
  { id: "opportunities", name: "Opportunities", path: CRM_OPPORTUNITIES_HREF },
  { id: "activity", name: "Activity", path: CRM_ACTIVITY_HREF },
];

export function crmNavActive(pathname: string, path: string): boolean {
  const current = pathname || "";
  return current === path || current.startsWith(path + "/");
}
