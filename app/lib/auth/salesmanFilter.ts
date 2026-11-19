/**
 * Central salesman multi-select parse + server-side intersection.
 *
 * URL / API param: `salesman` — CSV of Inform codes (`salesman=CT,H`)
 * or repeated `salesman=CT&salesman=H`. `all` / omit = all allowed.
 *
 * Canonical NTE code column: nte_invoice_h.slsman
 * (same Inform codes on nte_so_h.slsman / nte_quotes_h.slsman;
 * AR open uses nte_accounting_open_ar.slsmn).
 */

import { csvOrNull, parseCsvList, type CsvSearchParams } from "../dimensionFilters";
import { clientError } from "../http/clientError";
import { SALESMAN_NONE_SENTINEL, type TenantUserType } from "./userTypes";

export const SALESMAN_NEED_CODES =
  "Salesman users need at least one salesperson code from this company's books.";

export function salesmanUnknownCodeMessage(code: string) {
  return "Salesman code " + code + " is not a salesperson code on this company's books.";
}

export const SALESMAN_FILTER_PARAM = "salesman";

export type SalesmanScopeMode = "unrestricted" | "forced";

export type SalesmanScope = {
  mode: SalesmanScopeMode;
  userType: TenantUserType | "master" | "demo";
  assignedCodes: string[];
};

export const UNRESTRICTED_SALESMAN_SCOPE: SalesmanScope = {
  mode: "unrestricted",
  userType: "tenant_admin",
  assignedCodes: [],
};

/** Session present but scope unreadable → empty intersection, never the full book. */
export const FAIL_CLOSED_SALESMAN_SCOPE: SalesmanScope = {
  mode: "forced",
  userType: "salesman",
  assignedCodes: [],
};

type ScopeReader = () => SalesmanScope;

let activeScopeReader: ScopeReader | null = null;

/** Server ALS module registers this. Client bundles stay unrestricted. */
export function setActiveSalesmanScopeReader(reader: ScopeReader | null) {
  activeScopeReader = reader;
}

/**
 * Outside a bound request this stays unrestricted.
 * Background jobs (cron / briefing) rely on that default — do not change it.
 * Request handlers must return/pass salesmanScope from getSessionTenant /
 * requireApiTenant (or bind the request store). Do not use ALS enterWith.
 */
export function getActiveSalesmanScope(): SalesmanScope {
  return activeScopeReader ? activeScopeReader() : UNRESTRICTED_SALESMAN_SCOPE;
}

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function normalizeSlsmanCode(value: unknown): string {
  return str(value);
}

function isNoneSentinel(value: unknown): boolean {
  return normalizeSlsmanCode(value).toLowerCase() === SALESMAN_NONE_SENTINEL;
}

/** True when the only meaningful token is `__none__` (empty after intersection). */
export function listHasLoneNoneSentinel(values: unknown): boolean {
  const raw = Array.isArray(values) ? values : values == null || values === "" ? [] : [values];
  let sawNone = false;
  let sawCode = false;
  for (let i = 0; i < raw.length; i++) {
    const code = normalizeSlsmanCode(raw[i]);
    if (!code || code.toLowerCase() === "all") continue;
    if (isNoneSentinel(code)) sawNone = true;
    else sawCode = true;
  }
  return sawNone && !sawCode;
}

export function uniqueSlsmanCodes(values: unknown): string[] {
  const raw = Array.isArray(values) ? values : values == null || values === "" ? [] : [values];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < raw.length; i++) {
    const code = normalizeSlsmanCode(raw[i]);
    const key = code.toLowerCase();
    if (!code || code.toLowerCase() === "all" || key === SALESMAN_NONE_SENTINEL || seen[key]) continue;
    seen[key] = true;
    out.push(code);
  }
  return out;
}

