/**
 * Shared CRM database access.
 * Server-only: CRM_DATABASE_URL (Hermes Neon). Never NEXT_PUBLIC_, never BI DATABASE_URL.
 *
 * Client UI must fetch /api/crm/* — do not import this file from "use client".
 *
 * Coder 3 Accounts: public.nte_customer via getCrmAccountsSql() (accounts-scoped) or getCrmSql() here.
 * Coder 4 Contacts: public.nte_contacts via getContactsSql() (contacts-scoped) or getCrmSql() here.
 * B5 Activity: existing public.crm_activities (notes + last-touch) via getCrmSql(). Do not CREATE that table.
 * CRM #2 follow-ups: same table + account_cust_num / follow_up_at columns (owner ADD COLUMN in schema.sql).
 * Email + calendar capture: same crm_activities row (source / external_id / provider) plus public.crm_mailbox_connections.
 * CRM audit: existing public.crm_audit_events (Hermes schema lock — do not CREATE).
 * Prospects Path B: existing public.crm_prospects (Hermes applied — no CREATE, no DDL).
 * Near me cache: public.crm_geo_cache (new table — probe, never ALTER NTE_*).
 * Quote → order truth: public.nte_quotes_h / nte_quotes_d / nte_quotes_converted + nte_so_h / nte_so_d (GRANT SELECT only).
 * Owner DDL/GRANT pack: app/lib/crm/schema.sql (CRM_DATABASE_URL only).
 * Do not query DATABASE_URL for CRM activity.
 * Inform name NTE_CONTACTS_MASTER is catalog-only — do not query DATABASE_URL for contacts.
 * App-owned email / phone / job-title overlays live on BI `crm_contact_overrides` (see contactOverrides.ts).
 * Do not rebuild Hermes.
 */

import { neon } from "@neondatabase/serverless";
import { registerPgDateParser } from "../pgDate";

export const CRM_DATABASE_URL_ENV = "CRM_DATABASE_URL";

/** Coder 3 — Accounts list/detail. */
export const CRM_ACCOUNTS_TABLE = "public.nte_customer";

/** Coder 4 — Contacts. Inform master name NTE_CONTACTS_MASTER only. */
export const CRM_CONTACTS_TABLE = "public.nte_contacts";

/** B5 — existing Hermes public.crm_activities. Do not CREATE. */
export const CRM_ACTIVITY_TABLE = "public.crm_activities";

/** Tenant-facing CRM create log. Existing Hermes table — do not CREATE. */
export const CRM_AUDIT_TABLE = "public.crm_audit_events";

/** Path B — existing Hermes public.crm_prospects. Do not CREATE. */
export const CRM_PROSPECTS_TABLE = "public.crm_prospects";

export function crmDatabaseUrlFromEnv(env: NodeJS.Dict<string> = process.env): string {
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

export function crmDatabaseUrl(env: NodeJS.Dict<string> = process.env): string {
  return String(env.CRM_DATABASE_URL || "").trim();
}

export function isCrmDatabaseConfigured(env: NodeJS.Dict<string> = process.env): boolean {
  const url = crmDatabaseUrl(env);
  if (!url) return false;
  const main = String(env.DATABASE_URL || "").trim();
  return !main || url !== main;
}

export function crmDatabaseStatus(env: NodeJS.Dict<string> = process.env): { configured: boolean } {
  return { configured: isCrmDatabaseConfigured(env) };
}

export function getCrmSql(env: NodeJS.Dict<string> = process.env) {
  registerPgDateParser();
  return neon(crmDatabaseUrlFromEnv(env));
}
