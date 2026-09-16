/**
 * CRM shell chrome routes. Nav tabs only (B0).
 * Coder 3 owns /crm/accounts + /crm/accounts/[id] and nests Quotes/Opps under /crm/opportunities.
 * Coder 4 owns /crm/contacts + /api/crm/contacts.
 */

export const CRM_HOME_HREF = "/crm/accounts";
export const CRM_ACCOUNTS_HREF = "/crm/accounts";
export const CRM_CONTACTS_HREF = "/crm/contacts";
export const CRM_OPPORTUNITIES_HREF = "/crm/opportunities";

export type CrmNavItem = {
  id: "accounts" | "contacts" | "opportunities" | "activity";
  name: string;
  path: string;
};

export const CRM_NAV: CrmNavItem[] = [
  { id: "accounts", name: "Accounts", path: CRM_ACCOUNTS_HREF },
  { id: "contacts", name: "Contacts", path: CRM_CONTACTS_HREF },
  { id: "opportunities", name: "Opportunities", path: CRM_OPPORTUNITIES_HREF },
  // Reserved: Activity — append later. Do not insert above Contacts.
];

export function crmNavActive(pathname: string, path: string): boolean {
  const current = pathname || "";
  return current === path || current.startsWith(path + "/");
}
