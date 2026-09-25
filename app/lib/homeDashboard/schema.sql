-- Per-user, per-tenant custom dashboard home screen.
-- Owner-only DDL. B2B Bot applies this as neondb_owner on BI DATABASE_URL.
-- Idempotent. The DATABASE_URL role must NOT CREATE this table at runtime.
-- Additive. Never ALTER mike_dashboards, warehouse extracts, users, or roles.
-- One row per (tenant_id, user_id). Setting a new dashboard replaces the old one.

CREATE TABLE IF NOT EXISTS public.user_home_dashboards (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id text NOT NULL,
  dashboard_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS user_home_dashboards_dashboard_idx
  ON public.user_home_dashboards (tenant_id, dashboard_id);

-- Replace <DATABASE_URL_ROLE> with the login role in Vercel DATABASE_URL
-- before running. Do not assume authenticator.
GRANT USAGE ON SCHEMA public TO <DATABASE_URL_ROLE>;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_home_dashboards TO <DATABASE_URL_ROLE>;
