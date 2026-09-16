export const CRM_CONTACTS_HREF = "/crm/contacts";
export const CRM_CONTACTS_API = "/api/crm/contacts";
export const CRM_ACCOUNTS_HREF = "/crm/accounts";
/** Coder 3 Accounts → Contacts slot. */
export const CRM_CONTACTS_ACCOUNT_PARAM = "nteCustomerId";

export function crmAccountHref(nteCustomerId?: string | null): string | null {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return null;
  return CRM_ACCOUNTS_HREF + "/" + encodeURIComponent(id);
}

export function crmContactsByAccountHref(nteCustomerId?: string | null): string {
  const id = String(nteCustomerId == null ? "" : nteCustomerId).trim();
  if (!id) return CRM_CONTACTS_HREF;
  return CRM_CONTACTS_HREF + "?" + CRM_CONTACTS_ACCOUNT_PARAM + "=" + encodeURIComponent(id);
}

export function crmContactDetailHref(contactId?: string | null): string {
  const id = String(contactId == null ? "" : contactId).trim();
  if (!id) return CRM_CONTACTS_HREF;
  return CRM_CONTACTS_HREF + "?id=" + encodeURIComponent(id);
}

export function crmContactsApiHref(contactId?: string | null): string {
  const id = String(contactId == null ? "" : contactId).trim();
  if (!id) return CRM_CONTACTS_API;
  return CRM_CONTACTS_API + "/" + encodeURIComponent(id);
}

/** Contacts row / drawer → Account detail. Prefer server-provided href, then nteCustomerId. */
export function contactAccountHref(contact: {
  accountHref?: string | null;
  nteCustomerId?: string | null;
}): string | null {
  const href = String(contact.accountHref == null ? "" : contact.accountHref).trim();
  if (href) return href;
  return crmAccountHref(contact.nteCustomerId);
}
