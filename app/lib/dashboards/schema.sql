-- Mike's Builder → Dashboard Builder: per-tenant, user- or tenant-scoped.
-- scope='user' (default): only the owner in this tenant sees the row.
-- scope='tenant': every user in the same tenant may view and edit.
-- tenant_id is always the session tenant. Never accept tenant_id from the client.
-- App role needs SELECT/INSERT/UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS public.mike_dashboards (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  created_by text NOT NULL,
  owner_username text,
  name text NOT NULL,
  layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  scope text NOT NULL DEFAULT 'user',
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mike_dashboards_scope_chk CHECK (scope IN ('user', 'tenant'))
);

CREATE INDEX IF NOT EXISTS mike_dashboards_tenant_owner_updated_idx
  ON public.mike_dashboards (tenant_id, created_by, updated_at DESC);

CREATE INDEX IF NOT EXISTS mike_dashboards_tenant_scope_updated_idx
  ON public.mike_dashboards (tenant_id, scope, pinned DESC, updated_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
-- App probes information_schema / to_regclass and skips CREATE when the table already exists.
-- CREATE TABLE IF NOT EXISTS still requires CREATE on schema public — do not rely on it for normal use.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_dashboards TO authenticator;
