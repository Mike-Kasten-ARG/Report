-- Collections disputes + exceptions overlay.
-- Tenant-scoped. Not treated as normal late payment.
-- Aging / chase / late-payment consumers READ this table (Coder 1 eligible
-- invoices can exclude or flag). Collector ownership (Coder 5) READs
-- GET /api/collections/exceptions/summary. Do not dual-write aging loaders
-- or collector assignment from this slice.
--
-- History reuses public.collection_notes (note_type = exception_note).
-- Do not fork a second notes store. Do not ALTER nte_*.
--
-- Run as the Neon owner on DATABASE_URL (not CRM_DATABASE_URL), then GRANT
-- to the app role. Probe first; skip CREATE when the table exists.
-- App-role CREATE omits the tenants FK: authenticator has SELECT on tenants
-- but not REFERENCES, so a request-path CREATE with the FK fails.
--
-- Expected columns (app SELECT/INSERT). If a table exists but a required
-- column is missing, ALTER ADD COLUMN — do not CREATE TABLE.
--
-- public.collection_exceptions (
--   id              uuid PRIMARY KEY,
--   tenant_id       uuid NOT NULL REFERENCES public.tenants(id),
--   customer_id     text NOT NULL,
--   customer_name   text NOT NULL DEFAULT '',
--   invoice_num     text,                              -- optional invoice grain
--   invoice_ids     jsonb NOT NULL DEFAULT '[]'::jsonb,
--   exception_type  text NOT NULL,                     -- invoice_dispute | short_pay | …
--   status          text NOT NULL DEFAULT 'open',      -- open | in_review | resolved | cancelled
--   reason          text NOT NULL DEFAULT '',
--   notes           text NOT NULL DEFAULT '',          -- optional; app degrades if missing
--   amount          numeric,                           -- optional; short pay / unapplied cash
--   created_by      text,
--   created_at      timestamptz NOT NULL DEFAULT now(),
--   updated_at      timestamptz NOT NULL DEFAULT now(),
--   resolved_at     timestamptz,                       -- optional
--   resolved_by     text                               -- optional
-- )

CREATE TABLE IF NOT EXISTS public.collection_exceptions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id text NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  invoice_num text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  exception_type text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  reason text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  amount numeric,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text
);

ALTER TABLE public.collection_exceptions
  ADD COLUMN IF NOT EXISTS invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.collection_exceptions
  ADD COLUMN IF NOT EXISTS reason text NOT NULL DEFAULT '';
ALTER TABLE public.collection_exceptions
  ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
ALTER TABLE public.collection_exceptions
  ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.collection_exceptions
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
ALTER TABLE public.collection_exceptions
  ADD COLUMN IF NOT EXISTS resolved_by text;

CREATE INDEX IF NOT EXISTS collection_exceptions_tenant_customer_idx
  ON public.collection_exceptions (tenant_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_exceptions_tenant_status_idx
  ON public.collection_exceptions (tenant_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS collection_exceptions_tenant_type_idx
  ON public.collection_exceptions (tenant_id, exception_type, status);

CREATE INDEX IF NOT EXISTS collection_exceptions_invoice_ids_gin
  ON public.collection_exceptions USING gin (invoice_ids);

-- Run this file as neondb_owner. Replace authenticator if DATABASE_URL uses a different role.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_exceptions TO authenticator;
