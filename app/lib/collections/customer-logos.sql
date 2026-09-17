-- Per-customer collection letterhead logos. Stores a URL (Vercel Blob or
-- https / data URL) — no binary image column. Probe-before-CREATE in the app; run this as
-- the Neon owner on DATABASE_URL if the app role cannot CREATE.
-- Do NOT run against CRM_DATABASE_URL.
-- Replace authenticator if DATABASE_URL uses a different role.

CREATE TABLE IF NOT EXISTS public.collection_customer_logos (
  tenant_id uuid NOT NULL,
  customer_id text NOT NULL,
  logo_url text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  PRIMARY KEY (tenant_id, customer_id)
);

ALTER TABLE public.collection_customer_logos
  ADD COLUMN IF NOT EXISTS updated_by text;

CREATE INDEX IF NOT EXISTS collection_customer_logos_tenant_updated_idx
  ON public.collection_customer_logos (tenant_id, updated_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_customer_logos TO authenticator;
