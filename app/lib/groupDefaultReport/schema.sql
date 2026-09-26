-- Per-user, per-tenant default report for each BI nav group (Invoice, GL, …).
-- Owner-only DDL. Apply as neondb_owner on BI DATABASE_URL.
-- Idempotent. The DATABASE_URL / authenticator role must NOT CREATE this table
-- at runtime: authenticator cannot add foreign keys to public.users / public.tenants,
-- so a lazy CREATE with those constraints fails. This DDL therefore has no FKs.
-- Additive. Never ALTER NTE_* / warehouse extracts, users, or roles.
-- One row per (user_id, tenant_id, group_key). Setting a new report replaces the old one.

CREATE TABLE IF NOT EXISTS public.user_group_default_report (
  user_id text NOT NULL,
  tenant_id uuid NOT NULL,
  group_key text NOT NULL,
  report_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id, group_key)
);

CREATE INDEX IF NOT EXISTS user_group_default_report_tenant_group_idx
  ON public.user_group_default_report (tenant_id, group_key);

GRANT USAGE ON SCHEMA public TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_group_default_report TO authenticator;
