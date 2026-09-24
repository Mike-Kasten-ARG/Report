/**
 * Skip tax-credit / non-sales invoice lines on nte_invoice_d.
 *
 * Confirmed against Neon public.nte_invoice_d:
 *   column is quoted "PROD" (text, nullable) — not prod_id / PROD.LINE / PROD.DESC
 *   C2 lock: TRIM("PROD") equals 'SP' exactly (not contains)
 *   warehouse: TRIM("PROD")='SP' → 10,975 rows; no lowercase / padded extras
 *   contains-matches (T-SPRINGFIELD, SP*00172191, …) are real SKUs and must stay
 *
 * App-side WHERE only. Do not ALTER nte_invoice_d.
 *
 * Neon fragment (alias d or ddim):
 *   AND TRIM(alias."PROD") IS DISTINCT FROM 'SP'
 */

export const NON_SALES_INVOICE_PROD = "SP";

export const INVOICE_DETAIL_EXCLUDE_NON_SALES_SQL =
  "TRIM(\"PROD\") IS DISTINCT FROM '" + NON_SALES_INVOICE_PROD + "'";

export function invoiceDetailExcludeNonSalesSql(alias: string): string {
  const a = String(alias || "").trim();
  if (!a) return INVOICE_DETAIL_EXCLUDE_NON_SALES_SQL;
  return "TRIM(" + a + ".\"PROD\") IS DISTINCT FROM '" + NON_SALES_INVOICE_PROD + "'";
}

/** TRIM then exact equality, not contains. NULL / other casings / prefixed SKUs stay. */
export function isNonSalesInvoiceProd(prod: unknown): boolean {
  return String(prod ?? "").trim() === NON_SALES_INVOICE_PROD;
}

export function keepSalesInvoiceDetailProd(prod: unknown): boolean {
  return !isNonSalesInvoiceProd(prod);
}

export function filterSalesInvoiceDetailRows<T>(
  rows: T[],
  getProd: (row: T) => unknown
): T[] {
  const out: T[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (keepSalesInvoiceDetailProd(getProd(rows[i]))) out.push(rows[i]);
  }
  return out;
}
