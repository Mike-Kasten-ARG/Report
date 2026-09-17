import { getSql } from "./db";

/**
 * Functional indexes matching TRIM(tenant_id::text) filters used on NTE extracts.
 * Fill & Rates / Warehouse core uses nte_invoice_h_tenant_inv_date_idx then
 * nte_invoice_d_tenant_invoice_idx. Warehouse also uses
 * nte_inventory_status_tenant_idx and nte_so_h_tenant_idx — apply
 * app/lib/nteReadIndexes.sql as owner.
 *
 * Do NOT run these from a user-facing GET. CREATE INDEX IF NOT EXISTS takes an
 * ACCESS EXCLUSIVE lock, and after shared-DB grant changes the app role is not
 * the table owner — failures were ignored so the seq-scans never went away.
 * Apply app/lib/nteReadIndexes.sql in Neon as the table owner instead.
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

let indexPromise: Promise<void> | null = null;

function isPermissionError(error: unknown) {
  const message = error && typeof error === "object" && "message" in error ? String((error as { message?: string }).message || "") : String(error || "");
  return /permission denied|must be owner|must be member of role|42501/i.test(message);
}

async function createNteReadIndexes(): Promise<void> {
  const sql = getSql() as any;
  for (let i = 0; i < NTE_READ_INDEX_SQL.length; i++) {
    try {
      if (typeof sql.query === "function") await sql.query(NTE_READ_INDEX_SQL[i]);
      else await sql(NTE_READ_INDEX_SQL[i]);
    } catch (error) {
      if (isPermissionError(error)) continue;
      const message = error && typeof error === "object" && "message" in error ? String((error as { message?: string }).message || "") : "";
      if (/already exists|duplicate|does not exist|undefined column|42703|42P01/i.test(message)) continue;
    }
  }
}

/** Admin/ops helper only. Morning Brief request paths must not call this. */
export function ensureNteReadIndexes(): Promise<void> {
  if (!indexPromise) {
    indexPromise = createNteReadIndexes().catch(function () {
      /* shared-DB grants may block DDL; queries still run */
    });
  }
  return indexPromise;
}

export function nteInvoiceHHasTenantDateIndexSql() {
  const joined = NTE_READ_INDEX_SQL.join("\n");
  return (
    joined.indexOf("nte_invoice_h_tenant_inv_date_idx") >= 0 &&
    joined.indexOf("(TRIM(tenant_id::text)), ((inv_date)::date)") >= 0
  );
}
