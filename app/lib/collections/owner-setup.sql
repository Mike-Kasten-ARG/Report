-- Collections owner DDL + GRANTs. Run as neondb_owner on the DATABASE_URL Neon
-- (same database as public.tenants and public.nte_accounting_open_ar).
-- Do NOT run against CRM_DATABASE_URL.
--
-- Production (steep-mode-39006779 / production / neondb) extras after #326/#329:
--   2026-09-20 owner apply — promised_at + paid_amount on collection_promises,
--   collection_exceptions CREATE + GRANT. Safe to re-run.
--
-- PTP workflow extras on collection_promises (safe to re-run):
--   promised_at  — when the customer said they will pay (separate from follow_up_at)
--   paid_amount  — partial keep; remaining = amount - paid_amount
-- The app probes these and degrades if they are missing (no runtime ALTER).
--
-- Disputes + exceptions (collection_exceptions): not treated as normal late payment.
-- Optional columns notes / amount / resolved_at / resolved_by degrade if missing.
-- App-role CREATE cannot add the tenants FK (authenticator lacks REFERENCES).
--
-- Replace authenticator below if the DATABASE_URL user is a different role:
--   SELECT current_user;  -- when connected as the app URL
--
-- Safe to re-run. Does not enable RLS (no policies today; enabling RLS without
-- policies would hide rows from authenticator).

GRANT USAGE ON SCHEMA public TO authenticator;

