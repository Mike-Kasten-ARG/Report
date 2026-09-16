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
