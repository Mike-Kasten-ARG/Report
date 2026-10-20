/**
 * Invoice Dashboard overview sales SQL loader. Combined scopes fan out per
 * tenant and merge so combined = sum of singles. Ask Mike get_sales uses this.
 */

import { parseSlsmanCodesField, shapeInvoiceSalesRows } from "./invoiceSalesmanResolve";
import {
  attachOverviewTenant,
  toOverviewSalesRow,
  type InvoiceOverviewSales,
  type InvoiceOverviewSalesRow,
} from "./invoiceOverviewSales";
import { nteScopeFrag, nteTenantFrag, scopedSql } from "./scope-sql";
import { sliceScopeToSingleTenant, salesmanUiFromTenantScope, type TenantScope } from "./tenant-scope";
import { roundMoney } from "./format/display";
import { calendarIsoDay } from "./years";

export {
  invoiceOverviewSalesFromHeaders,
  type InvoiceOverviewHeader,
  type InvoiceOverviewSales,
  type InvoiceOverviewSalesRow,
} from "./invoiceOverviewSales";

function mergeOverviewSales(parts: InvoiceOverviewSales[], parent: TenantScope, startDate: string, endDate: string) {
  const rows: InvoiceOverviewSalesRow[] = [];
  let total = 0;
  let invoiceCount = 0;
  let lastInvoiceDate: string | null = null;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    total = roundMoney(total + part.total, 2);
    invoiceCount += part.invoiceCount;
    const last = part.lastInvoiceDate || null;
    if (last && (!lastInvoiceDate || last > lastInvoiceDate)) lastInvoiceDate = last;
    for (let r = 0; r < part.rows.length; r++) {
      const row = part.rows[r];
      const tag = row.tenantTag || part.tenantTag || "";
      rows.push(toOverviewSalesRow(attachOverviewTenant(parent, tag, row)));
    }
  }
  rows.sort(function (a, b) {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return String(a.salesman).localeCompare(String(b.salesman));
  });
  return {
    startDate: startDate,
    endDate: endDate,
    total: total,
    invoiceCount: invoiceCount,
    rows: rows,
    lastInvoiceDate: lastInvoiceDate,
  };
}

type NeonSql = {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<any>;
};

async function loadOneTenantSales(
  sql: NeonSql,
  scope: TenantScope,
  opts: {
    startDate: string;
    endDate: string;
    salesman?: string | null;
    branch?: string | null;
    productLine?: string | null;
    priceGroup?: string | null;
  }
): Promise<InvoiceOverviewSales> {
  const run = scopedSql(sql as any);
  const startDate = opts.startDate;
  const endDate = opts.endDate;
  const salesman = opts.salesman || null;
  const branch = opts.branch || null;
  const productLine = opts.productLine || null;
  const priceGroup = opts.priceGroup || null;
  const result = await run`
      SELECT
        TRIM(h.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        STRING_AGG(DISTINCT NULLIF(TRIM(h.slsman), ''), ',' ORDER BY NULLIF(TRIM(h.slsman), '')) as slsman_codes,
        SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) as total,
        COUNT(*) as count,
        ROUND(
          SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric) / COUNT(*),
          2
        ) as avg
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.mdse_amt IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')
      ORDER BY total DESC NULLS LAST
    `;
  const shaped = shapeInvoiceSalesRows(result);
  const rows: InvoiceOverviewSalesRow[] = [];
  for (let i = 0; i < shaped.length; i++) {
    const tag = result[i] && result[i].tenant_tag != null ? String(result[i].tenant_tag) : scope.primary.tag;
    const attached = attachOverviewTenant(scope, tag, {
      salesman: shaped[i].salesman,
      slsmanCodes: parseSlsmanCodesField(shaped[i].slsmanCodes),
      total: shaped[i].total,
      count: shaped[i].count,
      avg: shaped[i].avg,
    });
    rows.push(toOverviewSalesRow(attached));
  }
  let total = 0;
  let invoiceCount = 0;
  for (let i = 0; i < rows.length; i++) {
    total = roundMoney(total + rows[i].amount, 2);
    invoiceCount += rows[i].invoiceCount;
  }
  const lastRows = await run`
      SELECT MAX(h.inv_date::date) as last_invoice
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.mdse_amt IS NOT NULL
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    `;
  const lastRaw = lastRows && lastRows[0] ? calendarIsoDay(lastRows[0].last_invoice) : null;
  return {
    startDate: startDate,
    endDate: endDate,
    total: total,
    invoiceCount: invoiceCount,
    rows: rows,
    tenantTag: scope.primary.tag,
    lastInvoiceDate: lastRaw,
  };
}

