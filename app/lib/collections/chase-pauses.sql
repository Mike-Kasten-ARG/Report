-- Optional chase-pause flag. Explicit pause, or derived from an open PTP
-- (public.collection_promises.status = 'open' when that table exists).
-- Run as the Neon owner, then GRANT to the app role.

CREATE TABLE IF NOT EXISTS public.collection_chase_pauses (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_tag text NOT NULL,
  scope_key text NOT NULL,
  customer_id text,
  invoice_id text,
  paused boolean NOT NULL DEFAULT true,
  reason text,
  paused_by text,
  paused_by_user_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, scope_key)
);

CREATE INDEX IF NOT EXISTS collection_chase_pauses_tenant_customer_idx
  ON public.collection_chase_pauses (tenant_id, customer_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS collection_chase_pauses_tenant_invoice_idx
  ON public.collection_chase_pauses (tenant_id, invoice_id, updated_at DESC);

-- Run this file as neondb_owner. Replace authenticator if DATABASE_URL uses a different role.
GRANT SELECT, INSERT, UPDATE ON public.collection_chase_pauses TO authenticator;
