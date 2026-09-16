-- Tenant-scoped Mike's Report Builder documents.
-- App role needs SELECT/INSERT/UPDATE/DELETE. Created automatically when permitted.

CREATE TABLE IF NOT EXISTS public.mike_reports (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  name text NOT NULL,
  doc jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mike_reports_tenant_updated_idx
  ON public.mike_reports (tenant_id, updated_at DESC);