export function codeInList(value: unknown, codes: string[]): boolean {
  const needle = normalizeSlsmanCode(value).toLowerCase();
  if (!needle) return false;
  for (let i = 0; i < codes.length; i++) {
    if (normalizeSlsmanCode(codes[i]).toLowerCase() === needle) return true;
  }
  return false;
}

export function parseSalesmanParam(searchParams: CsvSearchParams): string[] {
  return parseSalesmanValue(parseCsvList(searchParams, SALESMAN_FILTER_PARAM));
}

/** Combined URL tokens (`cpg:12`) — keeps pairs. Bare parse for SQL drops them. */
export function parseSalesmanPairParam(searchParams: CsvSearchParams): string[] {
  return uniqueSlsmanCodes(parseCsvList(searchParams, SALESMAN_FILTER_PARAM));
}

/** CSV or array of pair/bare tokens. Does not drop `tag:code`. */
export function parseSalesmanTokens(value: unknown): string[] {
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (let i = 0; i < value.length; i++) {
      const chunk = String(value[i] == null ? "" : value[i]);
      const split = chunk.split(",");
      for (let s = 0; s < split.length; s++) parts.push(split[s]);
    }
    return uniqueSlsmanCodes(parts);
  }
  return uniqueSlsmanCodes(String(value == null ? "" : value).split(","));
}

export function isSalesmanPairToken(value: unknown): boolean {
  const token = normalizeSlsmanCode(value);
  const idx = token.indexOf(":");
  return idx > 0 && idx < token.length - 1;
}

export function parseSalesmanPairToken(value: unknown): { tag: string; code: string } | null {
  const token = normalizeSlsmanCode(value);
  const idx = token.indexOf(":");
  if (idx <= 0) return null;
  const tag = token.slice(0, idx).trim();
  const code = token.slice(idx + 1).trim();
  if (!tag || !code) return null;
  return { tag: tag, code: code };
}

function dropPairTokens(codes: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < codes.length; i++) {
    if (codes[i].indexOf(":") >= 0) continue;
    out.push(codes[i]);
  }
  return out;
}

export function parseSalesmanValue(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : String(value == null ? "" : value).split(",");
  if (listHasLoneNoneSentinel(raw)) return [SALESMAN_NONE_SENTINEL];
  return dropPairTokens(uniqueSlsmanCodes(raw));
}

export type ScopedSalesmanFilter = {
  salesmen: string[];
  salesman: string | null;
  forced: boolean;
};

/** Query/body salesman after ALS intersection. Empty / all → `"all"` for unrestricted. */
export function scopedSalesmanFilterValue(value: unknown, scope?: SalesmanScope | null): string {
  const scoped = applySalesmanScope(parseSalesmanValue(value), scope);
  return scoped.salesman || "all";
}

/**
 * Intersect requested codes with the signed-in scope.
 * Unrestricted (admin / master / demo): requested list as-is; empty = all reps.
 * Forced (salesman): empty request → all assigned ("All mine");
 * requested ∩ assigned; foreign-only → sentinel (matches no rows).
 */
export function applySalesmanScope(requested: string[], scope?: SalesmanScope | null): ScopedSalesmanFilter {
  const active = scope || getActiveSalesmanScope();
  if (listHasLoneNoneSentinel(requested)) {
    return {
      salesmen: [SALESMAN_NONE_SENTINEL],
      salesman: SALESMAN_NONE_SENTINEL,
      forced: active.mode === "forced",
    };
  }
  const wanted = uniqueSlsmanCodes(requested);
  if (active.mode !== "forced") {
    return {
      salesmen: wanted,
      salesman: csvOrNull(wanted),
      forced: false,
    };
  }
  const assigned = uniqueSlsmanCodes(active.assignedCodes);
  if (!assigned.length) {
    return {
      salesmen: [SALESMAN_NONE_SENTINEL],
      salesman: SALESMAN_NONE_SENTINEL,
      forced: true,
    };
  }
  if (!wanted.length) {
    return {
      salesmen: assigned.slice(),
      salesman: csvOrNull(assigned),
      forced: true,
    };
  }
  const kept: string[] = [];
  for (let i = 0; i < wanted.length; i++) {
    if (codeInList(wanted[i], assigned)) kept.push(wanted[i]);
  }
  if (!kept.length) {
    return {
      salesmen: [SALESMAN_NONE_SENTINEL],
      salesman: SALESMAN_NONE_SENTINEL,
      forced: true,
    };
  }
  return {
    salesmen: kept,
    salesman: csvOrNull(kept),
    forced: true,
  };
}

