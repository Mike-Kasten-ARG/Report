/**
 * Invoice Dash salesman identity: display names come from slmn_name_full,
 * filters and scope use nte_invoice_h.slsman codes.
 *
 * Resolve names / Demo overlays to codes BEFORE #339 scope intersection.
 * SELECT only — never ALTER nte_*.
 */

import {
  applySalesmanScope,
  codeInList,
  listHasLoneNoneSentinel,
  parseSalesmanPairParam,
  parseSalesmanValue,
  uniqueSlsmanCodes,
  UNRESTRICTED_SALESMAN_SCOPE,
  type SalesmanScope,
  type ScopedSalesmanFilter,
} from "./auth/salesmanFilter";
import { SALESMAN_NONE_SENTINEL } from "./auth/userTypes";
import {
  overlaySalesmanCode,
  overlaySalesmanName,
  overlaySalesmanQueryValue,
} from "./demo/overlay";
import { applyDemoProductLineDecode } from "./demo/resolveIdentityFilter";
import { parseYearMonth } from "./parseYearMonth";
import { invoiceSalesmanDrillValue } from "./salesmanFilterUi";
import { nteScopeFrag, scopedSql, tenantNameForTag } from "./scope-sql";
import type { TenantScope } from "./tenant-scope";
import { resolveScopedTenantTags } from "./tenantScopeQuery";

export { invoiceSalesmanDrillValue };

export type InvoiceSalesmanCatalogRow = {
  slsman: string;
  name: string;
  tenantTag?: string;
};

export type InvoiceSalesmanResolveOpts = {
  demoMode?: boolean;
};

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** Same COALESCE Overview / sales / variance use for the visible salesman label. */
export function invoiceSalesmanDisplayName(slsman: unknown, slmnNameFull?: unknown): string {
  return str(slmnNameFull) || str(slsman) || "Unknown";
}

export function catalogFromInvoiceRows(rows: unknown, scope?: TenantScope | null): InvoiceSalesmanCatalogRow[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: InvoiceSalesmanCatalogRow[] = [];
  const seen: Record<string, boolean> = {};
  const combined = !!(scope && scope.mode === "combined");
  for (let i = 0; i < list.length; i++) {
    const row = list[i] as Record<string, unknown> | null;
    if (!row) continue;
    const slsman = str(row.slsman != null ? row.slsman : row.value);
    if (!slsman) continue;
    const tenantTag = str(row.tenant_tag != null ? row.tenant_tag : row.tenantTag);
    const baseName = invoiceSalesmanDisplayName(slsman, row.name != null ? row.name : row.label);
    const name = combined && tenantTag ? baseName + " (" + tenantNameForTag(scope, tenantTag) + ")" : baseName;
    const key = tenantTag + "\0" + slsman + "\0" + name;
    if (seen[key]) continue;
    seen[key] = true;
    out.push({
      slsman: slsman,
      name: name,
      tenantTag: tenantTag || undefined,
    });
  }
  return out;
}

export async function loadInvoiceSalesmanCatalog(
  sql: { (strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown> },
  companyTag: string | null,
  scope?: TenantScope | null
): Promise<InvoiceSalesmanCatalogRow[]> {
  if (scope) {
    const run = scopedSql(sql as any);
    const rows = await run`
      SELECT DISTINCT
        TRIM(h.tenant_id::text) as tenant_tag,
        NULLIF(TRIM(h.slsman), '') as slsman,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as name
      FROM public.nte_invoice_h h
      WHERE NULLIF(TRIM(h.slsman), '') IS NOT NULL
        AND ${nteScopeFrag("h", scope)}
    `;
    return catalogFromInvoiceRows(rows, scope);
  }
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag });
  const rows = await sql`
    SELECT DISTINCT
      NULLIF(TRIM(h.slsman), '') as slsman,
      COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as name
    FROM public.nte_invoice_h h
    WHERE NULLIF(TRIM(h.slsman), '') IS NOT NULL
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
  `;
  return catalogFromInvoiceRows(rows);
}

