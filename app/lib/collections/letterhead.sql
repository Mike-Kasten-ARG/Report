-- Company letterhead + sender name for collection letter documents.
-- One row per tenant (the selected NTE company). Distinct from
-- public.collection_customer_logos (per-customer artwork from #184).
-- Stores a URL (Vercel Blob / https / data URL) — no binary image column.
-- Probe-before-CREATE in the app; run this as the Neon owner on DATABASE_URL
-- if the app role cannot CREATE.
-- Do NOT run against CRM_DATABASE_URL.
-- Do NOT ALTER any nte_* table.
-- Replace authenticator if DATABASE_URL uses a different role.

CREATE TABLE IF NOT EXISTS public.collection_letterhead_settings (
  tenant_id uuid PRIMARY KEY,
  sender_name text NOT NULL DEFAULT '',
  logo_url text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

ALTER TABLE public.collection_letterhead_settings
  ADD COLUMN IF NOT EXISTS sender_name text NOT NULL DEFAULT '';

ALTER TABLE public.collection_letterhead_settings
  ADD COLUMN IF NOT EXISTS logo_url text;

ALTER TABLE public.collection_letterhead_settings
  ADD COLUMN IF NOT EXISTS updated_by text;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_letterhead_settings TO authenticator;
