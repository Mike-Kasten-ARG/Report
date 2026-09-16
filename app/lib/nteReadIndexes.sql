-- Read-path indexes for Morning Brief / invoice aggregates.
-- Runtime ensureNteReadIndexes() applies these with CREATE INDEX IF NOT EXISTS
-- and ignores grant failures on the shared Neon role.

DROP INDEX IF EXISTS public.nte_invoice_h_tenant_inv_date_idx;
CREATE INDEX IF NOT EXISTS nte_invoice_h_tenant_inv_date_idx
  ON public.nte_invoice_h ((TRIM(tenant_id::text)), ((inv_date)::date));

CREATE INDEX IF NOT EXISTS nte_invoice_h_tenant_invoice_num_idx
  ON public.nte_invoice_h ((TRIM(tenant_id::text)), invoice_num);

CREATE INDEX IF NOT EXISTS nte_invoice_d_tenant_invoice_idx
  ON public.nte_invoice_d ((TRIM(tenant_id::text)), "INVOICE#");

CREATE INDEX IF NOT EXISTS nte_accounting_open_ar_tenant_idx
  ON public.nte_accounting_open_ar ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_accounting_open_ap_tenant_idx
  ON public.nte_accounting_open_ap ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_inventory_value_tenant_idx
  ON public.nte_inventory_value ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_so_h_tenant_idx
  ON public.nte_so_h ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_quotes_h_tenant_idx
  ON public.nte_quotes_h ((TRIM(tenant_id::text)));
