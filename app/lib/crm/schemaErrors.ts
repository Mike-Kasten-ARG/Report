/**
 * CRM_DATABASE_URL permission / missing-relation helpers.
 *
 * App role must not CREATE on public. Probe SELECT first. Never run
 * owner DDL from request handlers — that fails with
 * "permission denied for schema public" even when the table exists.
 * Owner DDL + GRANT: app/lib/crm/schema.sql (Coder 5 / Big Dog pack).
 */

import { stripAppendedDriverText } from "../auth/setupHttpCopy";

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
    /is missing a name column|is missing contact_type|is missing is_primary_email|is missing dont_send_mass_mail/i.test(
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
  "TODO(backend): GRANT the CRM_DATABASE_URL role on this table (see " +
  CRM_SCHEMA_SQL +
  "). If the table is missing, CREATE it as the database owner — do not CREATE from the app.";

export function crmPublicSetupCopy(msg: string): string {
  const text = String(msg || "").trim();
  if (text.indexOf("TODO(backend)") === 0) return stripAppendedDriverText(text);
  if (text === "CRM_DATABASE_URL is not set") return text;
  if (
    text.indexOf("must use CRM_DATABASE_URL") >= 0 &&
    text.indexOf("permission denied") < 0 &&
    text.indexOf("does not exist") < 0
  ) {
    return text;
  }
  if (text.indexOf(" was not found on CRM_DATABASE_URL") >= 0 && text.indexOf("permission denied") < 0) {
    return text;
  }
  if (
    (text.indexOf(" is missing a name column") >= 0 ||
      text.indexOf(" is missing contact_type") >= 0 ||
      text.indexOf(" is missing is_primary_email") >= 0 ||
      text.indexOf(" is missing dont_send_mass_mail") >= 0 ||
      (text.indexOf(" is missing ") >= 0 && text.indexOf(" (tried ") >= 0)) &&
    text.indexOf("permission denied") < 0 &&
    text.indexOf("does not exist") < 0 &&
    text.indexOf("null value") < 0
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

export function crmTableSetupError(opts: CrmSetupTableOpts): string {
  const orig = errorText(opts.error) || "database access failed";
  if (orig.indexOf("TODO(backend)") === 0) return stripAppendedDriverText(orig);
  const table = opts.table.indexOf(".") >= 0 ? opts.table : "public." + crmTableIdent(opts.table);
  const privs = opts.privileges || "SELECT";
  if (opts.inform) {
    return (
      "TODO(backend): GRANT " +
      privs +
      " ON " +
      table +
      " to the CRM_DATABASE_URL role (see " +
      CRM_SCHEMA_SQL +
      "). Do not CREATE this Inform table from the app."
    );
  }
  return (
    "TODO(backend): GRANT " +
    privs +
    " ON " +
    table +
    " to the CRM_DATABASE_URL role (see " +
    CRM_SCHEMA_SQL +
    "). If the table is missing, CREATE it as the database owner — do not CREATE from the app."
  );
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
