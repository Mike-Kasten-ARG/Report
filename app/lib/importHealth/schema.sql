-- Import health snapshots: per-tenant row counts for Inform extract deltas.
-- App-owned. Probe then CREATE IF NOT EXISTS on DATABASE_URL.
-- HARD RULE: never ALTER / ADD COLUMN on nte_* warehouse tables.

CREATE TABLE IF NOT EXISTS public.import_health_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_tag text NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS import_health_snapshots_tag_captured_idx
  ON public.import_health_snapshots (company_tag, captured_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT ON public.import_health_snapshots TO authenticator;