function tokenMatchesCatalogRow(
  token: string,
  row: InvoiceSalesmanCatalogRow,
  demoMode: boolean
): boolean {
  const needle = str(token);
  if (!needle) return false;
  const lower = needle.toLowerCase();
  if (str(row.slsman).toLowerCase() === lower) return true;
  if (str(row.name).toLowerCase() === lower) return true;
  const paren = str(row.name).lastIndexOf(" (");
  if (paren > 0 && str(row.name).slice(0, paren).toLowerCase() === lower) return true;
  if (!demoMode) return false;
  if (overlaySalesmanCode(row.slsman) === needle) return true;
  if (overlaySalesmanName(row.slsman) === needle) return true;
  if (overlaySalesmanName(row.name) === needle) return true;
  if (overlaySalesmanQueryValue(row.slsman) === needle) return true;
  if (overlaySalesmanQueryValue(row.name) === needle) return true;
  return false;
}

/**
 * Map requested salesman tokens (codes, display names, Demo labels / MSH** codes)
 * to real nte_invoice_h.slsman values. One name can expand to many codes.
 * Unknown tokens stay as-is so forced scope can fail closed.
 */
export function resolveInvoiceSalesmanTokens(
  tokens: string[],
  catalog: InvoiceSalesmanCatalogRow[],
  opts?: InvoiceSalesmanResolveOpts
): string[] {
  if (listHasLoneNoneSentinel(tokens)) return [SALESMAN_NONE_SENTINEL];
  const wanted = uniqueSlsmanCodes(tokens);
  if (!wanted.length) return [];
  const demoMode = !!(opts && opts.demoMode);
  const rows = Array.isArray(catalog) ? catalog : [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  function pushCode(code: string) {
    const trimmed = str(code);
    const key = trimmed.toLowerCase();
    if (!trimmed || key === SALESMAN_NONE_SENTINEL || seen[key]) return;
    seen[key] = true;
    out.push(trimmed);
  }
  for (let i = 0; i < wanted.length; i++) {
    const token = wanted[i];
    let matched = false;
    for (let r = 0; r < rows.length; r++) {
      if (!tokenMatchesCatalogRow(token, rows[r], demoMode)) continue;
      matched = true;
      pushCode(rows[r].slsman);
    }
    if (!matched) pushCode(token);
  }
  return out;
}

export function scopedResolvedInvoiceSalesman(
  requested: string[],
  catalog: InvoiceSalesmanCatalogRow[],
  scope?: SalesmanScope | null,
  opts?: InvoiceSalesmanResolveOpts
): ScopedSalesmanFilter {
  return applySalesmanScope(resolveInvoiceSalesmanTokens(requested, catalog, opts), scope);
}

export function scopedInvoiceSalesmanValue(
  requested: unknown,
  catalog: InvoiceSalesmanCatalogRow[],
  scope?: SalesmanScope | null,
  opts?: InvoiceSalesmanResolveOpts
): string | null {
  const tokens = uniqueSlsmanCodes(requested);
  return scopedResolvedInvoiceSalesman(tokens, catalog, scope, opts).salesman;
}

export async function parseInvoiceYearMonth(
  request: Request,
  now: Date | undefined,
  scope: SalesmanScope | null | undefined,
  opts: {
    sql: { (strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown> };
    companyTag: string | null;
    demoMode?: boolean;
    scope?: TenantScope | null;
  }
) {
  const parsed = await applyDemoProductLineDecode(
    parseYearMonth(request, now, UNRESTRICTED_SALESMAN_SCOPE),
    opts.companyTag
  );
  const rawPairs = parseSalesmanPairParam(new URL(request.url).searchParams);
  if (opts.scope && opts.scope.mode === "combined") {
    return {
      ...parsed,
      salesman: null,
      salesmen: [],
      requestedSalesman: rawPairs.length ? rawPairs.join(",") : null,
    };
  }
  const raw = parseSalesmanValue(rawPairs);
  let catalog: InvoiceSalesmanCatalogRow[] = [];
  if (raw.length && !listHasLoneNoneSentinel(raw)) {
    catalog = await loadInvoiceSalesmanCatalog(opts.sql, opts.companyTag, opts.scope);
  }
  const scoped = scopedResolvedInvoiceSalesman(raw, catalog, scope, { demoMode: !!(opts && opts.demoMode) });
  return {
    ...parsed,
    salesman: scoped.salesman,
    salesmen: scoped.salesmen,
    requestedSalesman: rawPairs.length ? rawPairs.join(",") : null,
  };
}

export function parseSlsmanCodesField(value: unknown): string[] {
  if (Array.isArray(value)) return uniqueSlsmanCodes(value);
  return uniqueSlsmanCodes(String(value == null ? "" : value).split(","));
}

export function shapeInvoiceSalesRows(raw: unknown): Array<{
  salesman: string;
  slsmanCodes: string[];
  total: number;
  count: number;
  avg: number;
}> {
  const list = Array.isArray(raw) ? raw : [];
  const out: Array<{ salesman: string; slsmanCodes: string[]; total: number; count: number; avg: number }> = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] as Record<string, unknown> | null;
    if (!row) continue;
    const salesman = invoiceSalesmanDisplayName(row.slsman, row.salesman != null ? row.salesman : row.label);
    const slsmanCodes = parseSlsmanCodesField(row.slsman_codes != null ? row.slsman_codes : row.slsmanCodes);
    out.push({
      salesman: salesman,
      slsmanCodes: slsmanCodes,
      total: Number(row.total) || 0,
      count: Number(row.count) || 0,
      avg: Number(row.avg) || 0,
    });
  }
  return out;
}

