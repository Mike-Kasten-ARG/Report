/**
 * Invoice Dashboard overview sales book: in-memory aggregation for a from/to
 * window and TenantScope. SQL lives in invoiceOverviewLoad; Ask shaping and
 * parity tests use this so totals and per-rep rows share one filter set.
 */

import { tenantUiLabel } from "./auth/tenantFilter";
import { codeInList, uniqueSlsmanCodes } from "./auth/salesmanFilter";
import { roundMoney } from "./format/display";
import { isNonSalesInvoiceProd } from "./invoiceDetailSalesFilter";
import type { TenantScope } from "./tenant-scope";

export type InvoiceOverviewSalesRow = {
  salesman: string;
  slsmanCodes: string[];
  amount: number;
  total: number;
  sales: number;
  invoiceCount: number;
  count: number;
  avg: number;
  tenantTag?: string;
  tenant?: string;
};

export type InvoiceOverviewSales = {
  startDate: string;
  endDate: string;
  total: number;
  invoiceCount: number;
  rows: InvoiceOverviewSalesRow[];
  tenantTag?: string;
  lastInvoiceDate?: string | null;
};

export type InvoiceOverviewHeader = {
  tenant_tag?: unknown;
  tenantTag?: unknown;
  slsman?: unknown;
  slmn_name_full?: unknown;
  mdse?: unknown;
  mdse_amt?: unknown;
  inv_date?: unknown;
  branch?: unknown;
  prod?: unknown;
  PROD?: unknown;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function money(value: unknown) {
  return roundMoney(Number(value) || 0, 2);
}

function isoDay(value: unknown) {
  const text = str(value);
  if (text.length >= 10) return text.slice(0, 10);
  return text;
}

function displayName(slsman: unknown, full?: unknown) {
  return str(full) || str(slsman) || "Unknown";
}

function tenantName(scope: TenantScope, tag: string) {
  const wanted = str(tag);
  for (let i = 0; i < scope.tenants.length; i++) {
    if (scope.tenants[i].tag === wanted) {
      return tenantUiLabel({
        name: scope.tenants[i].name,
        companyTag: scope.tenants[i].tag || wanted,
      });
    }
  }
  return tenantUiLabel({ companyTag: wanted, name: wanted });
}

export function attachOverviewTenant<T extends Record<string, unknown>>(scope: TenantScope, tag: string, row: T): T {
  const tenantTag = str(tag);
  if (!tenantTag) return row;
  if (scope.mode !== "combined") return Object.assign({}, row, { tenantTag: tenantTag });
  return Object.assign({}, row, { tenantTag: tenantTag, tenant: tenantName(scope, tenantTag) });
}

export function overviewTenantInScope(scope: TenantScope, tag: string) {
  return tenantInScope(scope, tag);
}

function headerAmount(row: InvoiceOverviewHeader) {
  if (row.mdse != null) return money(row.mdse);
  return money(row.mdse_amt);
}

function headerTag(row: InvoiceOverviewHeader) {
  return str(row.tenant_tag != null ? row.tenant_tag : row.tenantTag);
}

function codesAllowedForTag(scope: TenantScope, tag: string): string[] | null {
  const wanted = str(tag);
  if (!wanted) return null;
  if (!Object.prototype.hasOwnProperty.call(scope.salesmanByTenant || {}, wanted)) {
    for (let i = 0; i < scope.tenantTags.length; i++) {
      if (scope.tenantTags[i].toLowerCase() === wanted.toLowerCase()) {
        return codesAllowedForTag(scope, scope.tenantTags[i]);
      }
    }
    return null;
  }
  const raw = scope.salesmanByTenant[wanted];
  if (raw == null) return null;
  return uniqueSlsmanCodes(raw);
}

function tenantInScope(scope: TenantScope, tag: string) {
  const wanted = str(tag).toLowerCase();
  if (!wanted) return false;
  for (let i = 0; i < scope.tenantTags.length; i++) {
    if (scope.tenantTags[i].toLowerCase() === wanted) return true;
  }
  return false;
}

function headerInSalesmanLock(scope: TenantScope, tag: string, slsman: unknown) {
  const allowed = codesAllowedForTag(scope, tag);
  if (allowed == null) return true;
  if (!allowed.length) return false;
  return codeInList(slsman, allowed);
}

export function toOverviewSalesRow(row: {
  salesman: string;
  slsmanCodes: string[];
  total: number;
  count: number;
  avg: number;
  tenantTag?: string;
  tenant?: string;
}): InvoiceOverviewSalesRow {
  const amount = money(row.total);
  const count = Number(row.count) || 0;
  const out: InvoiceOverviewSalesRow = {
    salesman: row.salesman,
    slsmanCodes: row.slsmanCodes,
    amount: amount,
    total: amount,
    sales: amount,
    invoiceCount: count,
    count: count,
    avg: Number(row.avg) || 0,
  };
  if (row.tenantTag) out.tenantTag = row.tenantTag;
  if (row.tenant) out.tenant = row.tenant;
  return out;
}

/** Invoice Dashboard overview loader for a from/to window (same rules as SQL). */
export function invoiceOverviewSalesFromHeaders(
  headers: InvoiceOverviewHeader[],
  opts: {
    scope: TenantScope;
    startDate: string;
    endDate: string;
    branch?: string | null;
  }
): InvoiceOverviewSales {
  const start = str(opts.startDate);
  const end = str(opts.endDate);
  const branch = str(opts.branch);
  const list = Array.isArray(headers) ? headers : [];
  const buckets: Record<
    string,
    { salesman: string; slsmanCodes: string[]; seen: Record<string, boolean>; total: number; count: number; tag: string }
  > = {};
  let lastInvoiceDate: string | null = null;
  for (let i = 0; i < list.length; i++) {
    const row = list[i] || {};
    const tag = headerTag(row);
    if (tag && !tenantInScope(opts.scope, tag)) continue;
    if (!tag && opts.scope.mode === "combined") continue;
    if (isNonSalesInvoiceProd(row.prod != null ? row.prod : row.PROD)) continue;
    const slsman = str(row.slsman);
    const lockTag = tag || (opts.scope.primary && opts.scope.primary.tag) || "";
    if (!headerInSalesmanLock(opts.scope, lockTag, slsman)) continue;
    const day = isoDay(row.inv_date);
    if (!day) continue;
    if (!lastInvoiceDate || day > lastInvoiceDate) lastInvoiceDate = day;
    if (start && day < start) continue;
    if (end && day > end) continue;
    if (branch && str(row.branch) && str(row.branch) !== branch) continue;
    const salesman = displayName(slsman, row.slmn_name_full);
    const key = (opts.scope.mode === "combined" ? lockTag + "\0" : "") + salesman.toLowerCase();
    if (!buckets[key]) {
      buckets[key] = { salesman: salesman, slsmanCodes: [], seen: {}, total: 0, count: 0, tag: lockTag };
    }
    const bucket = buckets[key];
    if (slsman && !bucket.seen[slsman.toLowerCase()]) {
      bucket.seen[slsman.toLowerCase()] = true;
      bucket.slsmanCodes.push(slsman);
    }
    bucket.total = roundMoney(bucket.total + headerAmount(row), 2);
    bucket.count += 1;
  }
  const rows: InvoiceOverviewSalesRow[] = [];
  const keys = Object.keys(buckets);
  for (let i = 0; i < keys.length; i++) {
    const bucket = buckets[keys[i]];
    const avg = bucket.count ? roundMoney(bucket.total / bucket.count, 2) : 0;
    const shaped = toOverviewSalesRow({
      salesman: bucket.salesman,
      slsmanCodes: bucket.slsmanCodes,
      total: bucket.total,
      count: bucket.count,
      avg: avg,
      tenantTag: bucket.tag || undefined,
    });
    rows.push(toOverviewSalesRow(attachOverviewTenant(opts.scope, bucket.tag, shaped)));
  }
  rows.sort(function (a, b) {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return String(a.salesman).localeCompare(String(b.salesman));
  });
  let total = 0;
  let invoiceCount = 0;
  for (let i = 0; i < rows.length; i++) {
    total = roundMoney(total + rows[i].amount, 2);
    invoiceCount += rows[i].invoiceCount;
  }
  return {
    startDate: start,
    endDate: end,
    total: total,
    invoiceCount: invoiceCount,
    rows: rows,
    lastInvoiceDate: lastInvoiceDate,
  };
}
