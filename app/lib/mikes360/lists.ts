import { getSql, parseYearMonth } from "../db";

export type CustomerListRow = { cust: string; name: string };
export type VendorListRow = { vendor: string; name: string };

function rowText(value: unknown) {
  return String(value == null ? "" : value).trim();
}

/** Cheap invoice-header customer pick list. Avoids the full customer scorecard. */
export async function listCustomersLite(request: Request, companyTag: string | null): Promise<CustomerListRow[]> {
  const sql = getSql();
  const { startDate, endDate, salesman, branch } = parseYearMonth(request);
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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

/** Cheap billed-vendor pick list. Avoids the full vendor scorecard. */
export async function listVendorsLite(request: Request, companyTag: string | null): Promise<VendorListRow[]> {
  const sql = getSql();
  const { startDate, endDate, salesman, branch } = parseYearMonth(request);
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), NULLIF(TRIM(d."MAIN.VNAME"), ''), 'Unknown') as vendor,
      MAX(COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown')) as name
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h
      ON h.invoice_num = d."INVOICE#"
      AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
    WHERE 1=1
      AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
      AND h.inv_date IS NOT NULL
      AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
