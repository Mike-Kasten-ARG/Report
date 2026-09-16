import { neon } from "@neondatabase/serverless";

/**
 * Contacts (Coder 4) reads Inform NTE_CONTACTS_MASTER as public.nte_contacts.
 * Use CRM_DATABASE_URL only — not the BI Neon DATABASE_URL.
 */
export function getCrmContactsSql() {
  const url = process.env.CRM_DATABASE_URL;
  if (!url) {
    throw new Error("CRM_DATABASE_URL is not set");
  }
  return neon(url);
}