async function loadOneTenantRepNames(
  sql: NeonSql,
  scope: TenantScope
): Promise<InvoiceOverviewSalesRow[]> {
  const run = scopedSql(sql as any);
  const result = await run`
      SELECT
        TRIM(h.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        STRING_AGG(DISTINCT NULLIF(TRIM(h.slsman), ''), ',' ORDER BY NULLIF(TRIM(h.slsman), '')) as slsman_codes
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
      GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')
    `;
  const rows: InvoiceOverviewSalesRow[] = [];
  const list = Array.isArray(result) ? result : [];
  for (let i = 0; i < list.length; i++) {
    const src = list[i] || {};
    const tag = src.tenant_tag != null ? String(src.tenant_tag) : scope.primary.tag;
    const attached = attachOverviewTenant(scope, tag, {
      salesman: strName(src.salesman),
      slsmanCodes: parseSlsmanCodesField(src.slsman_codes),
      total: 0,
      count: 0,
      avg: 0,
    });
    rows.push(toOverviewSalesRow(attached));
  }
  return rows;
}

function strName(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  return text || "Unknown";
}

/** Distinct salesman names in-scope (no date window) so a $0 period still resolves. */
export async function loadInvoiceOverviewRepNames(opts: {
  sql: NeonSql;
  scope: TenantScope;
}): Promise<InvoiceOverviewSalesRow[]> {
  const scope = opts.scope;
  if (scope.mode === "combined" && scope.tenants.length > 1) {
    const rows: InvoiceOverviewSalesRow[] = [];
    for (let i = 0; i < scope.tenants.length; i++) {
      const slice = sliceScopeToSingleTenant(scope, scope.tenants[i].tag);
      const part = await loadOneTenantRepNames(opts.sql, slice);
      for (let r = 0; r < part.length; r++) rows.push(part[r]);
    }
    return rows;
  }
  return loadOneTenantRepNames(opts.sql, scope);
}

export async function loadInvoiceOverviewSales(opts: {
  sql: NeonSql;
  scope: TenantScope;
  startDate: string;
  endDate: string;
  salesman?: string | null;
  branch?: string | null;
  productLine?: string | null;
  priceGroup?: string | null;
}): Promise<InvoiceOverviewSales> {
  const scope = opts.scope;
  if (scope.mode === "combined" && scope.tenants.length > 1) {
    const parts: InvoiceOverviewSales[] = [];
    for (let i = 0; i < scope.tenants.length; i++) {
      const slice = sliceScopeToSingleTenant(scope, scope.tenants[i].tag);
      const part = await loadOneTenantSales(opts.sql, slice, {
        startDate: opts.startDate,
        endDate: opts.endDate,
        salesman: null,
        branch: opts.branch,
        productLine: opts.productLine,
        priceGroup: opts.priceGroup,
      });
      part.tenantTag = slice.primary.tag;
      parts.push(part);
    }
    return mergeOverviewSales(parts, scope, opts.startDate, opts.endDate);
  }
  const ui = salesmanUiFromTenantScope(scope);
  const salesman =
    scope.mode === "single" && opts.salesman
      ? opts.salesman
      : ui.salesmanUserType === "salesman" && ui.salesmanAssignedCodes.length === 1
        ? ui.salesmanAssignedCodes[0]
        : opts.salesman || null;
  return loadOneTenantSales(opts.sql, scope, {
    startDate: opts.startDate,
    endDate: opts.endDate,
    salesman: salesman,
    branch: opts.branch,
    productLine: opts.productLine,
    priceGroup: opts.priceGroup,
  });
}
