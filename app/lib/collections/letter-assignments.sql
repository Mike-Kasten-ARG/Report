-- Collections letter assignments / history: one row per assign or PDF print pack.
-- Run as the Neon owner, then GRANT SELECT/INSERT to the app role.

CREATE TABLE IF NOT EXISTS public.collection_letter_assignments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_tag text NOT NULL,
  letter_type_id text NOT NULL,
  customer_id text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  assigned_by text,
  assigned_by_user_id text,
  action text NOT NULL DEFAULT 'assign',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.collection_letter_assignments
  ADD COLUMN IF NOT EXISTS assigned_by_user_id text;
ALTER TABLE public.collection_letter_assignments
  ADD COLUMN IF NOT EXISTS action text NOT NULL DEFAULT 'assign';

CREATE INDEX IF NOT EXISTS collection_letter_assignments_tenant_created_idx
  ON public.collection_letter_assignments (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_assignments_tenant_customer_idx
  ON public.collection_letter_assignments (tenant_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_assignments_invoice_ids_gin
  ON public.collection_letter_assignments USING gin (invoice_ids);

-- Run this file as neondb_owner. Replace authenticator if DATABASE_URL uses a different role.
GRANT SELECT, INSERT ON public.collection_letter_assignments TO authenticator;
