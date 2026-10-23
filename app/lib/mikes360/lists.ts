import { getSql, parseYearMonth } from "../db";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { filterCustomerSearchRows, isNumericIdentityQuery } from "../demo/nameSearch";
import { resolve360SalesmanScope } from "./assemble";
import { resolveScopedTenantTags, type TenantTagScopeLike } from "../tenantScopeQuery";
import {
  CUSTOMER_TOP_LIMIT,
  clampCustomerSearchLimit,
  customerSearchNeedle,
  escapeLikePattern,
} from "./customerSearch";

function parseLiteYearMonth(request: Request, salesmanScope?: SalesmanScope | null) {
  return parseYearMonth(request, undefined, resolve360SalesmanScope(salesmanScope));
}

export type CustomerListRow = { cust: string; name: string };
export type VendorListRow = { vendor: string; name: string };
export type ProductListRow = { product: string; name: string; productLine: string; vendor: string };
export type ProductLineListRow = { id: string; name: string };

function rowText(value: unknown) {
  return String(value == null ? "" : value).trim();
}

/** Cheap invoice-header customer pick list. Avoids the full customer scorecard. */
export async function listCustomersLite(
  request: Request,
  companyTag: string | null,
  salesmanScope?: SalesmanScope | null,
  tenantScope?: TenantTagScopeLike | null
): Promise<CustomerListRow[]> {
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const sql = getSql();
  const { startDate, endDate, salesman, branch } = parseLiteYearMonth(request, salesmanScope);
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    GROUP BY 1
    ORDER BY name
    LIMIT 2000
  `;
  const out: CustomerListRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const cust = rowText(rows[i].cust);
    if (!cust) continue;
    out.push({ cust: cust, name: rowText(rows[i].name) || cust });
  }
  return out;
}

function invoiceCustomerWhere(
  companyTag: string | null,
  startDate: string | null,
  endDate: string | null,
  salesman: string | null,
  branch: string | null,
  like: string | null,
  matchRealName: boolean
) {
  return {
    companyTag: companyTag,
    startDate: startDate,
    endDate: endDate,
    salesman: salesman,
    branch: branch,
    like: like,
    matchRealName: matchRealName,
  };
}

/** Search-first Customer 360 pick list. Never dumps the full customer universe. */
export async function searchCustomersLite(
  request: Request,
  companyTag: string | null,
  query: string,
  limit?: unknown,
  salesmanScope?: SalesmanScope | null,
  demoMode?: boolean,
  tenantScope?: TenantTagScopeLike | null
): Promise<CustomerListRow[]> {
  const needle = customerSearchNeedle(query);
  if (!needle) return [];
  const cap = clampCustomerSearchLimit(limit);
  const demo = !!demoMode;
  if (demo && !isNumericIdentityQuery(needle)) {
    const candidates = await listCustomersLite(request, companyTag, salesmanScope, tenantScope);
    return filterCustomerSearchRows(candidates, needle, true, cap);
  }
  const sql = getSql();
  const { startDate, endDate, salesman, branch } = parseLiteYearMonth(request, salesmanScope);
  const like = "%" + escapeLikePattern(needle.replace(/[%_]/g, "")) + "%";
  if (like === "%%") return [];
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const scope = invoiceCustomerWhere(companyTag, startDate, endDate, salesman, branch, like, !demo);
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      AND (${scope.startDate}::date IS NULL OR h.inv_date::date BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date)
      AND (${scope.salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${scope.salesman}::text, ',')) AS x))
      AND (${scope.branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${scope.branch})
      AND (
        LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) LIKE LOWER(${scope.like})
        OR (
          ${scope.matchRealName}::boolean
          AND LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), '')) LIKE LOWER(${scope.like})
        )
      )
    GROUP BY 1
    ORDER BY name
    LIMIT ${cap}
  `;
  const out: CustomerListRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const cust = rowText(rows[i].cust);
    if (!cust || cust.toLowerCase() === "unknown") continue;
    out.push({ cust: cust, name: rowText(rows[i].name) || cust });
  }
  return out;
}

