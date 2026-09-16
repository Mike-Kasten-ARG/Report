-- Reference schema for Morning Brief storage.
-- Production Neon already has tenant_id on these tables; do not run this as a migration.
-- Custom Brief columns: apply app/lib/briefing/custom-brief.sql as the database owner.
-- Request paths probe those columns and fail soft; they never ALTER.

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
  custom_brief_enabled boolean NOT NULL DEFAULT false,
  custom_brief_prompt_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  custom_brief_user_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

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

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE ON public.morning_brief_settings TO authenticator;
GRANT SELECT, INSERT ON public.morning_brief_send_log TO authenticator;
GRANT USAGE, SELECT ON SEQUENCE public.morning_brief_send_log_id_seq TO authenticator;
