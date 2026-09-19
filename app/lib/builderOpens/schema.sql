-- Mike's Builder last-opened: per-tenant AND per-user.
-- Additive. Never ALTER mike_dashboards / mike_reports / warehouse extracts.
-- App role needs SELECT/INSERT/UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS public.mike_builder_opens (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id text NOT NULL,
  item_kind text NOT NULL,
  item_id uuid NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id, item_kind, item_id),
  CONSTRAINT mike_builder_opens_kind_chk CHECK (item_kind IN ('dashboard', 'report'))
);

CREATE INDEX IF NOT EXISTS mike_builder_opens_owner_recent_idx
  ON public.mike_builder_opens (tenant_id, user_id, item_kind, opened_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mike_builder_opens TO authenticator;
