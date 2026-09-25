-- UC3 Lane A: tenant user type + assigned Inform salesman codes.
-- App-owned. Do NOT ALTER nte_*. Probe then CREATE IF NOT EXISTS (same pattern as tenant_product_access).
-- Canonical codes come from public.nte_invoice_h.slsman (read-only).

CREATE TABLE IF NOT EXISTS public.user_salesman_scope (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_type text NOT NULL CHECK (user_type IN ('tenant_admin', 'salesman')),
  slsman_codes text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_salesman_scope TO authenticator;
