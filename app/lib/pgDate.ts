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

/** Postgres 1-d text array literal → strings, with unquoted NULL as null. */
export function parsePgTextArray(value: string): (string | null)[] {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || raw === "{}") return [];
  const inner = raw[0] === "{" && raw[raw.length - 1] === "}" ? raw.slice(1, -1) : raw;
  if (!inner) return [];
  const out: (string | null)[] = [];
  let i = 0;
  while (i < inner.length) {
    while (inner[i] === " " || inner[i] === "\t") i += 1;
    if (i >= inner.length) break;
    if (inner[i] === '"') {
      i += 1;
      let token = "";
      while (i < inner.length) {
        if (inner[i] === "\\") {
          i += 1;
          if (i < inner.length) {
            token += inner[i];
            i += 1;
          }
          continue;
        }
        if (inner[i] === '"') {
          i += 1;
          break;
        }
        token += inner[i];
        i += 1;
      }
      out.push(token);
    } else {
      const start = i;
      while (i < inner.length && inner[i] !== ",") i += 1;
      const token = inner.slice(start, i).trim();
      if (/^null$/i.test(token)) out.push(null);
      else if (token) out.push(token);
    }
    while (inner[i] === " " || inner[i] === "\t") i += 1;
    if (inner[i] === ",") i += 1;
  }
  return out;
}

function parseDateArray(value: string) {
  if (value == null || value === "") return [];
  return parsePgTextArray(value);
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
