-- Ask Mike CRM territory + account assignment overlay.
-- BI DATABASE_URL only (WebAppData). Do NOT run against CRM_DATABASE_URL / Hermes.
-- Never ALTER NTE_* / Inform masters. App probes first, then CREATE IF NOT EXISTS.
-- Extends the existing crm_user_salesman + nte_so_h book — does not replace it.

CREATE TABLE IF NOT EXISTS public.crm_territories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  name text NOT NULL,
  slsman text NOT NULL,
  geo text,
  branch text,
  customer_type text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by text
);

CREATE INDEX IF NOT EXISTS crm_territories_tenant_slsman_idx
  ON public.crm_territories (tenant_id, slsman);

CREATE TABLE IF NOT EXISTS public.crm_account_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  customer_num text NOT NULL,
  slsman text NOT NULL,
  territory_id uuid,
  assigned_by_user_id text,
  assigned_by_label text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  UNIQUE (tenant_id, customer_num)
);

CREATE INDEX IF NOT EXISTS crm_account_assignments_tenant_slsman_idx
  ON public.crm_account_assignments (tenant_id, slsman);

CREATE INDEX IF NOT EXISTS crm_account_assignments_territory_idx
  ON public.crm_account_assignments (territory_id)
  WHERE territory_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.crm_account_assignment_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  customer_num text NOT NULL,
  from_slsman text,
  to_slsman text NOT NULL,
  from_territory_id uuid,
  to_territory_id uuid,
  actor_user_id text,
  actor_label text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  reason text
);

CREATE INDEX IF NOT EXISTS crm_account_assignment_history_tenant_customer_idx
  ON public.crm_account_assignment_history (tenant_id, customer_num, assigned_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.crm_territories TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.crm_account_assignments TO authenticator;
GRANT SELECT, INSERT ON TABLE public.crm_account_assignment_history TO authenticator;
