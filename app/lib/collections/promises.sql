-- Collections beta: promise-to-pay + promise notes + collection call logs.
-- Tenant-scoped. Promise due dates live in follow_up_at (API field followUpAt, ISO date)
-- so Coder 4 Task List calendar can read them. Do not rename that column/field.
-- Notes reuse this table (note_type = call_log | promise_note). Optional promise_id
-- links a note to a PTP row. Do not fork a second notes store.
-- Run as the Neon owner on DATABASE_URL (not CRM_DATABASE_URL), then GRANT to the app role.
--
-- Expected columns (app SELECT/INSERT). If a table exists but a column is missing,
-- ALTER ADD COLUMN — do not CREATE TABLE.
--
-- public.collection_promises (
--   id            uuid PRIMARY KEY,
--   tenant_id     uuid NOT NULL REFERENCES public.tenants(id),
--   customer_id   text NOT NULL,
--   customer_name text NOT NULL DEFAULT '',
--   invoice_num   text,
--   invoice_ids   jsonb NOT NULL DEFAULT '[]'::jsonb,
--   amount        numeric NOT NULL DEFAULT 0,
--   follow_up_at  date NOT NULL,
--   status        text NOT NULL DEFAULT 'open',
--   created_by    text,
--   created_at    timestamptz NOT NULL DEFAULT now(),
--   updated_at    timestamptz NOT NULL DEFAULT now()
-- )
--
-- public.collection_notes (
--   id            uuid PRIMARY KEY,
--   tenant_id     uuid NOT NULL REFERENCES public.tenants(id),
--   customer_id   text NOT NULL,
--   customer_name text NOT NULL DEFAULT '',
--   invoice_num   text,
--   invoice_ids   jsonb NOT NULL DEFAULT '[]'::jsonb,
--   note_type     text NOT NULL DEFAULT 'call_log',  -- call_log | promise_note
--   promise_id    uuid,                              -- optional PTP link
--   body          text NOT NULL,
--   created_by    text,
--   created_at    timestamptz NOT NULL DEFAULT now()
-- )

CREATE TABLE IF NOT EXISTS public.collection_promises (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id text NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  invoice_num text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  amount numeric NOT NULL DEFAULT 0,
  follow_up_at date NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_promises_tenant_follow_up_idx
  ON public.collection_promises (tenant_id, follow_up_at, status);

ALTER TABLE public.collection_promises
  ADD COLUMN IF NOT EXISTS invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS collection_promises_tenant_customer_idx
  ON public.collection_promises (tenant_id, customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.collection_notes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id text NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  invoice_num text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  note_type text NOT NULL DEFAULT 'call_log',
  promise_id uuid,
  body text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.collection_notes
  ADD COLUMN IF NOT EXISTS invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.collection_notes
  ADD COLUMN IF NOT EXISTS note_type text NOT NULL DEFAULT 'call_log';
ALTER TABLE public.collection_notes
  ADD COLUMN IF NOT EXISTS promise_id uuid;

CREATE INDEX IF NOT EXISTS collection_notes_tenant_customer_idx
  ON public.collection_notes (tenant_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_notes_tenant_type_idx
  ON public.collection_notes (tenant_id, note_type, created_at DESC);

-- Run this file as neondb_owner. Replace authenticator if DATABASE_URL uses a different role.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_notes TO authenticator;
