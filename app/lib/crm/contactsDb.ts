import { getSql } from "../db";

/**
 * Coder 5 shell exposes dual clients (BI DATABASE_URL + CRM_DATABASE_URL).
 * Contacts master (Inform NTE_CONTACTS_MASTER) is on BI Neon — use getSql().
 */
export function getContactsMasterSql() {
  return getSql();
}
