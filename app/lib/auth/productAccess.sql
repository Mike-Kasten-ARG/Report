-- Tenant product entitlements (BI / CRM / Collections).
-- Do NOT ALTER nte_* — those extract tables are immutable.
-- As neondb_owner (Big Dog / Hermes):

CREATE TABLE IF NOT EXISTS public.tenant_product_access (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  bi boolean NOT NULL DEFAULT TRUE,
  crm boolean NOT NULL DEFAULT FALSE,
  collections boolean NOT NULL DEFAULT FALSE,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_product_access TO authenticator;

-- YB and MG start with Ask Mike BI only. CRM + Collections stay off until a master checks them.
INSERT INTO public.tenant_product_access (tenant_id, bi, crm, collections, updated_at)
SELECT t.id, TRUE, FALSE, FALSE, now()
FROM public.tenants t
WHERE LOWER(TRIM(t.company_tag)) IN ('yb', 'mg')
  AND t.deleted_at IS NULL
ON CONFLICT (tenant_id) DO NOTHING;