export function salesmanScopeFromSession(user: {
  isMaster?: boolean;
  forceDemo?: boolean;
  userType?: string | null;
  slsmanCodes?: string[] | null;
} | null | undefined): SalesmanScope {
  if (!user) return UNRESTRICTED_SALESMAN_SCOPE;
  if (user.isMaster) {
    return { mode: "unrestricted", userType: "master", assignedCodes: [] };
  }
  if (user.forceDemo) {
    return { mode: "unrestricted", userType: "demo", assignedCodes: [] };
  }
  const type = str(user.userType).toLowerCase();
  if (type === "salesman") {
    return {
      mode: "forced",
      userType: "salesman",
      assignedCodes: uniqueSlsmanCodes(user.slsmanCodes),
    };
  }
  return UNRESTRICTED_SALESMAN_SCOPE;
}

/**
 * Request-path resolver. Session expected but missing/unreadable → fail closed.
 * No session (background) → unrestricted.
 */
export function resolveRequestSalesmanScope(
  user: {
    isMaster?: boolean;
    forceDemo?: boolean;
    userType?: string | null;
    slsmanCodes?: string[] | null;
  } | null | undefined,
  opts?: { sessionExpected?: boolean }
): SalesmanScope {
  if (!user) {
    return opts && opts.sessionExpected ? FAIL_CLOSED_SALESMAN_SCOPE : UNRESTRICTED_SALESMAN_SCOPE;
  }
  try {
    return salesmanScopeFromSession(user);
  } catch {
    return FAIL_CLOSED_SALESMAN_SCOPE;
  }
}

export function validateAssignedSalesmanCodes(
  requested: unknown,
  available: Array<string | { slsman: string }>
): { ok: true; codes: string[] } {
  const wanted = uniqueSlsmanCodes(requested);
  const allowed: string[] = [];
  for (let i = 0; i < available.length; i++) {
    const row = available[i];
    const code = typeof row === "string" ? row : row.slsman;
    if (code) allowed.push(code);
  }
  const codes: string[] = [];
  for (let i = 0; i < wanted.length; i++) {
    const needle = wanted[i].toLowerCase();
    let match = "";
    for (let j = 0; j < allowed.length; j++) {
      if (allowed[j].toLowerCase() === needle) {
        match = allowed[j];
        break;
      }
    }
    if (!match) {
      throw clientError(400, salesmanUnknownCodeMessage(wanted[i]));
    }
    codes.push(match);
  }
  return { ok: true, codes: codes };
}

export function filterSalesmanOptions<T extends { value: string }>(
  options: T[],
  scope?: SalesmanScope | null
): T[] {
  const active = scope || getActiveSalesmanScope();
  if (active.mode !== "forced") return options;
  const assigned = uniqueSlsmanCodes(active.assignedCodes);
  if (!assigned.length) return [];
  const out: T[] = [];
  for (let i = 0; i < options.length; i++) {
    if (codeInList(options[i].value, assigned)) out.push(options[i]);
  }
  return out;
}

/** Neon SQL: `alias.slsman` IN csv (Inform codes). Param is the scoped CSV or null. */
export function salesmanCodeInSql(alias: string, column = "slsman"): string {
  const expr = "LOWER(NULLIF(TRIM(" + alias + "." + column + "), ''))";
  return (
    "(${salesman}::text IS NULL OR " +
    expr +
    " IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))"
  );
}
