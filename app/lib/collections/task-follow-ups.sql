-- Collections Task List follow-up dates (calendar + create-task + PTP due dates).
-- Run as the Neon owner (neondb_owner) on the DATABASE_URL database, then GRANT
-- SELECT/INSERT/UPDATE/DELETE to the app role (authenticator unless DATABASE_URL differs).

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

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_task_follow_ups TO authenticator;
