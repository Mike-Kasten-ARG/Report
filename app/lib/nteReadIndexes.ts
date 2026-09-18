/**
 * Owner-only index pack for Inform NTE extracts.
 *
 * NTE_* tables must remain exactly as imported. NEVER ADD COLUMN to existing
 * nte_* / warehouse tables. New app tables are fine; this file is not that.
 *
 * These strings are documentation for app/lib/nteReadIndexes.sql (run as the
 * table owner in Neon). The app must not execute them — CREATE/DROP INDEX is
 * still warehouse DDL. Request paths SELECT only.
 */
export const NTE_READ_INDEX_SQL = [
  `DROP INDEX IF EXISTS public.nte_invoice_h_tenant_inv_date_idx`,
  `CREATE INDEX IF NOT EXISTS nte_invoice_h_tenant_inv_date_idx
     ON public.nte_invoice_h ((TRIM(tenant_id::text)), ((inv_date)::date))`,
  `CREATE INDEX IF NOT EXISTS nte_invoice_h_tenant_invoice_num_idx
     ON public.nte_invoice_h ((TRIM(tenant_id::text)), invoice_num)`,
  `CREATE INDEX IF NOT EXISTS nte_invoice_d_tenant_invoice_idx
     ON public.nte_invoice_d ((TRIM(tenant_id::text)), "INVOICE#")`,
  `CREATE INDEX IF NOT EXISTS nte_accounting_open_ar_tenant_idx
     ON public.nte_accounting_open_ar ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_accounting_open_ap_tenant_idx
     ON public.nte_accounting_open_ap ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_inventory_value_tenant_idx
     ON public.nte_inventory_value ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_inventory_status_tenant_idx
     ON public.nte_inventory_status ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_so_h_tenant_idx
     ON public.nte_so_h ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_quotes_h_tenant_idx
     ON public.nte_quotes_h ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_po_h_tenant_idx
     ON public.nte_po_h ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_po_d_tenant_idx
     ON public.nte_po_d ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_po_receipts_tenant_idx
     ON public.nte_po_receipts ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_glb_tenant_idx
     ON public.nte_glb ((TRIM(tenant_id::text)))`,
  `CREATE INDEX IF NOT EXISTS nte_gl_group_code_idx
     ON public.nte_gl_group ((LOWER(TRIM(group_code))))`,
];

export function nteInvoiceHHasTenantDateIndexSql() {
  const joined = NTE_READ_INDEX_SQL.join("\n");
  return (
    joined.indexOf("nte_invoice_h_tenant_inv_date_idx") >= 0 &&
    joined.indexOf("(TRIM(tenant_id::text)), ((inv_date)::date)") >= 0
  );
}
