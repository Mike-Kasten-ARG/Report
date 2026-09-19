-- Customer-saved P&L / balance-sheet / cash-flow layouts. App-owned. Never ALTER nte_*.
-- nte_glb.tenant_id stays company_tag text; this table uses tenants.id uuid.
-- Layout row order / sections / show-hide live in mapping.definition jsonb.
-- No new GL columns. Coder 1 / Coder 2: do not invent statement fact columns.

CREATE TABLE IF NOT EXISTS public.gl_statement_layout (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  kind text NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  mapping jsonb NOT NULL DEFAULT '{"groups":{},"accounts":{}}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gl_statement_layout_kind_ck CHECK (kind IN ('pl', 'bs', 'cf')),
  CONSTRAINT gl_statement_layout_name_ck CHECK (btrim(name) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS gl_statement_layout_tenant_kind_active_uidx
  ON public.gl_statement_layout (tenant_id, kind)
  WHERE is_active;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_statement_layout TO authenticator;