/** In-memory Overview / drill totals used by tests (same TRIM/LOWER rules as SQL). */
export function invoiceHeadersInScope<T extends { slsman?: unknown }>(
  headers: T[],
  scope?: SalesmanScope | null
): T[] {
  const active = scope || UNRESTRICTED_SALESMAN_SCOPE;
  if (active.mode !== "forced") return headers.slice();
  const assigned = uniqueSlsmanCodes(active.assignedCodes);
  if (!assigned.length) return [];
  const out: T[] = [];
  for (let i = 0; i < headers.length; i++) {
    if (codeInList(headers[i].slsman, assigned)) out.push(headers[i]);
  }
  return out;
}

export function aggregateOverviewSalesmanRows(
  headers: Array<{ slsman?: unknown; slmn_name_full?: unknown; mdse?: unknown }>,
  scope?: SalesmanScope | null
): Array<{ salesman: string; slsmanCodes: string[]; total: number }> {
  const kept = invoiceHeadersInScope(headers, scope);
  const byName: Record<string, { salesman: string; slsmanCodes: string[]; total: number; seen: Record<string, boolean> }> =
    {};
  for (let i = 0; i < kept.length; i++) {
    const row = kept[i];
    const salesman = invoiceSalesmanDisplayName(row.slsman, row.slmn_name_full);
    const key = salesman.toLowerCase();
    if (!byName[key]) {
      byName[key] = { salesman: salesman, slsmanCodes: [], total: 0, seen: {} };
    }
    const bucket = byName[key];
    const code = str(row.slsman);
    if (code && !bucket.seen[code.toLowerCase()]) {
      bucket.seen[code.toLowerCase()] = true;
      bucket.slsmanCodes.push(code);
    }
    bucket.total += Number(row.mdse) || 0;
  }
  const out: Array<{ salesman: string; slsmanCodes: string[]; total: number }> = [];
  const keys = Object.keys(byName);
  for (let i = 0; i < keys.length; i++) {
    const row = byName[keys[i]];
    out.push({ salesman: row.salesman, slsmanCodes: row.slsmanCodes, total: row.total });
  }
  out.sort(function (a, b) {
    return b.total - a.total;
  });
  return out;
}

export function drillInvoiceTotal(
  headers: Array<{ slsman?: unknown; mdse?: unknown }>,
  requested: string[],
  catalog: InvoiceSalesmanCatalogRow[],
  scope?: SalesmanScope | null,
  opts?: InvoiceSalesmanResolveOpts
): number {
  const scoped = scopedResolvedInvoiceSalesman(requested, catalog, scope, opts);
  if (listHasLoneNoneSentinel(scoped.salesmen) || scoped.salesman === SALESMAN_NONE_SENTINEL) return 0;
  const inScope = invoiceHeadersInScope(headers, scope);
  const codes = scoped.salesmen;
  let total = 0;
  for (let i = 0; i < inScope.length; i++) {
    const row = inScope[i];
    if (codes.length && !codeInList(row.slsman, codes)) continue;
    total += Number(row.mdse) || 0;
  }
  return total;
}
