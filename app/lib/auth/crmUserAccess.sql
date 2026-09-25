-- Per-user CRM access for a tenant (Ask Mike CRM User Master).
-- BI DATABASE_URL only. Do NOT run against CRM_DATABASE_URL.
-- Do NOT ALTER nte_*. App-owned WEB table — CREATE IF NOT EXISTS is allowed.
--
-- Book role / Inform codes stay on LIVE public.crm_user_salesman (never CREATE).
-- This table is the tenant-scoped grant the CRM User Master edits.

CREATE TABLE IF NOT EXISTS public.crm_user_access (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT TRUE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_user_access TO authenticator;

-- Idempotent, non-destructive backfill. Never overwrites an existing grant.
-- 1) Anyone already mapped on crm_user_salesman keeps CRM.
INSERT INTO public.crm_user_access (user_id, tenant_id, enabled, updated_at)
SELECT DISTINCT r.user_id, r.tenant_id, TRUE, now()
FROM public.crm_user_salesman r
ON CONFLICT (user_id, tenant_id) DO NOTHING;

-- 2) Locked Demo / force_demo users keep CRM on every membership (yb explore).
INSERT INTO public.crm_user_access (user_id, tenant_id, enabled, updated_at)
SELECT u.id, m.tenant_id, TRUE, now()
FROM public.users u
INNER JOIN public.memberships m ON m.user_id = u.id
WHERE LOWER(TRIM(u.username)) = 'demo'
   OR u.force_demo IS TRUE
ON CONFLICT (user_id, tenant_id) DO NOTHING;

-- 3) Members of tenants that already have the CRM product keep CRM.
INSERT INTO public.crm_user_access (user_id, tenant_id, enabled, updated_at)
SELECT m.user_id, m.tenant_id, TRUE, now()
FROM public.memberships m
INNER JOIN public.tenant_product_access p ON p.tenant_id = m.tenant_id
WHERE p.crm IS TRUE
ON CONFLICT (user_id, tenant_id) DO NOTHING;
