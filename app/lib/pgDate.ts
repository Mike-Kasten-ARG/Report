/**
 * Postgres DATE (oid 1082) must stay a calendar day.
 * node-postgres / Neon otherwise return a JS Date at the host's local midnight,
 * which is 04:00Z or 05:00Z when TZ is America/New_York — not UTC midnight.
 */
import { types } from "@neondatabase/serverless";

export const PG_DATE_OID = 1082;

let registered = false;

function parseDateText(value: string) {
  return value;
}

/** Keep DATE columns as 'YYYY-MM-DD' for BI and CRM neon() clients. */
export function registerPgDateParser() {
  if (registered) return;
  types.setTypeParser(PG_DATE_OID, parseDateText);
  registered = true;
}

export function parsePgDate(value: string) {
  registerPgDateParser();
  return types.getTypeParser(PG_DATE_OID)(value);
}
