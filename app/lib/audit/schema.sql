-- Run as the Neon owner (neondb_owner), then grant the app role.
-- Master-visible audit trail: who did what, when (settings, users, imports, exports).
-- Retention: keep ~90 days for operational review; this is not a SIEM. Prune older rows in ops.

CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NULL,
  actor_user_id uuid NULL,
  actor_username text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity_type text NOT NULL DEFAULT '',
  entity_id text NULL,
  summary text NOT NULL DEFAULT '',
  before_json jsonb NULL,
  after_json jsonb NULL,
  ip text NULL,
  user_agent text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_events_tenant_created_idx
  ON public.audit_events (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_actor_created_idx
  ON public.audit_events (actor_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_created_idx
  ON public.audit_events (created_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT ON public.audit_events TO authenticator;
