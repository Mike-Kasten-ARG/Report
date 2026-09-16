-- Ask Mike email schedules: per-user AND tenant-scoped.
-- Each row points at one saved prompt. Cron reruns that prompt against live tenant data.
-- App role needs SELECT/INSERT/UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS public.ask_mike_schedules (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id text NOT NULL,
  saved_prompt_id uuid NOT NULL REFERENCES public.ask_mike_saved_prompts(id) ON DELETE CASCADE,
  cadence text NOT NULL DEFAULT 'weekdays',
  send_time text NOT NULL DEFAULT '07:00',
  tz_name text NOT NULL DEFAULT 'America/New_York',
  enabled boolean NOT NULL DEFAULT true,
  owner_email text NOT NULL DEFAULT '',
  extra_recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_sent_at timestamptz,
  last_sent_local_date text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ask_mike_schedules_enabled_idx
  ON public.ask_mike_schedules (tenant_id, enabled);

CREATE INDEX IF NOT EXISTS ask_mike_schedules_owner_idx
  ON public.ask_mike_schedules (tenant_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.ask_mike_schedule_send_log (
  id serial PRIMARY KEY,
  schedule_id uuid NOT NULL REFERENCES public.ask_mike_schedules(id) ON DELETE CASCADE,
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
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ask_mike_schedules TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ask_mike_schedule_send_log TO authenticator;
GRANT USAGE, SELECT ON SEQUENCE public.ask_mike_schedule_send_log_id_seq TO authenticator;
