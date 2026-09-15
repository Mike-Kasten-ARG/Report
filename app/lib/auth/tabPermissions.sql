-- Per-membership main-tab grants. Missing row = all current grantable tabs.
-- Grantable ids live in app/lib/nav/tabs.ts and match live sidebar section ids.

CREATE TABLE IF NOT EXISTS public.membership_tab_permissions (
  user_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  allowed_tabs jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.membership_tab_permissions TO authenticator;