-- ---------------------------------------------------------------------------
-- Promises + notes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collection_promises (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id text NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  invoice_num text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  amount numeric NOT NULL DEFAULT 0,
  promised_at date,
  paid_amount numeric NOT NULL DEFAULT 0,
  follow_up_at date NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.collection_promises
  ADD COLUMN IF NOT EXISTS invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
-- Optional PTP workflow columns. App degrades if these are missing:
-- promised_at = when the customer said they will pay (not the calendar follow-up).
-- paid_amount = partial payments; remaining = amount - paid_amount.
ALTER TABLE public.collection_promises
  ADD COLUMN IF NOT EXISTS promised_at date;
ALTER TABLE public.collection_promises
  ADD COLUMN IF NOT EXISTS paid_amount numeric NOT NULL DEFAULT 0;

UPDATE public.collection_promises
SET promised_at = follow_up_at
WHERE promised_at IS NULL;

CREATE INDEX IF NOT EXISTS collection_promises_tenant_follow_up_idx
  ON public.collection_promises (tenant_id, follow_up_at, status);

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

-- ---------------------------------------------------------------------------
-- Disputes + exceptions (not normal late payment)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Task List follow-ups
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collection_task_follow_ups (
  tenant_id uuid NOT NULL,
  task_id text NOT NULL,
  follow_up_at date NOT NULL,
  source text NOT NULL DEFAULT 'task',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  customer_name text,
  PRIMARY KEY (tenant_id, task_id)
);

ALTER TABLE public.collection_task_follow_ups
  ADD COLUMN IF NOT EXISTS customer_name text;

CREATE INDEX IF NOT EXISTS collection_task_follow_ups_tenant_day_idx
  ON public.collection_task_follow_ups (tenant_id, follow_up_at);

-- ---------------------------------------------------------------------------
-- Collector ownership
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collection_assignments (
  tenant_id uuid NOT NULL,
  customer_id text NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  collector_label text NOT NULL,
  collector_user_id text,
  assigned_by_label text,
  assigned_by_user_id text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  PRIMARY KEY (tenant_id, customer_id)
);

CREATE INDEX IF NOT EXISTS collection_assignments_tenant_collector_idx
  ON public.collection_assignments (tenant_id, collector_label);

CREATE TABLE IF NOT EXISTS public.collection_assignment_history (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  customer_id text NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  from_owner text,
  to_owner text,
  actor_label text,
  actor_user_id text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  reason text
);

CREATE INDEX IF NOT EXISTS collection_assignment_history_tenant_customer_idx
  ON public.collection_assignment_history (tenant_id, customer_id, assigned_at DESC);

-- ---------------------------------------------------------------------------
-- Letter types (global catalog)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collection_letter_types (
  id text PRIMARY KEY,
  name text NOT NULL,
  key text NOT NULL UNIQUE,
  subject text NOT NULL DEFAULT '',
  greeting text NOT NULL DEFAULT '',
  paragraphs jsonb NOT NULL DEFAULT '[]'::jsonb,
  closing text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  seeded boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_letter_types_active_sort_idx
  ON public.collection_letter_types (active, sort_order, name);

INSERT INTO public.collection_letter_types (
  id, name, key, subject, greeting, paragraphs, closing, active, seeded, sort_order
) VALUES
(
  'reminder',
  'Reminder',
  'reminder',
  'Friendly reminder — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["This is a friendly reminder that invoice {invoiceId} remains outstanding.","Invoice date: {invoiceDate}. Original due date: {dueDate}. Current balance: {balance}.","Please remit payment at your earliest convenience. If payment has already been sent, thank you — no further action is needed."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true,
  true,
  10
),
(
  'past-due',
  'Past due',
  'past-due',
  'Past due notice — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["Our records show that invoice {invoiceId} for {customerName} is past due.","Invoice date: {invoiceDate}. Due date: {dueDate}. Amount now due: {balance}. Days past due: {daysPastDue}.","Please remit the past-due balance immediately to bring this account current. Contact us if you need a copy of the invoice or want to arrange payment."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true,
  true,
  20
),
(
  'final-notice',
  'Final notice',
  'final-notice',
  'Final notice — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["This is a final notice regarding invoice {invoiceId}. The balance of {balance} is seriously past due.","Invoice date: {invoiceDate}. Original due date: {dueDate}. Days past due: {daysPastDue}.","Please remit payment in full upon receipt of this letter. If we do not receive payment, we may refer this account for further collection action."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true,
  true,
  30
)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Letter assignments / history
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Letter outbound send ledger (dry-run / mock — not nte_*)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collection_letter_sends (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_tag text NOT NULL,
  letter_type_id text NOT NULL,
  customer_id text NOT NULL,
  customer_name text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  invoice_fingerprint text NOT NULL,
  recipient_email text,
  email_status text,
  email_source text,
  subject text,
  filename text,
  message_text text,
  send_mode text NOT NULL DEFAULT 'mock',
  status text NOT NULL,
  skip_reason text,
  error text,
  provider text NOT NULL DEFAULT 'none',
  provider_message_id text,
  duplicate_of text,
  created_by text,
  created_by_user_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_letter_sends_tenant_created_idx
  ON public.collection_letter_sends (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_sends_tenant_customer_idx
  ON public.collection_letter_sends (tenant_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_sends_dup_idx
  ON public.collection_letter_sends (tenant_id, letter_type_id, customer_id, invoice_fingerprint, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_sends_invoice_ids_gin
  ON public.collection_letter_sends USING gin (invoice_ids);

-- ---------------------------------------------------------------------------
-- Chase pause
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Customer letterhead logos (URL only — Vercel Blob / https / data URL)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Company letterhead + sender (one row per tenant). Not an nte_* change.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- GRANTs for the app role in DATABASE_URL (authenticator).
-- Tables use uuid/text PKs — no sequences to GRANT.
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_notes TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_exceptions TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_task_follow_ups TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_assignments TO authenticator;
GRANT SELECT, INSERT ON public.collection_assignment_history TO authenticator;
GRANT SELECT, INSERT, UPDATE ON public.collection_letter_types TO authenticator;
GRANT SELECT, INSERT ON public.collection_letter_assignments TO authenticator;
GRANT SELECT, INSERT, UPDATE ON public.collection_letter_sends TO authenticator;
GRANT SELECT, INSERT, UPDATE ON public.collection_chase_pauses TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_customer_logos TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_letterhead_settings TO authenticator;

-- Diagnostic (optional): confirm tables + RLS flags after running.
-- SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
-- FROM pg_class c
-- JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public' AND c.relname LIKE 'collection_%'
-- ORDER BY 1;
--
-- SELECT table_name, privilege_type
-- FROM information_schema.role_table_grants
-- WHERE grantee = 'authenticator' AND table_name LIKE 'collection_%'
-- ORDER BY 1, 2;
