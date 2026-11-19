import { neon } from "@neondatabase/serverless";
import { registerPgDateParser } from "../pgDate";
import { crmDatabaseUrlFromEnv } from "./accountsModel";

/**
 * Accounts reads CRM tables through CRM_DATABASE_URL only.
 * Coder 5 owns the shared CRM_DATABASE_URL helper — this stays accounts-scoped
 * so we do not take ownership of app/lib/crm/db.ts.
 */
export function getCrmAccountsSql() {
  registerPgDateParser();
  return neon(crmDatabaseUrlFromEnv()) as any;
}
