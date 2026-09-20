-- GL Budgets (GL Dash only).
-- App-owned tables: tenant_id is tenants.id (uuid), same as morning_brief_* / memberships.
-- nte_glb.tenant_id stays company_tag text; actuals are joined with the session company tag.
-- Line field keys match /api/gl and nte_glb: gl_num, "group" (group_code), fiscal_year, period 1-12, amount.
-- Phase 2 scope/versions live on gl_budget (no new table). LIVE ALTERs: owner-setup.sql.

CREATE TABLE IF NOT EXISTS public.gl_budget (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  name text NOT NULL,
  fiscal_year text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  version_kind text NOT NULL DEFAULT 'original',
  scope_kind text NOT NULL DEFAULT 'company',
  scope_company text NOT NULL DEFAULT '',
  scope_branch text NOT NULL DEFAULT '',
  scope_dept text NOT NULL DEFAULT '',
  scope_account text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gl_budget_status_ck CHECK (status IN ('draft', 'active', 'archived')),
  CONSTRAINT gl_budget_version_ck CHECK (version_kind IN ('original', 'revised', 'forecast')),
  CONSTRAINT gl_budget_scope_ck CHECK (scope_kind IN ('company', 'branch', 'dept', 'account')),
  CONSTRAINT gl_budget_name_ck CHECK (btrim(name) <> ''),
  CONSTRAINT gl_budget_year_ck CHECK (btrim(fiscal_year) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_tenant_name_year_version_uidx
  ON public.gl_budget (tenant_id, lower(btrim(name)), btrim(fiscal_year), version_kind);

CREATE INDEX IF NOT EXISTS gl_budget_tenant_year_idx
  ON public.gl_budget (tenant_id, fiscal_year);

CREATE TABLE IF NOT EXISTS public.gl_budget_line (
  id uuid PRIMARY KEY,
  budget_id uuid NOT NULL REFERENCES public.gl_budget(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  gl_num text NOT NULL DEFAULT '',
  group_code text NOT NULL DEFAULT '',
  gl_desc text NOT NULL DEFAULT '',
  period integer NOT NULL,
  amount numeric(18,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gl_budget_line_period_ck CHECK (period BETWEEN 1 AND 12),
  CONSTRAINT gl_budget_line_field_ck CHECK (btrim(gl_num) <> '' OR btrim(group_code) <> ''),
  CONSTRAINT gl_budget_line_upsert_uidx UNIQUE (budget_id, gl_num, group_code, period)
);

CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_line_upsert_uidx
  ON public.gl_budget_line (budget_id, gl_num, group_code, period);

CREATE INDEX IF NOT EXISTS gl_budget_line_tenant_budget_idx
  ON public.gl_budget_line (tenant_id, budget_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_budget TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_budget_line TO authenticator;

-- Tenant-saved Excel/CSV column map + imported line → GL account map.
-- App-owned. Never ALTER nte_*. Other budget slices read via loadBudgetImportMap.

CREATE TABLE IF NOT EXISTS public.gl_budget_import_map (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  name text NOT NULL DEFAULT 'Budget import map',
  column_mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  line_mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gl_budget_import_map_name_ck CHECK (btrim(name) <> ''),
  CONSTRAINT gl_budget_import_map_tenant_uidx UNIQUE (tenant_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gl_budget_import_map TO authenticator;
