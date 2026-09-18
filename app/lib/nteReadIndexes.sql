-- Read-path indexes for Morning Brief / Fill & Rates / invoice aggregates.
-- Run this in Neon as the table owner (Hermes). Do not CREATE INDEX from the app.
--
-- HARD RULE: NTE_* must remain exactly as imported. NEVER ADD COLUMN to existing
-- nte_* / warehouse tables. Indexes only — no ALTER TABLE ... ADD COLUMN.
-- New app tables (collections, briefing, …) are fine; they are not this pack.
--
-- Do not CREATE INDEX from the app GET path: IF NOT EXISTS still takes ACCESS
-- EXCLUSIVE, and the app role's grant failures were previously swallowed so the
-- indexes never existed.
--
-- Fill & Rates / Returns / Ops Warehouse first paint drives nte_invoice_h by
-- (TRIM(tenant_id), inv_date::date) then nested-loops into nte_invoice_d on
-- (TRIM(tenant_id), "INVOICE#"). Warehouse also groups nte_inventory_status by
-- TRIM(tenant_id) (nte_inventory_status_tenant_idx) and ages nte_so_h by tenant.
-- Those indexes below are required; qty columns stay text so they cannot be covered.
-- Do not add a warehouse SKU join index from the app GET path.
-- GL Overview filters nte_glb by TRIM(tenant_id) and joins nte_gl_group on LOWER(TRIM(group_code)).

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

CREATE INDEX IF NOT EXISTS nte_inventory_status_tenant_idx
  ON public.nte_inventory_status ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_so_h_tenant_idx
  ON public.nte_so_h ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_quotes_h_tenant_idx
  ON public.nte_quotes_h ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_po_h_tenant_idx
  ON public.nte_po_h ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_po_d_tenant_idx
  ON public.nte_po_d ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_po_receipts_tenant_idx
  ON public.nte_po_receipts ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_glb_tenant_idx
  ON public.nte_glb ((TRIM(tenant_id::text)));

CREATE INDEX IF NOT EXISTS nte_gl_group_code_idx
  ON public.nte_gl_group ((LOWER(TRIM(group_code))));
