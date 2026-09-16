-- Mike's Report Builder: per-tenant AND per-user.
-- Templates are code starters (not rows). Saved copies belong to created_by.
-- shared=false (default): only the owner sees the row.
-- shared=true: other users in the same tenant may view/export (opt-in).
-- App role needs SELECT/INSERT/UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS public.mike_reports (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  created_by text NOT NULL,
  owner_username text,
  name text NOT NULL,
  doc jsonb NOT NULL DEFAULT '{}'::jsonb,
  shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mike_reports_tenant_owner_updated_idx
  ON public.mike_reports (tenant_id, created_by, updated_at DESC);

CREATE INDEX IF NOT EXISTS mike_reports_tenant_shared_updated_idx
  ON public.mike_reports (tenant_id, updated_at DESC)
  WHERE shared IS TRUE;

-- Per-report email schedule (owner-only). Layout is saved; each send reruns live APIs.
CREATE TABLE IF NOT EXISTS public.mike_report_schedules (
  report_id uuid PRIMARY KEY REFERENCES public.mike_reports(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  created_by text NOT NULL,
  recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
  days_of_week jsonb NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
  send_time text NOT NULL DEFAULT '07:00',
  tz_name text NOT NULL DEFAULT 'America/New_York',
  enabled boolean NOT NULL DEFAULT false,
  attach_pdf boolean NOT NULL DEFAULT true,
  attach_csv boolean NOT NULL DEFAULT false,
  last_sent_at timestamptz,
  last_sent_local_date text,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mike_report_send_log (
  id serial PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES public.mike_reports(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  sent_at timestamptz NOT NULL DEFAULT now(),
  local_date text,
  recipients jsonb,
  subject text,
  ok boolean NOT NULL DEFAULT false,
  error text,
  is_test boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS mike_report_schedules_enabled_idx
  ON public.mike_report_schedules (tenant_id, enabled);

-- Run this file as neondb_owner. Replace authenticator if DATABASE_URL uses a different role.
-- App probes information_schema / to_regclass and skips CREATE when tables already exist.
-- CREATE TABLE IF NOT EXISTS still requires CREATE on schema public — do not rely on it for normal use.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_reports TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_report_schedules TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_report_send_log TO authenticator;
GRANT USAGE, SELECT ON SEQUENCE public.mike_report_send_log_id_seq TO authenticator;
