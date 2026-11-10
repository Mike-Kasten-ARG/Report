import { neon } from "@neondatabase/serverless";
import { registerPgDateParser } from "../pgDate";

/**
 * Contacts reads public.nte_contacts through CRM_DATABASE_URL (same Hermes
 * Neon as LIVE Accounts). Coder 5 owns a shared helper — this stays
 * contacts-scoped so we do not take app/lib/crm/db.ts.
 */
export function crmContactsDatabaseUrlFromEnv(env: NodeJS.Dict<string> = process.env): string {
  const url = String(env.CRM_DATABASE_URL || "").trim();
  if (!url) {
    throw new Error("CRM_DATABASE_URL is not set");
  }
  const main = String(env.DATABASE_URL || "").trim();
  if (main && url === main) {
    throw new Error("CRM tables must use CRM_DATABASE_URL, not DATABASE_URL");
  }
  return url;
}

export function getContactsSql() {
  registerPgDateParser();
  return neon(crmContactsDatabaseUrlFromEnv());
}
