-- Coder 3 owns letter persistence. Do not create a second assignments table from this slice.
-- Source of truth (PR / lib): app/lib/collections/letter-assignments.sql
--
-- public.collection_letter_assignments (
--   id uuid PK,
--   tenant_id uuid NOT NULL,          -- session tenants.id
--   company_tag text NOT NULL,        -- nte_* tenant_id text
--   letter_type_id text NOT NULL,     -- reminder | past-due | final-notice
--   customer_id text,                 -- optional customer key
--   invoice_ids jsonb NOT NULL,       -- open AR invoice_num strings
--   assigned_by text,
--   created_at timestamptz
-- )
--
-- Aging GET APIs return invoice.letterAssignment = null. Coder 3 can left-join the
-- latest row whose invoice_ids contains invoice_num for this tenant.
-- Email is out of scope.

-- Collections beta: promise-to-pay + call notes.
-- Tenant-scoped. Promise due dates live in follow_up_at (API field followUpAt, ISO date)
-- so Coder 4 Task List calendar can read them later. Do not rename that column/field.
-- Run as the Neon owner, then GRANT to the app role.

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
  body text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_notes_tenant_customer_idx
  ON public.collection_notes (tenant_id, customer_id, created_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_notes TO authenticator;
