/**
 * CRM_DATABASE_URL permission / missing-relation helpers.
 *
 * App role must not CREATE on public. Probe SELECT first. Never run
 * owner DDL from request handlers — that fails with
 * "permission denied for schema public" even when the table exists.
 * Owner DDL + GRANT: app/lib/crm/schema.sql (Coder 5 / Big Dog pack).
 */

import { TenantAuthError } from "../auth/tenantAuthError";
import {
  EMPTY_TENANT_SCOPE,
  FORBIDDEN_TENANT,
  INVALID_SALESMAN,
  isPickOneTenantError,
  PICK_ONE_COMPANY,
  PICK_ONE_TENANT,
  SALESMAN_NOT_IN_SCOPE,
  TENANT_NOT_IN_MEMBERSHIPS,
} from "../tenantScopeConstants";

export const CRM_SCHEMA_SQL = "app/lib/crm/schema.sql";
export const CRM_APP_ROLE = "authenticator";

export type CrmSetupTableOpts = {
  table: string;
  privileges: string;
  error?: unknown;
  /** Inform/NTE masters — GRANT only; never CREATE from the app. */
  inform?: boolean;
};

function errorText(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && (e as Error).message) {
    return String((e as Error).message);
  }
  return String(e == null ? "" : e);
}

export function crmTableIdent(table: string): string {
  const bare = String(table || "")
    .trim()
    .replace(/^public\./i, "");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(bare)) {
    throw new Error("Invalid CRM table");
  }
  return bare;
}

export function isCrmPermissionError(e: unknown): boolean {
  const msg = errorText(e).toLowerCase();
  return msg.indexOf("permission denied") >= 0 || msg.indexOf("42501") >= 0;
}

export function isCrmMissingRelation(e: unknown): boolean {
  const msg = errorText(e).toLowerCase();
  if (msg.indexOf("undefined table") >= 0) return true;
  if (msg.indexOf("was not found on crm_database_url") >= 0) return true;
  return /relation ["'].+["'] does not exist/.test(msg) || /relation .+ does not exist/.test(msg);
}

export function isCrmSchemaSetupError(e: unknown): boolean {
  const msg = errorText(e);
  if (msg.indexOf("TODO(backend)") === 0) return true;
  return isCrmPermissionError(e) || isCrmMissingRelation(e);
}

export function isCrmSetupMessage(msg: string): boolean {
  const text = String(msg || "");
  const lower = text.toLowerCase();
  if (text.indexOf("TODO(backend)") === 0) return true;
  if (/CRM_DATABASE_URL is not set|must use CRM_DATABASE_URL|not DATABASE_URL/i.test(text)) return true;
  if (lower.indexOf("permission denied") >= 0) return true;
  if (/was not found on CRM_DATABASE_URL/i.test(text)) return true;
  if (
    /is missing a name column|is missing contact_type|is missing is_primary_email|is missing dont_send_mass_mail|No nte_contacts columns available/i.test(
      text
    )
  ) {
    return true;
  }
  return false;
}

export function crmRouteStatus(msg: string): number {
  return isCrmSetupMessage(msg) ? 503 : 500;
}

export const CRM_GENERIC_SETUP =
  "CRM database setup is incomplete. Ask the database owner to grant the app role and create missing tables.";

export const CRM_SELECT_TENANT = "Select a tenant";

/** Typed CRM loader auth copy that must reach CrmSelectTenant / the auth box. */
export const CRM_PAGE_AUTH_COPY = [
  CRM_SELECT_TENANT,
  "Forbidden",
  FORBIDDEN_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
  EMPTY_TENANT_SCOPE,
  SALESMAN_NOT_IN_SCOPE,
  INVALID_SALESMAN,
];

export function isCrmPageAuthCopy(text: string): boolean {
  const msg = String(text || "").trim();
  for (let i = 0; i < CRM_PAGE_AUTH_COPY.length; i++) {
    if (CRM_PAGE_AUTH_COPY[i] === msg) return true;
  }
  return false;
}

export function crmPublicSetupCopy(msg: string): string {
  const text = String(msg || "").trim();
  if (text === "CRM_DATABASE_URL is not set") return text;
  if (
    text.indexOf("must use CRM_DATABASE_URL") >= 0 &&
    text.indexOf("TODO(backend)") !== 0 &&
    text.indexOf("permission denied") < 0 &&
    text.indexOf("does not exist") < 0
  ) {
    return text;
  }
  return CRM_GENERIC_SETUP;
}

export function crmErrorText(e: unknown, fallback: string): string {
  const msg = errorText(e).trim();
  const text = msg || fallback;
  if (isCrmSetupMessage(text)) return crmPublicSetupCopy(text);
  return text;
}

/** Server-rendered CRM pages: pick-one, Select a tenant, typed auth, setup, or fallback. Never raw driver text. */
export function crmPageError(e: unknown, fallback: string): string {
  if (isPickOneTenantError(e)) return PICK_ONE_COMPANY;
  if (e instanceof TenantAuthError) {
    const typed = String(e.message || "").trim();
    if (typed === PICK_ONE_TENANT || typed === PICK_ONE_COMPANY) return PICK_ONE_COMPANY;
    if (isCrmPageAuthCopy(typed)) return typed;
    return fallback;
  }
  const msg = errorText(e).trim();
  if (msg === PICK_ONE_TENANT || msg === PICK_ONE_COMPANY) return PICK_ONE_COMPANY;
  if (isCrmPageAuthCopy(msg)) return msg;
  if (isCrmSetupMessage(msg)) return crmPublicSetupCopy(msg);
  return fallback;
}

export function crmTableSetupError(opts: CrmSetupTableOpts): string {
  const table = opts.table.indexOf(".") >= 0 ? opts.table : "public." + crmTableIdent(opts.table);
  const privs = opts.privileges || "SELECT";
  return opts.inform
    ? "TODO(backend): GRANT " +
      privs +
      " ON " +
      table +
      " to the CRM_DATABASE_URL role (see " +
      CRM_SCHEMA_SQL +
      "). Do not CREATE this Inform table from the app."
    : "TODO(backend): GRANT " +
      privs +
      " ON " +
      table +
      " to the CRM_DATABASE_URL role (see " +
      CRM_SCHEMA_SQL +
      "). If the table is missing, CREATE it as the database owner — do not CREATE from the app.";
}

export async function probeCrmTable(sql: any, table: string): Promise<void> {
  const name = crmTableIdent(table);
  const text = "SELECT 1 FROM public." + name + " LIMIT 0";
  if (typeof sql.query === "function") {
    await sql.query(text, []);
    return;
  }
  await sql(text, []);
}

export async function requireCrmTable(
  sql: any,
  table: string,
  privileges: string,
  opts?: { inform?: boolean }
): Promise<void> {
  try {
    await probeCrmTable(sql, table);
  } catch (e: unknown) {
    throw new Error(
      crmTableSetupError({
        table: "public." + crmTableIdent(table),
        privileges: privileges,
        error: e,
        inform: opts && opts.inform,
      })
    );
  }
}

export function wrapCrmDb<T>(
  table: string,
  privileges: string,
  fn: () => Promise<T>,
  opts?: { inform?: boolean }
): Promise<T> {
  return fn().catch(function (e: unknown) {
    if (isCrmSchemaSetupError(e)) {
      throw new Error(
        crmTableSetupError({
          table: table,
          privileges: privileges,
          error: e,
          inform: opts && opts.inform,
        })
      );
    }
    throw e;
  });
}
