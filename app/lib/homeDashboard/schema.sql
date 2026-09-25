-- Per-user, per-tenant custom dashboard home screen.
-- Additive. Never ALTER mike_dashboards, warehouse extracts, users, or roles.
-- One row per (tenant_id, user_id). Setting a new dashboard replaces the old one.
-- App role needs SELECT/INSERT/UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS public.user_home_dashboards (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id text NOT NULL,
  dashboard_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS user_home_dashboards_dashboard_idx
  ON public.user_home_dashboards (tenant_id, dashboard_id);

-- Replace authenticator with the role in DATABASE_URL if different.
-- App probes to_regclass / information_schema and skips CREATE when the table already exists.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_home_dashboards TO authenticator;
