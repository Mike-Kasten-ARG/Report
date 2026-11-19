import { logMaskedSetupError } from "../auth/setupHttpCopy";
import { getSql } from "../db";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

function isMissingColumn(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return (
    msg.indexOf("does not exist") >= 0 ||
    msg.indexOf("undefined column") >= 0 ||
    msg.indexOf("undefined table") >= 0
  );
}

// Owner setup stays in app/lib/glBudget/owner-setup.sql. Users see BUDGET_SETUP_USER.
// TODO(backend): create public.gl_budget and public.gl_budget_line as the database owner, then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.
// TODO(backend): create public.gl_budget_import_map as the database owner, then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.
export const BUDGET_SETUP_USER = "Budgets aren't available yet. An administrator needs to finish setup.";

function userBudgetSetup(detail: string) {
  if (detail && detail !== BUDGET_SETUP_USER) logMaskedSetupError("gl/budget-setup", detail);
  return BUDGET_SETUP_USER;
}

export function glBudgetDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg === BUDGET_SETUP_USER) return msg;
  return userBudgetSetup(msg);
}

export function glBudgetPrefsSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  if (msg === BUDGET_SETUP_USER) return msg;
  return userBudgetSetup(msg);
}

export function glBudgetImportMapSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg === BUDGET_SETUP_USER) return msg;
  return userBudgetSetup(msg);
}

let prefsReadyCache: boolean | null = null;

export function resetGlBudgetPrefsCache() {
  prefsReadyCache = null;
}

/** Probe-only. Owner SQL adds prefs columns. Request path does not. */
export async function glBudgetPrefsColumnsReady(): Promise<boolean> {
  if (prefsReadyCache != null) return prefsReadyCache;
  const sql = getSql();
  try {
    await sql`
      SELECT version_kind, scope_kind, scope_company, scope_branch, scope_dept, scope_account
      FROM public.gl_budget
      LIMIT 0
    `;
    prefsReadyCache = true;
    return true;
  } catch (e: any) {
    if (isMissingColumn(e) || isMissingRelation(e)) {
      prefsReadyCache = false;
      return false;
    }
    if (isPermissionError(e)) {
      prefsReadyCache = false;
      return false;
    }
    throw e;
  }
}

export function isGlBudgetSetupError(e: any) {
  const msg = String((e && e.message) || "");
  return (
    msg.indexOf("TODO(backend)") === 0 ||
    msg === BUDGET_SETUP_USER ||
    msg.toLowerCase().indexOf("permission denied") >= 0
  );
}

export async function ensureGlBudgetSchema() {
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.gl_budget LIMIT 0`;
    await sql`SELECT 1 FROM public.gl_budget_line LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(glBudgetDbSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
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
      )
    `;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_tenant_name_year_version_uidx
        ON public.gl_budget (tenant_id, lower(btrim(name)), btrim(fiscal_year), version_kind)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS gl_budget_tenant_year_idx
        ON public.gl_budget (tenant_id, fiscal_year)
    `;
    await sql`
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
      )
    `;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS gl_budget_line_upsert_uidx
        ON public.gl_budget_line (budget_id, gl_num, group_code, period)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS gl_budget_line_tenant_budget_idx
        ON public.gl_budget_line (tenant_id, budget_id)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(glBudgetDbSetupError(e));
    }
    throw e;
  }
}

export async function ensureGlBudgetImportMapSchema() {
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.gl_budget_import_map LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(glBudgetImportMapSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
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
      )
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(glBudgetImportMapSetupError(e));
    }
    throw e;
  }
}
