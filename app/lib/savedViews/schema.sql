-- Cross-device DataTable saved views: per-tenant AND per-user.
-- Additive. Never ALTER warehouse extracts / mike_dashboards / mike_reports.
-- view_id is the DataTable viewId (localStorage key suffix), not a dashboard UUID.
-- App role needs SELECT/INSERT/UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS public.mike_table_views (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id text NOT NULL,
  view_id text NOT NULL,
  name text NOT NULL,
  hidden_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_key text,
  sort_dir text NOT NULL DEFAULT 'asc',
  page_size integer NOT NULL DEFAULT 20,
  q text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mike_table_views_sort_dir_chk CHECK (sort_dir IN ('asc', 'desc'))
);

CREATE UNIQUE INDEX IF NOT EXISTS mike_table_views_owner_view_name_idx
  ON public.mike_table_views (tenant_id, user_id, view_id, lower(name));

CREATE INDEX IF NOT EXISTS mike_table_views_owner_view_updated_idx
  ON public.mike_table_views (tenant_id, user_id, view_id, updated_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_table_views TO authenticator;
