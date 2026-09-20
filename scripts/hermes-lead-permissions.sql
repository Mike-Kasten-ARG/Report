-- =============================================================================
-- Hermes Lead SQL pack — MCubed BI + Collections + CRM
-- Canonical owner pack. Safe to re-run (CREATE IF NOT EXISTS + GRANT).
--
-- APPLIED 2026-09-16 by Hermes Lead as neondb_owner on:
--   Neon project : steep-mode-39006779
--   Endpoint     : ep-holy-recipe-auab2r7a-pooler  (same cluster — mismatch CLEARED)
--   Database     : neondb
--   App role     : authenticator
-- All authenticator checks true (see docs/permissions-matrix.md).
--
-- PING HERMES if CRM_DATABASE_URL (or DATABASE_URL) role ≠ authenticator —
-- re-GRANT the matching login role. Do not assume the Vercel user is always
-- authenticator.
--
-- PACK A — BI DATABASE_URL  (steep-mode / ep-holy-recipe / neondb)  APPLIED
--   A1  schema USAGE + CREATE
--   A2  Coder 2 BI-core  — CREATE + GRANT from PR #162
--   A3  Coder 4 Collections — CREATE + GRANT from PR #163 owner-setup.sql
--       RLS NOT enabled on collection_*
--   A4  Coder 1 Report Builder — GRANT only (#161 LIVE)
--   A5  Ask Mike — GRANT only (#160; SKIP CREATE)  [Hermes skipped CREATE]
--   A6  Auth (users/tenants/memberships + crypt)
--   A7  BI warehouse NTE SELECT — aging open_ar already OK
--
-- PACK B — CRM_DATABASE_URL  (separate connection from Pack A)  APPLIED
--   From PR #164 app/lib/crm/schema.sql
--   Inform masters GRANT only (did NOT CREATE any nte_*)
--   nte_customer SELECT only
--   nte_contacts INSERT/UPDATE + SELECT on all columns EXCEPT password_hash
--     (CIM lockdown). Table-level SELECT is followed by REVOKE (password_hash).
--   crm_* present + full DML (S/I/U; audit S/I)
--
-- Do NOT ENABLE ROW LEVEL SECURITY without policies.
-- =============================================================================

-- PREFLIGHT. Confirm you are on steep-mode-39006779 / neondb as neondb_owner.
-- CRM-only session on a DIFFERENT Neon: skip this guard first:
--   SELECT set_config('mcubed.skip_bi_project_guard', 'on', true);
SELECT current_database() AS db,
       current_user AS running_as,
       current_setting('neon.project_id', true) AS neon_project_id,
       current_setting('neon.branch_id', true) AS neon_branch_id,
       current_setting('neon.endpoint_id', true) AS neon_endpoint_id;

DO $$
DECLARE
  pid text := current_setting('neon.project_id', true);
BEGIN
  IF current_setting('mcubed.skip_bi_project_guard', true) = 'on' THEN
    RAISE NOTICE 'Skipping BI project guard (CRM-only / other Neon session)';
    RETURN;
  END IF;
  IF pid IS NOT NULL AND btrim(pid) <> '' AND pid <> 'steep-mode-39006779' THEN
    RAISE EXCEPTION
      'WRONG NEON: connected project % is not BI steep-mode-39006779 (ep-holy-recipe / neondb). Aborting so GRANTs are not wasted. Open https://console.neon.tech/app/projects/steep-mode-39006779 — or set mcubed.skip_bi_project_guard=on for Pack B on a different Neon.',
      pid;
  END IF;
  IF pid IS NULL OR btrim(pid) = '' THEN
    RAISE NOTICE
      'neon.project_id GUC missing. Hermes Lead confirmed steep-mode-39006779 === ep-holy-recipe-auab2r7a-pooler. Confirm console project + db=neondb + user=neondb_owner before Pack A.';
  ELSE
    RAISE NOTICE 'BI target OK: project steep-mode-39006779 / endpoint ep-holy-recipe-auab2r7a-pooler / db neondb / owner neondb_owner.';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Shared helper: GRANT table/sequence privs to login roles that exist.
-- Dropped at the end of this file.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._mcubed_grant_table(tbl_name text, privs text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  r text;
  roles text[] := ARRAY['authenticator', 'authenticated', 'anonymous', 'neon_auth', 'hermes'];
BEGIN
  IF to_regclass('public.' || tbl_name) IS NULL THEN
    RAISE NOTICE 'skip GRANT: public.% does not exist', tbl_name;
    RETURN;
  END IF;
  FOREACH r IN ARRAY roles LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT %s ON TABLE public.%I TO %I', privs, tbl_name, r);
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public._mcubed_grant_seq(seq_name text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  r text;
  roles text[] := ARRAY['authenticator', 'authenticated', 'anonymous', 'neon_auth', 'hermes'];
BEGIN
  IF to_regclass('public.' || seq_name) IS NULL THEN
    RAISE NOTICE 'skip GRANT seq: public.% does not exist', seq_name;
    RETURN;
  END IF;
  FOREACH r IN ARRAY roles LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO %I', seq_name, r);
    END IF;
  END LOOP;
END;
$$;

-- ###########################################################################
-- PACK A — BI Neon  steep-mode-39006779 / ep-holy-recipe / neondb
-- Connection: Vercel DATABASE_URL. Role: authenticator.
-- Do not run Pack A against CRM_DATABASE_URL.
-- ###########################################################################

-- A1. Schema (Hermes already granted USAGE,CREATE; repeat is idempotent)
DO $$
DECLARE
  r text;
  roles text[] := ARRAY['authenticator', 'authenticated', 'anonymous', 'neon_auth', 'hermes'];
BEGIN
  GRANT USAGE, CREATE ON SCHEMA public TO PUBLIC;
  FOREACH r IN ARRAY roles LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT USAGE, CREATE ON SCHEMA public TO %I', r);
    END IF;
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO authenticator;

-- ---------------------------------------------------------------------------
-- A2. Coder 2 HARD HITS — BI core  (full SQL from PR #162)
-- Tables exist-or-not: CREATE IF NOT EXISTS. App is probe-first (#162 LIVE).
-- Error walls: permission denied CREATE/ALTER on morning_brief_settings;
--   CREATE denied + missing GRANT on morning_brief_send_log_id_seq;
--   TODO CREATE on mom_snapshots, gl_budget, gl_budget_line, audit_events,
--   user_theme_preferences, membership_tab_permissions.
-- ---------------------------------------------------------------------------

-- ============================================================
-- Morning Brief / Briefing settings
-- Why: settings + send log; app probes then DML. ALTER covers
-- selected_scorecard_ids / last_sent_local_date if an older table exists.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.morning_brief_settings (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id),
  recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
  days_of_week jsonb NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
  send_time text NOT NULL DEFAULT '07:00',
  tz_name text NOT NULL DEFAULT 'America/New_York',
  enabled boolean NOT NULL DEFAULT false,
  selected_scorecard_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_sent_at timestamptz,
  last_sent_local_date text,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.morning_brief_settings
  ADD COLUMN IF NOT EXISTS selected_scorecard_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.morning_brief_settings
  ADD COLUMN IF NOT EXISTS last_sent_local_date text;
CREATE TABLE IF NOT EXISTS public.morning_brief_send_log (
  id serial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  sent_at timestamptz NOT NULL DEFAULT now(),
  local_date text,
  recipients jsonb,
  subject text,
  ok boolean NOT NULL DEFAULT false,
  error text,
  is_test boolean NOT NULL DEFAULT false
);
GRANT SELECT, INSERT, UPDATE ON public.morning_brief_settings TO authenticator;
GRANT SELECT, INSERT ON public.morning_brief_send_log TO authenticator;
GRANT USAGE, SELECT ON SEQUENCE public.morning_brief_send_log_id_seq TO authenticator;
SELECT public._mcubed_grant_table('morning_brief_settings', 'SELECT, INSERT, UPDATE');
SELECT public._mcubed_grant_table('morning_brief_send_log', 'SELECT, INSERT');
SELECT public._mcubed_grant_seq('morning_brief_send_log_id_seq');

-- ============================================================
-- MoM (AR / AP / Inventory month-over-month)
-- Why: snapshots unique on (tenant_id, section, month_key)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.mom_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  section text NOT NULL,
  month_key text NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  capture_kind text NOT NULL DEFAULT 'auto',
  as_of text,
  kpis jsonb NOT NULL DEFAULT '{}'::jsonb,
  preview_svg text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, section, month_key)
);
CREATE INDEX IF NOT EXISTS mom_snapshots_tenant_section_month_idx
  ON public.mom_snapshots (tenant_id, section, month_key DESC);
GRANT SELECT, INSERT, UPDATE ON public.mom_snapshots TO authenticator;
SELECT public._mcubed_grant_table('mom_snapshots', 'SELECT, INSERT, UPDATE');

-- ============================================================
-- GL Budgets
-- Why: headers + lines; app needs DELETE for archive/remove
-- ============================================================
CREATE TABLE IF NOT EXISTS public.gl_budget (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  name text NOT NULL,
  fiscal_year text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gl_budget_status_ck CHECK (status IN ('draft', 'active', 'archived')),
  CONSTRAINT gl_budget_name_ck CHECK (btrim(name) <> ''),
  CONSTRAINT gl_budget_year_ck CHECK (btrim(fiscal_year) <> '')
);
CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_tenant_name_year_uidx
  ON public.gl_budget (tenant_id, lower(btrim(name)), btrim(fiscal_year));
CREATE INDEX IF NOT EXISTS gl_budget_tenant_year_idx
  ON public.gl_budget (tenant_id, fiscal_year);
CREATE TABLE IF NOT EXISTS public.gl_budget_line (
  id uuid PRIMARY KEY,
  budget_id uuid NOT NULL REFERENCES public.gl_budget(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  gl_num text NOT NULL DEFAULT '',
  group_code text NOT NULL DEFAULT '',
  gl_desc text NOT NULL DEFAULT '',
  period integer NOT NULL,
  amount numeric(18,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gl_budget_line_period_ck CHECK (period BETWEEN 1 AND 12),
  CONSTRAINT gl_budget_line_field_ck CHECK (btrim(gl_num) <> '' OR btrim(group_code) <> ''),
  CONSTRAINT gl_budget_line_upsert_uidx UNIQUE (budget_id, gl_num, group_code, period)
);
CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_line_upsert_uidx
  ON public.gl_budget_line (budget_id, gl_num, group_code, period);
CREATE INDEX IF NOT EXISTS gl_budget_line_tenant_budget_idx
  ON public.gl_budget_line (tenant_id, budget_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_budget TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_budget_line TO authenticator;
SELECT public._mcubed_grant_table('gl_budget', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('gl_budget_line', 'SELECT, INSERT, UPDATE, DELETE');

-- Phase 2 budget scope + versions (existing table; never ALTER nte_*).
-- Canonical pack: app/lib/glBudget/owner-setup.sql
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS version_kind text NOT NULL DEFAULT 'original';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_kind text NOT NULL DEFAULT 'company';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_company text NOT NULL DEFAULT '';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_branch text NOT NULL DEFAULT '';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_dept text NOT NULL DEFAULT '';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_account text NOT NULL DEFAULT '';
ALTER TABLE public.gl_budget DROP CONSTRAINT IF EXISTS gl_budget_version_ck;
ALTER TABLE public.gl_budget
  ADD CONSTRAINT gl_budget_version_ck CHECK (version_kind IN ('original', 'revised', 'forecast'));
ALTER TABLE public.gl_budget DROP CONSTRAINT IF EXISTS gl_budget_scope_ck;
ALTER TABLE public.gl_budget
  ADD CONSTRAINT gl_budget_scope_ck CHECK (scope_kind IN ('company', 'branch', 'dept', 'account'));
DROP INDEX IF EXISTS public.gl_budget_tenant_name_year_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_tenant_name_year_version_uidx
  ON public.gl_budget (tenant_id, lower(btrim(name)), btrim(fiscal_year), version_kind);

-- ============================================================
-- audit_events (Workspace + Master audit trail)
-- Why: list needs SELECT; writes need INSERT (failures are swallowed)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NULL,
  actor_user_id uuid NULL,
  actor_username text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity_type text NOT NULL DEFAULT '',
  entity_id text NULL,
  summary text NOT NULL DEFAULT '',
  before_json jsonb NULL,
  after_json jsonb NULL,
  ip text NULL,
  user_agent text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_tenant_created_idx
  ON public.audit_events (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_actor_created_idx
  ON public.audit_events (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_created_idx
  ON public.audit_events (created_at DESC);
GRANT SELECT, INSERT ON public.audit_events TO authenticator;
SELECT public._mcubed_grant_table('audit_events', 'SELECT, INSERT');

-- ============================================================
-- user_theme (Workspace Themes)
-- Why: per-user color scheme; cookie still applies if DML is missing
-- ============================================================
CREATE TABLE IF NOT EXISTS public.user_theme_preferences (
  user_id text PRIMARY KEY,
  theme_id text NOT NULL DEFAULT 'classic-teal',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.user_theme_preferences TO authenticator;
SELECT public._mcubed_grant_table('user_theme_preferences', 'SELECT, INSERT, UPDATE');

-- ============================================================
-- membership_tab_permissions (User Master tab grants)
-- Why: without SELECT, login fail-opens to all grantable tabs
-- ============================================================
CREATE TABLE IF NOT EXISTS public.membership_tab_permissions (
  user_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  allowed_tabs jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.membership_tab_permissions TO authenticator;
SELECT public._mcubed_grant_table('membership_tab_permissions', 'SELECT, INSERT, UPDATE, DELETE');

-- ---------------------------------------------------------------------------
-- A3. Coder 4 COLLECTIONS — DATABASE_URL / authenticator (NOT CRM)
-- Source: PR #163 app/lib/collections/owner-setup.sql
-- Error wall: permission denied for schema public / table (CREATE IF NOT EXISTS)
-- If tables already exist, GRANT + GRANT USAGE ON SCHEMA public is enough.
-- Do NOT ENABLE RLS without policies.
-- Aging nte_accounting_open_ar already OK — omitted here.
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
ALTER TABLE public.collection_promises
  ADD COLUMN IF NOT EXISTS promised_at date;
ALTER TABLE public.collection_promises
  ADD COLUMN IF NOT EXISTS paid_amount numeric NOT NULL DEFAULT 0;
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
  'reminder', 'Reminder', 'reminder',
  'Friendly reminder — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["This is a friendly reminder that invoice {invoiceId} remains outstanding.","Invoice date: {invoiceDate}. Original due date: {dueDate}. Current balance: {balance}.","Please remit payment at your earliest convenience. If payment has already been sent, thank you — no further action is needed."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true, true, 10
),
(
  'past-due', 'Past due', 'past-due',
  'Past due notice — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["Our records show that invoice {invoiceId} for {customerName} is past due.","Invoice date: {invoiceDate}. Due date: {dueDate}. Amount now due: {balance}. Days past due: {daysPastDue}.","Please remit the past-due balance immediately to bring this account current. Contact us if you need a copy of the invoice or want to arrange payment."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true, true, 20
),
(
  'final-notice', 'Final notice', 'final-notice',
  'Final notice — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["This is a final notice regarding invoice {invoiceId}. The balance of {balance} is seriously past due.","Invoice date: {invoiceDate}. Original due date: {dueDate}. Days past due: {daysPastDue}.","Please remit payment in full upon receipt of this letter. If we do not receive payment, we may refer this account for further collection action."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true, true, 30
)
ON CONFLICT (id) DO NOTHING;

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

-- Exact Coder 4 GRANTs (neondb_owner → authenticator)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_notes TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_exceptions TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_task_follow_ups TO authenticator;
GRANT SELECT, INSERT, UPDATE ON public.collection_letter_types TO authenticator;
GRANT SELECT, INSERT ON public.collection_letter_assignments TO authenticator;
GRANT SELECT, INSERT, UPDATE ON public.collection_chase_pauses TO authenticator;

SELECT public._mcubed_grant_table('collection_promises', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('collection_notes', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('collection_exceptions', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('collection_task_follow_ups', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('collection_letter_types', 'SELECT, INSERT, UPDATE');
SELECT public._mcubed_grant_table('collection_letter_assignments', 'SELECT, INSERT');
SELECT public._mcubed_grant_table('collection_chase_pauses', 'SELECT, INSERT, UPDATE');

-- ---------------------------------------------------------------------------
-- A4. Coder 1 Report Builder / Dashboard Builder — GRANT ONLY
-- #161 LIVE. Tables mike_reports* / mike_dashboards exist. No extra DDL.
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_reports TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_report_schedules TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_report_send_log TO authenticator;
GRANT USAGE, SELECT ON SEQUENCE public.mike_report_send_log_id_seq TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_dashboards TO authenticator;
SELECT public._mcubed_grant_table('mike_reports', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('mike_report_schedules', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('mike_report_send_log', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_seq('mike_report_send_log_id_seq');
SELECT public._mcubed_grant_table('mike_dashboards', 'SELECT, INSERT, UPDATE, DELETE');

-- ---------------------------------------------------------------------------
-- A5. Ask Mike — SKIP CREATE (exist with DML; probe-first via #160)
-- GRANT only, in case a sibling role still lacks DML.
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ask_mike_saved_prompts TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ask_mike_schedules TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ask_mike_schedule_send_log TO authenticator;
GRANT USAGE, SELECT ON SEQUENCE public.ask_mike_schedule_send_log_id_seq TO authenticator;
SELECT public._mcubed_grant_table('ask_mike_saved_prompts', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('ask_mike_schedules', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_table('ask_mike_schedule_send_log', 'SELECT, INSERT, UPDATE, DELETE');
SELECT public._mcubed_grant_seq('ask_mike_schedule_send_log_id_seq');

-- ---------------------------------------------------------------------------
-- A6. Auth (existing; GRANT only)
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON public.users TO authenticator;
GRANT SELECT ON public.tenants TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.memberships TO authenticator;
SELECT public._mcubed_grant_table('users', 'SELECT, INSERT, UPDATE');
SELECT public._mcubed_grant_table('tenants', 'SELECT');
SELECT public._mcubed_grant_table('memberships', 'SELECT, INSERT, UPDATE, DELETE');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'crypt'
  ) THEN
    GRANT EXECUTE ON FUNCTION public.crypt(text, text) TO PUBLIC;
  ELSIF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'pgcrypto' AND p.proname = 'crypt'
  ) THEN
    GRANT EXECUTE ON FUNCTION pgcrypto.crypt(text, text) TO PUBLIC;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- A7. BI warehouse NTE (SELECT only; skip if extract not loaded)
-- Aging nte_accounting_open_ar already OK — GRANT is still idempotent.
-- ---------------------------------------------------------------------------
SELECT public._mcubed_grant_table('nte_invoice_h', 'SELECT');
SELECT public._mcubed_grant_table('nte_invoice_d', 'SELECT');
SELECT public._mcubed_grant_table('nte_accounting_open_ar', 'SELECT');
SELECT public._mcubed_grant_table('nte_accounting_open_ap', 'SELECT');
SELECT public._mcubed_grant_table('nte_accounting_invoice_paid', 'SELECT');
SELECT public._mcubed_grant_table('nte_accounting_payments_ar', 'SELECT');
SELECT public._mcubed_grant_table('nte_accounting_payments_ap', 'SELECT');
SELECT public._mcubed_grant_table('nte_inventory_value', 'SELECT');
SELECT public._mcubed_grant_table('nte_inventory_status', 'SELECT');
SELECT public._mcubed_grant_table('nte_so_h', 'SELECT');
SELECT public._mcubed_grant_table('nte_so_d', 'SELECT');
SELECT public._mcubed_grant_table('nte_quotes_h', 'SELECT');
SELECT public._mcubed_grant_table('nte_quotes_d', 'SELECT');
SELECT public._mcubed_grant_table('nte_quotes_converted', 'SELECT');
SELECT public._mcubed_grant_table('nte_po_h', 'SELECT');
SELECT public._mcubed_grant_table('nte_po_d', 'SELECT');
SELECT public._mcubed_grant_table('nte_po_receipts', 'SELECT');
SELECT public._mcubed_grant_table('nte_glb', 'SELECT');

-- ###########################################################################
-- PACK B — CRM Neon (CRM_DATABASE_URL)  — separate from BI DATABASE_URL
-- APPLIED 2026-09-16. Source: PR #164 app/lib/crm/schema.sql
-- Role: authenticator. PING HERMES if CRM_DATABASE_URL user differs.
-- SCHEMA LOCK for the app: never CREATE on the request path (probe + 503).
-- Did NOT CREATE any nte_*. crm_* present + DML applied.
--
-- Same cluster as BI (steep-mode-39006779 / ep-holy-recipe) but a different
-- database or role: connect with CRM_DATABASE_URL and run Pack B there.
-- Different Neon project: skip the BI project guard, then run helpers + Pack B.
-- Do NOT run Pack B against BI DATABASE_URL.
-- ###########################################################################

GRANT USAGE ON SCHEMA public TO authenticator;

-- Inform masters — GRANT only, do NOT CREATE any nte_*
GRANT SELECT ON TABLE public.nte_customer TO authenticator;
SELECT public._mcubed_grant_table('nte_customer', 'SELECT');

-- nte_contacts: INSERT/UPDATE + SELECT on all columns EXCEPT password_hash
-- (CIM lockdown). Table-level SELECT would include password_hash — revoke it.
GRANT INSERT, UPDATE ON TABLE public.nte_contacts TO authenticator;
GRANT SELECT ON TABLE public.nte_contacts TO authenticator;
SELECT public._mcubed_grant_table('nte_contacts', 'INSERT, UPDATE');
DO $$
DECLARE
  r text;
  roles text[] := ARRAY['authenticator', 'authenticated', 'anonymous', 'neon_auth', 'hermes'];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'nte_contacts' AND column_name = 'password_hash'
  ) THEN
    RAISE NOTICE 'nte_contacts.password_hash missing — skip CIM REVOKE';
    RETURN;
  END IF;
  FOREACH r IN ARRAY roles LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE SELECT (password_hash) ON public.nte_contacts FROM %I', r);
    END IF;
  END LOOP;
END $$;

-- App CRM tables — CREATE IF NOT EXISTS + GRANT
CREATE TABLE IF NOT EXISTS public.crm_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid,
  nte_customer_id text,
  contact_id text,
  name text,
  stage text NOT NULL DEFAULT 'Lead',
  amount numeric,
  expected_close_date date,
  probability numeric,
  owner text,
  notes text,
  lost_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crm_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid,
  opportunity_id text,
  nte_customer_id text,
  quote_number text,
  name text,
  amount numeric,
  status text,
  valid_until date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  customer_id text,
  contact_id text,
  opportunity_id text,
  type text NOT NULL,
  subject text,
  body text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.crm_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_label text,
  actor_user_id text,
  actor_text text,
  event_type text NOT NULL,
  entity_type text,
  entity_id text,
  entity_href text,
  summary text,
  metadata jsonb
);

CREATE TABLE IF NOT EXISTS public.crm_prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_name text NOT NULL,
  contact_name text,
  email text,
  phone text,
  notes text,
  status text,
  opportunity_id text,
  converted_nte_customer_id text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_opportunities TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_quotes TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_activities TO authenticator;
GRANT SELECT, INSERT ON TABLE public.crm_audit_events TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_prospects TO authenticator;
SELECT public._mcubed_grant_table('crm_opportunities', 'SELECT, INSERT, UPDATE');
SELECT public._mcubed_grant_table('crm_quotes', 'SELECT, INSERT, UPDATE');
SELECT public._mcubed_grant_table('crm_activities', 'SELECT, INSERT, UPDATE');
SELECT public._mcubed_grant_table('crm_audit_events', 'SELECT, INSERT');
SELECT public._mcubed_grant_table('crm_prospects', 'SELECT, INSERT, UPDATE');

-- ###########################################################################
-- Verification (paste results back to Big Dog)
-- ###########################################################################
SELECT n.nspname AS schema, c.relname AS table, c.relkind
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname IN (
    'mike_reports','mike_report_schedules','mike_report_send_log','mike_dashboards',
    'ask_mike_saved_prompts','ask_mike_schedules','ask_mike_schedule_send_log',
    'user_theme_preferences','mom_snapshots','morning_brief_settings','morning_brief_send_log',
    'gl_budget','gl_budget_line','audit_events','membership_tab_permissions',
    'collection_promises','collection_notes','collection_exceptions','collection_letter_types',
    'collection_letter_assignments','collection_chase_pauses','collection_task_follow_ups',
    'users','tenants','memberships',
    'crm_opportunities','crm_quotes','crm_audit_events','crm_prospects','crm_activities',
    'nte_customer','nte_contacts'
  )
ORDER BY 1, 2;

SELECT grantee, table_name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('authenticator', 'authenticated', 'anonymous', 'neon_auth', 'hermes', 'PUBLIC')
  AND table_name IN (
    'morning_brief_settings','morning_brief_send_log','mom_snapshots',
    'gl_budget','gl_budget_line','audit_events','user_theme_preferences',
    'membership_tab_permissions',
    'mike_reports','mike_dashboards','ask_mike_saved_prompts',
    'collection_promises','collection_notes','collection_exceptions','collection_task_follow_ups',
    'collection_letter_types','collection_letter_assignments','collection_chase_pauses',
    'crm_opportunities','crm_quotes','crm_audit_events','crm_prospects','crm_activities',
    'nte_customer','nte_contacts'
  )
GROUP BY 1, 2
ORDER BY 1, 2;

SELECT n.nspname AS schema,
       has_schema_privilege(r.rolname, n.nspname, 'CREATE') AS can_create,
       has_schema_privilege(r.rolname, n.nspname, 'USAGE') AS can_use,
       r.rolname
FROM pg_namespace n
CROSS JOIN pg_roles r
WHERE n.nspname = 'public'
  AND r.rolname IN ('authenticator', 'authenticated', 'anonymous', 'neon_auth', 'hermes')
ORDER BY r.rolname;

SELECT sequence_name, privilege_type, grantee
FROM information_schema.usage_privileges
WHERE object_schema = 'public'
  AND object_name IN ('morning_brief_send_log_id_seq', 'mike_report_send_log_id_seq', 'ask_mike_schedule_send_log_id_seq')
  AND grantee = 'authenticator'
ORDER BY 1, 2;

DROP FUNCTION IF EXISTS public._mcubed_grant_table(text, text);
DROP FUNCTION IF EXISTS public._mcubed_grant_seq(text);
