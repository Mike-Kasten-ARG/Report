-- Hermes / database-owner SQL for GL statement layouts.
-- Run as the table owner. Do NOT run as authenticator.
-- Never ALTER nte_*. Probe-before-CREATE is on the app request path;
-- this pack is the owner-only constraint expansion for cash-flow kinds.
--
-- Coder 1 / Coder 2: no new nte_* columns and no new fact tables.
-- Definition (row order, sections, hidden) is jsonb on mapping.definition.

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

ALTER TABLE public.gl_statement_layout DROP CONSTRAINT IF EXISTS gl_statement_layout_kind_ck;
ALTER TABLE public.gl_statement_layout
  ADD CONSTRAINT gl_statement_layout_kind_ck CHECK (kind IN ('pl', 'bs', 'cf'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_statement_layout TO authenticator;