/** Top YTD accounts for the Customer 360 empty state. Small cap only. */
export async function listTopCustomersLite(
  request: Request,
  companyTag: string | null,
  salesmanScope?: SalesmanScope | null,
  tenantScope?: TenantTagScopeLike | null
): Promise<CustomerListRow[]> {
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const sql = getSql();
  const { startDate, endDate, salesman, branch } = parseLiteYearMonth(request, salesmanScope);
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
      COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as sales
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      AND h.mdse_amt IS NOT NULL
      AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    GROUP BY 1
    ORDER BY sales DESC
    LIMIT ${CUSTOMER_TOP_LIMIT}
  `;
  const out: CustomerListRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const cust = rowText(rows[i].cust);
    if (!cust || cust.toLowerCase() === "unknown") continue;
    out.push({ cust: cust, name: rowText(rows[i].name) || cust });
  }
  return out;
}

/** Cheap billed-vendor pick list. Avoids the full vendor scorecard. */
export async function listVendorsLite(
  request: Request,
  companyTag: string | null,
  salesmanScope?: SalesmanScope | null,
  tenantScope?: TenantTagScopeLike | null
): Promise<VendorListRow[]> {
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const sql = getSql();
  const { startDate, endDate, salesman, branch } = parseLiteYearMonth(request, salesmanScope);
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), NULLIF(TRIM(d."MAIN.VNAME"), ''), 'Unknown') as vendor,
      MAX(COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown')) as name
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h
      ON h.invoice_num = d."INVOICE#"
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
    WHERE 1=1
    AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
      AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      AND h.inv_date IS NOT NULL
      AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    GROUP BY 1
    ORDER BY name
    LIMIT 2000
  `;
  const out: VendorListRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const vendor = rowText(rows[i].vendor);
    if (!vendor) continue;
    out.push({ vendor: vendor, name: rowText(rows[i].name) || vendor });
  }
  return out;
}

/** Cheap billed-SKU pick list. Avoids inventory bundle + top-products ranking. */
export async function listProductsLite(
  request: Request,
  companyTag: string | null,
  salesmanScope?: SalesmanScope | null,
  tenantScope?: TenantTagScopeLike | null
): Promise<ProductListRow[]> {
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const sql = getSql();
  const { startDate, endDate, salesman, branch, productLine, priceGroup } = parseLiteYearMonth(request, salesmanScope);
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
      MAX(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), NULLIF(TRIM(d."PROD"), ''), 'Unknown')) as name,
      MAX(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) as product_line,
      MAX(COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown')) as vendor
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h
      ON h.invoice_num = d."INVOICE#"
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
    WHERE 1=1
    AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
      AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      AND h.inv_date IS NOT NULL
      AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
      AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
    GROUP BY 1
    ORDER BY name
    LIMIT 2000
  `;
  const out: ProductListRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const product = rowText(rows[i].product);
    if (!product) continue;
    out.push({
      product: product,
      name: rowText(rows[i].name) || product,
      productLine: rowText(rows[i].product_line) || "Unknown",
      vendor: rowText(rows[i].vendor) || "Unknown",
    });
  }
  return out;
}

/** Cheap billed product-line pick list. Honors salesman / branch / priceGroup, not the line itself. */
export async function listProductLinesLite(
  request: Request,
  companyTag: string | null,
  salesmanScope?: SalesmanScope | null,
  tenantScope?: TenantTagScopeLike | null
): Promise<ProductLineListRow[]> {
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const sql = getSql();
  const { startDate, endDate, salesman, branch, priceGroup } = parseLiteYearMonth(request, salesmanScope);
  const rows = await sql`
    SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h
      ON h.invoice_num = d."INVOICE#"
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
    WHERE 1=1
    AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
      AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      AND h.inv_date IS NOT NULL
      AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
    ORDER BY label
    LIMIT 400
  `;
  const out: ProductLineListRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = rowText(rows[i].label);
    if (!label) continue;
    out.push({ id: label, name: label });
  }
  return out;
}
