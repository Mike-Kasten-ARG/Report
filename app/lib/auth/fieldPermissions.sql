-- Per-membership field grants. Missing row or missing key = role default.
-- Grantable field ids are application-defined (AskMike Service "viewCostMargin").
-- App code never CREATE TABLE; the database owner applies this file.

CREATE TABLE IF NOT EXISTS public.membership_field_permissions (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  allowed_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.membership_field_permissions TO authenticator;
