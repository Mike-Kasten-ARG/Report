-- MoM snapshots v1: per-tenant, per-section (AR / AP / Inventory), per-month.
-- Run as the Neon owner, then GRANT SELECT/INSERT/UPDATE to the app role.
-- Unique (tenant_id, section, month_key) — one freeze per month; no overwrite.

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

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE ON public.mom_snapshots TO authenticator;
