-- Hermes / database-owner SQL for GL budget scope + versions.
-- Run as the table owner on BI DATABASE_URL. Do NOT run as authenticator.
-- Never ALTER nte_*. App request paths probe these columns and do not ADD COLUMN.
--
-- Phase 2 (Coder 3): version_kind + scope_* on existing public.gl_budget.
-- No new table. Coder 1 import and Coder 5 packages read the same columns.
-- Unique family is (tenant, name, fiscal_year, version_kind) so Original /
-- Revised / Forecast can share a name + year + scope.

ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS version_kind text NOT NULL DEFAULT 'original';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_kind text NOT NULL DEFAULT 'company';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_company text NOT NULL DEFAULT '';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_branch text NOT NULL DEFAULT '';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_dept text NOT NULL DEFAULT '';
ALTER TABLE public.gl_budget
  ADD COLUMN IF NOT EXISTS scope_account text NOT NULL DEFAULT '';

ALTER TABLE public.gl_budget DROP CONSTRAINT IF EXISTS gl_budget_version_ck;
ALTER TABLE public.gl_budget
  ADD CONSTRAINT gl_budget_version_ck CHECK (version_kind IN ('original', 'revised', 'forecast'));

ALTER TABLE public.gl_budget DROP CONSTRAINT IF EXISTS gl_budget_scope_ck;
ALTER TABLE public.gl_budget
  ADD CONSTRAINT gl_budget_scope_ck CHECK (scope_kind IN ('company', 'branch', 'dept', 'account'));

DROP INDEX IF EXISTS public.gl_budget_tenant_name_year_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_tenant_name_year_version_uidx
  ON public.gl_budget (tenant_id, lower(btrim(name)), btrim(fiscal_year), version_kind);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_budget TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_budget_line TO authenticator;
