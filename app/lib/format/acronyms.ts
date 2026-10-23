/**
 * Shared known-acronym list for every title-caser.
 * Field labels, company names, and report KPIs must keep these uppercase
 * (YTD GP, AR) instead of turning them into "Ytd Gp" / "Ar".
 */

export const KNOWN_ACRONYMS = [
  "YTD",
  "LYTD",
  "MTD",
  "LMTD",
  "QTD",
  "GP",
  "GP%",
  "AR",
  "AP",
  "SKU",
  "UOM",
  "PO",
  "SO",
  "BO",
  "OH",
  "ID",
  "ET",
  "US",
  "USA",
  "LLC",
  "YOY",
  "DSO",
  "KPI",
  "CSV",
  "PDF",
  "GL",
  "CRM",
  "BI",
] as const;

export type KnownAcronym = (typeof KNOWN_ACRONYMS)[number];

function tokenKey(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, "");
}

export const ACRONYM_LOOKUP: Record<string, true> = {};
for (let i = 0; i < KNOWN_ACRONYMS.length; i++) {
  const key = tokenKey(KNOWN_ACRONYMS[i]);
  if (key) ACRONYM_LOOKUP[key] = true;
}

export function isAcronym(token: unknown): boolean {
  const key = tokenKey(String(token == null ? "" : token));
  return !!key && !!ACRONYM_LOOKUP[key];
}
