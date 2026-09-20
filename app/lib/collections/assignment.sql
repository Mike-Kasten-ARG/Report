-- Collector ownership overlay for Ask Mike Collections.
-- Run as the Neon owner (neondb_owner) on DATABASE_URL. Do NOT run against CRM_DATABASE_URL.
-- Never ALTER NTE_*. Probe-then-CREATE in the app; this pack is the owner GRANT source.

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

CREATE INDEX IF NOT EXISTS collection_assignment_history_tenant_assigned_idx
  ON public.collection_assignment_history (tenant_id, assigned_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_assignments TO authenticator;
GRANT SELECT, INSERT ON public.collection_assignment_history TO authenticator;
