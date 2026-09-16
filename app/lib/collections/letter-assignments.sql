-- Collections letter assignments: one row per assign/print pack.
-- Run as the Neon owner, then GRANT SELECT/INSERT to the app role.

CREATE TABLE IF NOT EXISTS public.collection_letter_assignments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_tag text NOT NULL,
  letter_type_id text NOT NULL,
  customer_id text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  assigned_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_letter_assignments_tenant_created_idx
  ON public.collection_letter_assignments (tenant_id, created_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT ON public.collection_letter_assignments TO authenticator;
