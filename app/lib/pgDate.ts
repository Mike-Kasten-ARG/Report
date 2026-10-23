/**
 * Postgres DATE (oid 1082) and DATE[] (oid 1182) must stay calendar days.
 * node-postgres / Neon otherwise return a JS Date at the host's local midnight,
 * which is 04:00Z or 05:00Z when TZ is America/New_York — not UTC midnight.
 */
import { types } from "@neondatabase/serverless";

export const PG_DATE_OID = 1082;
export const PG_DATE_ARRAY_OID = 1182;

let registered = false;

function parseDateText(value: string) {
  return value;
}

function parseDateArray(value: string) {
  if (value == null || value === "") return [];
  const parser = types.arrayParser;
  if (!parser || typeof parser.create !== "function") {
    return String(value)
      .replace(/^{|}$/g, "")
      .split(",")
      .map(function (part) {
        return part.replace(/^"|"$/g, "").trim();
      })
      .filter(Boolean);
  }
  return parser.create(value, parseDateText).parse();
}

/** Keep DATE / DATE[] columns as 'YYYY-MM-DD' strings for BI and CRM neon() clients. */
export function registerPgDateParser() {
  if (registered) return;
  types.setTypeParser(PG_DATE_OID, parseDateText);
  types.setTypeParser(PG_DATE_ARRAY_OID, parseDateArray);
  registered = true;
}

export function parsePgDate(value: string) {
  registerPgDateParser();
  return types.getTypeParser(PG_DATE_OID)(value);
}

export function parsePgDateArray(value: string) {
  registerPgDateParser();
  return types.getTypeParser(PG_DATE_ARRAY_OID)(value);
}

registerPgDateParser();
