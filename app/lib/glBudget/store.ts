import { randomUUID } from "crypto";
import { getSql } from "../db";
import { clientError } from "../http/clientError";
import {
  fiscalYearNum,
  isGlCatchAllGroup,
  loadGlPeriods,
  monthLabel,
  type GlPeriod,
} from "../glLib";
import { glLoadScopeForBudget, requireGlTenantIds, requireGlTenantTags, type GlLoadScope } from "../glScope";
import { emptyMapping, readLineMap } from "./csv";
import {
  normalizeBudgetScope,
  parseBudgetPrefs,
  parseBudgetScope,
  parseBudgetVersionKind,
  type GlBudgetScope,
  type GlBudgetVersionKind,
} from "./prefs";
import {
  ensureGlBudgetImportMapSchema,
  ensureGlBudgetSchema,
  glBudgetDbSetupError,
  glBudgetImportMapSetupError,
  glBudgetPrefsColumnsReady,
  glBudgetPrefsSetupError,
} from "./schema";
import type {
  GlBudgetHeader,
  GlBudgetImportMapping,
  GlBudgetLine,
  GlBudgetLineActual,
  GlBudgetLineMap,
  GlBudgetStatus,
  SavedBudgetImportMap,
} from "./types";
import { GL_BUDGET_STATUSES } from "./types";

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const text = String(value);
  return text || null;
}

function asStatus(value: unknown): GlBudgetStatus {
  const s = str(value).toLowerCase();
  for (let i = 0; i < GL_BUDGET_STATUSES.length; i++) {
    if (GL_BUDGET_STATUSES[i] === s) return GL_BUDGET_STATUSES[i];
  }
  return "draft";
}

function wrapGlBudgetDb(e: any): never {
  const msg = String((e && e.message) || e || "").toLowerCase();
  if (msg.indexOf("permission denied") >= 0 || msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0) {
    throw new Error(glBudgetDbSetupError(e));
  }
  throw e;
}

function mapHeader(row: Record<string, unknown>, extras?: { lineCount?: number; totalAmount?: number }): GlBudgetHeader {
  const prefs = parseBudgetPrefs(row, str(row.scope_company));
  return {
    id: str(row.id),
    tenantId: str(row.tenant_id),
    name: str(row.name),
    fiscalYear: str(row.fiscal_year),
    status: asStatus(row.status),
    versionKind: prefs.versionKind,
    scope: prefs.scope,
    createdAt: isoOrNull(row.created_at),
    updatedAt: isoOrNull(row.updated_at),
    lineCount: extras && extras.lineCount != null ? extras.lineCount : num(row.line_count),
    totalAmount: extras && extras.totalAmount != null ? extras.totalAmount : num(row.total_amount),
  };
}

function duplicateBudgetError(name: string, fiscalYear: string, versionKind: GlBudgetVersionKind) {
  return (
    "A budget named \"" +
    name +
    "\" already exists for fiscal year " +
    fiscalYear +
    " (" +
    versionKind +
    "). If this is a new version of the same budget, run app/lib/glBudget/owner-setup.sql so uniqueness includes version_kind."
  );
}

function mapLine(row: Record<string, unknown>): GlBudgetLine {
  return {
    id: str(row.id),
    budgetId: str(row.budget_id),
    tenantId: str(row.tenant_id),
    glNum: str(row.gl_num),
    groupCode: str(row.group_code),
    glDesc: str(row.gl_desc),
    period: Math.max(1, Math.min(12, Math.round(num(row.period)) || 1)),
    amount: num(row.amount),
  };
}

let listGlBudgetsForTests: ((tenantIds: string[]) => Promise<GlBudgetHeader[]>) | null = null;
let listGlBudgetLinesForTests: ((tenantId: string, budgetId: string) => Promise<GlBudgetLine[]>) | null = null;

export function setListGlBudgetsForTests(reader: ((tenantIds: string[]) => Promise<GlBudgetHeader[]>) | null) {
  listGlBudgetsForTests = reader;
}

export function setListGlBudgetLinesForTests(
  reader: ((tenantId: string, budgetId: string) => Promise<GlBudgetLine[]>) | null
) {
  listGlBudgetLinesForTests = reader;
}

export async function listGlBudgets(tenantId: string | string[]): Promise<GlBudgetHeader[]> {
  const ids = requireGlTenantIds({ tenantIds: Array.isArray(tenantId) ? tenantId : [tenantId] });
  if (listGlBudgetsForTests) return listGlBudgetsForTests(ids);
  await ensureGlBudgetSchema();
  const sql = getSql();
  const prefsReady = await glBudgetPrefsColumnsReady();
  try {
    const rows = prefsReady
      ? await sql`
    SELECT
      b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at,
      b.version_kind, b.scope_kind, b.scope_company, b.scope_branch, b.scope_dept, b.scope_account,
      COUNT(l.id)::int AS line_count,
      COALESCE(SUM(l.amount), 0)::float8 AS total_amount
    FROM public.gl_budget b
    LEFT JOIN public.gl_budget_line l ON l.budget_id = b.id AND l.tenant_id = b.tenant_id
    WHERE b.tenant_id = ANY(${ids}::uuid[])
    GROUP BY b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at,
      b.version_kind, b.scope_kind, b.scope_company, b.scope_branch, b.scope_dept, b.scope_account
    ORDER BY b.fiscal_year DESC, b.name ASC, b.version_kind ASC
  `
      : await sql`
    SELECT
      b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at,
      COUNT(l.id)::int AS line_count,
      COALESCE(SUM(l.amount), 0)::float8 AS total_amount
    FROM public.gl_budget b
    LEFT JOIN public.gl_budget_line l ON l.budget_id = b.id AND l.tenant_id = b.tenant_id
    WHERE b.tenant_id = ANY(${ids}::uuid[])
    GROUP BY b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at
    ORDER BY b.fiscal_year DESC, b.name ASC
  `;
    const out: GlBudgetHeader[] = [];
    for (let i = 0; i < rows.length; i++) {
      const mapped = mapHeader(rows[i] as Record<string, unknown>);
      if (mapped.id) out.push(mapped);
    }
    return out;
  } catch (e: any) {
    return wrapGlBudgetDb(e);
  }
}

export async function getGlBudget(tenantId: string | string[], budgetId: string): Promise<GlBudgetHeader | null> {
  const ids = requireGlTenantIds({ tenantIds: Array.isArray(tenantId) ? tenantId : [tenantId] });
  await ensureGlBudgetSchema();
  const sql = getSql();
  const prefsReady = await glBudgetPrefsColumnsReady();
  const rows = prefsReady
    ? await sql`
    SELECT
      b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at,
      b.version_kind, b.scope_kind, b.scope_company, b.scope_branch, b.scope_dept, b.scope_account,
      COUNT(l.id)::int AS line_count,
      COALESCE(SUM(l.amount), 0)::float8 AS total_amount
    FROM public.gl_budget b
    LEFT JOIN public.gl_budget_line l ON l.budget_id = b.id AND l.tenant_id = b.tenant_id
    WHERE b.tenant_id = ANY(${ids}::uuid[]) AND b.id = ${budgetId}::uuid
    GROUP BY b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at,
      b.version_kind, b.scope_kind, b.scope_company, b.scope_branch, b.scope_dept, b.scope_account
    LIMIT 1
  `
    : await sql`
    SELECT
      b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at,
      COUNT(l.id)::int AS line_count,
      COALESCE(SUM(l.amount), 0)::float8 AS total_amount
    FROM public.gl_budget b
    LEFT JOIN public.gl_budget_line l ON l.budget_id = b.id AND l.tenant_id = b.tenant_id
    WHERE b.tenant_id = ANY(${ids}::uuid[]) AND b.id = ${budgetId}::uuid
    GROUP BY b.id, b.tenant_id, b.name, b.fiscal_year, b.status, b.created_at, b.updated_at
    LIMIT 1
  `;
  const row = rows && rows[0] ? (rows[0] as Record<string, unknown>) : null;
  if (!row) return null;
  const mapped = mapHeader(row);
  return mapped.id ? mapped : null;
}

export async function listGlBudgetLines(tenantId: string, budgetId: string): Promise<GlBudgetLine[]> {
  if (listGlBudgetLinesForTests) return listGlBudgetLinesForTests(tenantId, budgetId);
  await ensureGlBudgetSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, budget_id, tenant_id, gl_num, group_code, gl_desc, period, amount
    FROM public.gl_budget_line
    WHERE tenant_id = ${tenantId}::uuid AND budget_id = ${budgetId}::uuid
    ORDER BY group_code, gl_num, period
  `;
  const out: GlBudgetLine[] = [];
  for (let i = 0; i < rows.length; i++) out.push(mapLine(rows[i] as Record<string, unknown>));
  return out;
}

export async function createGlBudget(input: {
  tenantId: string;
  name: string;
  fiscalYear: string;
  status?: GlBudgetStatus;
  versionKind?: GlBudgetVersionKind;
  scope?: GlBudgetScope;
  companyTag?: string;
}): Promise<GlBudgetHeader> {
  await ensureGlBudgetSchema();
  const name = str(input.name);
  const fiscalYear = str(input.fiscalYear);
  if (!name) throw new Error("Budget name is required");
  if (!fiscalYear) throw new Error("Fiscal year is required");
  const status = asStatus(input.status || "draft");
  const prefs = parseBudgetPrefs(
    { versionKind: input.versionKind, scope: input.scope },
    input.companyTag
  );
  const scope = normalizeBudgetScope(prefs.scope);
  const id = randomUUID();
  const sql = getSql();
  const prefsReady = await glBudgetPrefsColumnsReady();
  if (!prefsReady && (prefs.versionKind !== "original" || scope.kind !== "company")) {
    throw new Error(glBudgetPrefsSetupError());
  }
  try {
    if (prefsReady) {
      await sql`
        INSERT INTO public.gl_budget (
          id, tenant_id, name, fiscal_year, status,
          version_kind, scope_kind, scope_company, scope_branch, scope_dept, scope_account
        )
        VALUES (
          ${id}::uuid, ${input.tenantId}::uuid, ${name}, ${fiscalYear}, ${status},
          ${prefs.versionKind}, ${scope.kind}, ${scope.company}, ${scope.branch}, ${scope.dept}, ${scope.account}
        )
      `;
    } else {
      await sql`
        INSERT INTO public.gl_budget (id, tenant_id, name, fiscal_year, status)
        VALUES (${id}::uuid, ${input.tenantId}::uuid, ${name}, ${fiscalYear}, ${status})
      `;
    }
  } catch (e: any) {
    const msg = String((e && e.message) || "");
    if (
      msg.toLowerCase().indexOf("gl_budget_tenant_name_year") >= 0 ||
      msg.toLowerCase().indexOf("duplicate") >= 0
    ) {
      throw clientError(400, duplicateBudgetError(name, fiscalYear, prefs.versionKind));
    }
    wrapGlBudgetDb(e);
  }
  const created = await getGlBudget(input.tenantId, id);
  if (!created) throw new Error("Budget was not created");
  return created;
}

export async function updateGlBudget(input: {
  tenantId: string;
  budgetId: string;
  name?: string;
  fiscalYear?: string;
  status?: GlBudgetStatus;
  versionKind?: GlBudgetVersionKind;
  scope?: GlBudgetScope;
  companyTag?: string;
}): Promise<GlBudgetHeader> {
  const existing = await getGlBudget(input.tenantId, input.budgetId);
  if (!existing) throw new Error("Budget not found");
  const name = input.name != null ? str(input.name) : existing.name;
  const fiscalYear = input.fiscalYear != null ? str(input.fiscalYear) : existing.fiscalYear;
  const status = input.status != null ? asStatus(input.status) : existing.status;
  const versionKind = input.versionKind != null ? parseBudgetVersionKind(input.versionKind) : existing.versionKind;
  const scope = input.scope != null
    ? normalizeBudgetScope(parseBudgetScope(input.scope, input.companyTag || existing.scope.company))
    : existing.scope;
  if (!name) throw new Error("Budget name is required");
  if (!fiscalYear) throw new Error("Fiscal year is required");
  const sql = getSql();
  const prefsReady = await glBudgetPrefsColumnsReady();
  const prefsChanged =
    versionKind !== existing.versionKind ||
    scope.kind !== existing.scope.kind ||
    scope.company !== existing.scope.company ||
    scope.branch !== existing.scope.branch ||
    scope.dept !== existing.scope.dept ||
    scope.account !== existing.scope.account;
  if (!prefsReady && prefsChanged) {
    throw new Error(glBudgetPrefsSetupError());
  }
  try {
    if (prefsReady) {
      await sql`
        UPDATE public.gl_budget
        SET name = ${name},
            fiscal_year = ${fiscalYear},
            status = ${status},
            version_kind = ${versionKind},
            scope_kind = ${scope.kind},
            scope_company = ${scope.company},
            scope_branch = ${scope.branch},
            scope_dept = ${scope.dept},
            scope_account = ${scope.account},
            updated_at = now()
        WHERE tenant_id = ${input.tenantId}::uuid AND id = ${input.budgetId}::uuid
      `;
    } else {
      await sql`
        UPDATE public.gl_budget
        SET name = ${name},
            fiscal_year = ${fiscalYear},
            status = ${status},
            updated_at = now()
        WHERE tenant_id = ${input.tenantId}::uuid AND id = ${input.budgetId}::uuid
      `;
    }
  } catch (e: any) {
    const msg = String((e && e.message) || "");
    if (msg.toLowerCase().indexOf("duplicate") >= 0 || msg.toLowerCase().indexOf("gl_budget_tenant_name_year") >= 0) {
      throw clientError(400, duplicateBudgetError(name, fiscalYear, versionKind));
    }
    throw e;
  }
  const updated = await getGlBudget(input.tenantId, input.budgetId);
  if (!updated) throw new Error("Budget not found");
  return updated;
}

export async function deleteGlBudget(tenantId: string, budgetId: string) {
  const existing = await getGlBudget(tenantId, budgetId);
  if (!existing) throw new Error("Budget not found");
  const sql = getSql();
  await sql`
    DELETE FROM public.gl_budget
    WHERE tenant_id = ${tenantId}::uuid AND id = ${budgetId}::uuid
  `;
}

export async function findBudgetByNameYear(
  tenantId: string,
  name: string,
  fiscalYear: string,
  versionKind?: GlBudgetVersionKind
) {
  await ensureGlBudgetSchema();
  const sql = getSql();
  const prefsReady = await glBudgetPrefsColumnsReady();
  const version = parseBudgetVersionKind(versionKind);
  const rows = prefsReady
    ? await sql`
    SELECT id
    FROM public.gl_budget
    WHERE tenant_id = ${tenantId}::uuid
      AND lower(btrim(name)) = lower(btrim(${name}))
      AND btrim(fiscal_year) = btrim(${fiscalYear})
      AND version_kind = ${version}
    LIMIT 1
  `
    : await sql`
    SELECT id
    FROM public.gl_budget
    WHERE tenant_id = ${tenantId}::uuid
      AND lower(btrim(name)) = lower(btrim(${name}))
      AND btrim(fiscal_year) = btrim(${fiscalYear})
    LIMIT 1
  `;
  const id = rows && rows[0] ? str((rows[0] as Record<string, unknown>).id) : "";
  return id || null;
}

export async function findOrCreateBudget(input: {
  tenantId: string;
  budgetId?: string;
  name: string;
  fiscalYear: string;
  status?: GlBudgetStatus;
  versionKind?: GlBudgetVersionKind;
  scope?: GlBudgetScope;
  companyTag?: string;
}): Promise<GlBudgetHeader> {
  if (input.budgetId) {
    const existing = await getGlBudget(input.tenantId, input.budgetId);
    if (!existing) throw new Error("Budget not found");
    return existing;
  }
  const versionKind = parseBudgetVersionKind(input.versionKind);
  const foundId = await findBudgetByNameYear(input.tenantId, input.name, input.fiscalYear, versionKind);
  if (foundId) {
    const found = await getGlBudget(input.tenantId, foundId);
    if (found) return found;
  }
  return createGlBudget({
    tenantId: input.tenantId,
    name: input.name,
    fiscalYear: input.fiscalYear,
    status: input.status || "draft",
    versionKind: versionKind,
    scope: input.scope,
    companyTag: input.companyTag,
  });
}

export async function createGlBudgetVersion(input: {
  tenantId: string;
  budgetId: string;
  versionKind: GlBudgetVersionKind;
  companyTag?: string;
}): Promise<GlBudgetHeader> {
  const source = await getGlBudget(input.tenantId, input.budgetId);
  if (!source) throw new Error("Budget not found");
  const versionKind = parseBudgetVersionKind(input.versionKind);
  if (versionKind === source.versionKind) {
    throw new Error("That version already exists for this budget");
  }
  const created = await createGlBudget({
    tenantId: input.tenantId,
    name: source.name,
    fiscalYear: source.fiscalYear,
    status: "draft",
    versionKind: versionKind,
    scope: source.scope,
    companyTag: input.companyTag || source.scope.company,
  });
  const lines = await listGlBudgetLines(input.tenantId, source.id);
  if (lines.length) {
    await upsertBudgetLines(
      input.tenantId,
      created.id,
      lines.map(function (line) {
        return {
          glNum: line.glNum,
          groupCode: line.groupCode,
          glDesc: line.glDesc,
          period: line.period,
          amount: line.amount,
        };
      })
    );
  }
  const fresh = await getGlBudget(input.tenantId, created.id);
  if (!fresh) throw new Error("Budget version was not created");
  return fresh;
}

export type UpsertLine = {
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number;
  amount: number;
};

export async function upsertBudgetLines(tenantId: string, budgetId: string, lines: UpsertLine[]) {
  await ensureGlBudgetSchema();
  const sql = getSql();
  const existing = await getGlBudget(tenantId, budgetId);
  if (!existing) throw new Error("Budget not found");
  const ready: UpsertLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const glNum = str(line.glNum);
    const groupCode = str(line.groupCode);
    const period = line.period;
    const amount = Number(line.amount);
    if ((!glNum && !groupCode) || !period || period < 1 || period > 12 || !Number.isFinite(amount)) continue;
    ready.push({
      glNum: glNum,
      groupCode: groupCode,
      glDesc: str(line.glDesc),
      period: period,
      amount: amount,
    });
  }
  const batchSize = 15;
  for (let i = 0; i < ready.length; i += batchSize) {
    const slice = ready.slice(i, i + batchSize);
    await Promise.all(
      slice.map(function (line) {
        const id = randomUUID();
        return sql`
          INSERT INTO public.gl_budget_line (
            id, budget_id, tenant_id, gl_num, group_code, gl_desc, period, amount
          )
          VALUES (
            ${id}::uuid, ${budgetId}::uuid, ${tenantId}::uuid, ${line.glNum}, ${line.groupCode}, ${line.glDesc}, ${line.period}, ${line.amount}
          )
          ON CONFLICT (budget_id, gl_num, group_code, period)
          DO UPDATE SET
            amount = EXCLUDED.amount,
            gl_desc = CASE WHEN EXCLUDED.gl_desc <> '' THEN EXCLUDED.gl_desc ELSE public.gl_budget_line.gl_desc END,
            tenant_id = EXCLUDED.tenant_id,
            updated_at = now()
        `;
      })
    );
  }
  const upserted = ready.length;
  await sql`
    UPDATE public.gl_budget
    SET updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${budgetId}::uuid
  `;
  return upserted;
}

export type GlCatalog = {
  accounts: { glNum: string; glDesc: string; groupCode: string }[];
  groups: { code: string; desc: string }[];
  years: string[];
};

export async function loadGlCatalog(scope: GlLoadScope | { tenantTags: string[] }): Promise<GlCatalog> {
  const tags = requireGlTenantTags(scope);
  const sql = getSql();
  const rowLimit = 8000 * Math.max(1, tags.length);
  const rows = await sql`
    SELECT
      NULLIF(TRIM(b.gl_num), '') as gl_num,
      COALESCE(NULLIF(TRIM(b."desc"), ''), '') as gl_desc,
      COALESCE(NULLIF(TRIM(b."group"), ''), '') as group_code,
      COALESCE(NULLIF(TRIM(g."desc"), ''), NULLIF(TRIM(b."group"), ''), '') as group_desc,
      NULLIF(TRIM(b.fiscal_year), '') as fiscal_year
    FROM public.nte_glb b
    LEFT JOIN (
      SELECT DISTINCT ON (TRIM(tenant_id::text), LOWER(TRIM(group_code)))
        TRIM(tenant_id::text) as tenant_id,
        group_code,
        "desc",
        reports
      FROM public.nte_gl_group
      WHERE TRIM(tenant_id::text) = ANY(${tags}::text[])
      ORDER BY
        TRIM(tenant_id::text),
        LOWER(TRIM(group_code)),
        CASE
          WHEN reports ILIKE '%trial balance%' OR reports ILIKE '%budget%' THEN 2
          WHEN reports ILIKE '%income%'
            OR UPPER(TRIM(reports)) = 'IS'
            OR reports ILIKE '%P&L%'
            OR reports ILIKE '%P AND L%'
            OR reports ILIKE '%P & L%'
            OR reports ILIKE '%profit and loss%'
            OR reports ILIKE '%profit & loss%'
            OR (
              (reports ILIKE '%balance%' OR UPPER(TRIM(reports)) = 'BS' OR reports ILIKE '%sheet%')
              AND reports NOT ILIKE '%trial balance%'
            )
          THEN 0
          ELSE 1
        END,
        LENGTH(TRIM(reports)),
        TRIM(reports)
    ) g ON TRIM(g.tenant_id) = TRIM(b.tenant_id::text)
      AND LOWER(TRIM(g.group_code)) = LOWER(TRIM(b."group"))
    WHERE TRIM(b.tenant_id::text) = ANY(${tags}::text[])
    LIMIT ${rowLimit}
  `;
  const accounts: GlCatalog["accounts"] = [];
  const accountAt: Record<string, number> = {};
  const groups: GlCatalog["groups"] = [];
  const groupSeen: Record<string, boolean> = {};
  const years: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const glNum = str(row.gl_num);
    const groupCode = str(row.group_code);
    const year = str(row.fiscal_year);
    if (glNum) {
      const key = glNum.toLowerCase();
      const prev = accountAt[key];
      if (prev == null) {
        accountAt[key] = accounts.length;
        accounts.push({ glNum: glNum, glDesc: str(row.gl_desc), groupCode: groupCode });
      } else if (isGlCatchAllGroup(accounts[prev].groupCode) && !isGlCatchAllGroup(groupCode)) {
        accounts[prev] = { glNum: glNum, glDesc: str(row.gl_desc), groupCode: groupCode };
      }
    }
    if (groupCode && !groupSeen[groupCode.toLowerCase()]) {
      groupSeen[groupCode.toLowerCase()] = true;
      groups.push({ code: groupCode, desc: str(row.group_desc) || groupCode });
    }
    if (year && years.indexOf(year) < 0) years.push(year);
  }
  accounts.sort(function (a, b) {
    return a.glNum.localeCompare(b.glNum);
  });
  groups.sort(function (a, b) {
    return a.code.localeCompare(b.code);
  });
  years.sort();
  return { accounts: accounts, groups: groups, years: years };
}

export type BudgetScopeCatalog = GlCatalog & {
  branches: string[];
};

/** Scope pick-lists from existing books. Do not invent GL accounts or groups. */
export async function loadBudgetScopeCatalog(scope: GlLoadScope | { tenantTags: string[] }): Promise<BudgetScopeCatalog> {
  const catalog = await loadGlCatalog(scope);
  const tags = requireGlTenantTags(scope);
  const sql = getSql();
  let branches: string[] = [];
  try {
    const rows = await sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.branch), ''), '') as branch
      FROM public.nte_invoice_h h
      WHERE TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      ORDER BY branch
      LIMIT 400
    `;
    for (let i = 0; i < rows.length; i++) {
      const branch = str((rows[i] as Record<string, unknown>).branch);
      if (branch && branch !== "Unknown" && branches.indexOf(branch) < 0) branches.push(branch);
    }
  } catch {
    branches = [];
  }
  return { accounts: catalog.accounts, groups: catalog.groups, years: catalog.years, branches: branches };
}

function periodYear(row: GlPeriod) {
  return fiscalYearNum(row.fiscalYear) || (row.endDate ? parseInt(row.endDate.slice(0, 4), 10) : 0);
}

export async function attachActuals(
  scope: GlLoadScope,
  budget: GlBudgetHeader,
  lines: GlBudgetLine[]
): Promise<{ lines: GlBudgetLineActual[]; totalActual: number; matched: number }> {
  const year = fiscalYearNum(budget.fiscalYear);
  const owner = glLoadScopeForBudget(scope, budget);
  let periods: GlPeriod[] = [];
  try {
    const loaded = await loadGlPeriods(year || null, 2, owner);
    periods = loaded.periods.filter(function (row) {
      const y = periodYear(row);
      return !year || y === year;
    });
  } catch {
    periods = [];
  }

  const hasSpecificAccount: Record<string, boolean> = {};
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    if (row.glNum && !isGlCatchAllGroup(row.groupCode)) {
      hasSpecificAccount[row.glNum.toLowerCase() + "|" + row.period] = true;
    }
  }

  const byAccount: Record<string, { amount: number; label: string; desc: string; group: string }> = {};
  const byGroup: Record<string, { amount: number; label: string }> = {};
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    const aKey = row.glNum.toLowerCase() + "|" + row.period;
    if (isGlCatchAllGroup(row.groupCode) && row.glNum && hasSpecificAccount[aKey]) continue;
    const gKey = row.groupCode.toLowerCase() + "|" + row.period;
    const label = row.endDate ? monthLabel(row.endDate) : "P" + row.period;
    if (row.glNum) {
      if (!byAccount[aKey]) byAccount[aKey] = { amount: 0, label: label, desc: row.glDesc, group: row.groupCode };
      byAccount[aKey].amount += row.amount;
      if (row.glDesc && !byAccount[aKey].desc) byAccount[aKey].desc = row.glDesc;
    }
    if (row.groupCode) {
      if (!byGroup[gKey]) byGroup[gKey] = { amount: 0, label: label };
      byGroup[gKey].amount += row.amount;
    }
  }

  const out: GlBudgetLineActual[] = [];
  let totalActual = 0;
  let matched = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let actual = 0;
    let label = "P" + line.period;
    let desc = line.glDesc;
    let group = line.groupCode;
    if (line.glNum) {
      const hit = byAccount[line.glNum.toLowerCase() + "|" + line.period];
      if (hit) {
        actual = hit.amount;
        label = hit.label;
        if (!desc) desc = hit.desc;
        if (!group) group = hit.group;
        matched += 1;
      }
    } else if (line.groupCode) {
      const hit = byGroup[line.groupCode.toLowerCase() + "|" + line.period];
      if (hit) {
        actual = hit.amount;
        label = hit.label;
        matched += 1;
      }
    }
    const variance = actual - line.amount;
    const variancePct = line.amount ? variance / Math.abs(line.amount) : actual ? 1 : null;
    totalActual += actual;
    out.push({
      id: line.id,
      budgetId: line.budgetId,
      tenantId: line.tenantId,
      glNum: line.glNum,
      groupCode: group,
      glDesc: desc,
      period: line.period,
      amount: line.amount,
      actual: actual,
      variance: variance,
      variancePct: variancePct,
      periodLabel: label,
    });
  }
  return { lines: out, totalActual: totalActual, matched: matched };
}

function wrapImportMapDb(e: any): never {
  const msg = String((e && e.message) || e || "").toLowerCase();
  if (msg.indexOf("permission denied") >= 0 || msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0) {
    throw new Error(glBudgetImportMapSetupError(e));
  }
  throw e;
}

function mappingFrom(value: unknown): GlBudgetImportMapping {
  const base = emptyMapping();
  if (!value || typeof value !== "object") return base;
  const raw = value as Record<string, unknown>;
  base.budgetName = str(raw.budgetName);
  base.fiscalYear = str(raw.fiscalYear);
  base.glNum = str(raw.glNum);
  base.groupCode = str(raw.groupCode);
  base.field = str(raw.field);
  const kind = str(raw.fieldKind);
  base.fieldKind = kind === "account" || kind === "group" ? kind : "auto";
  base.glDesc = str(raw.glDesc);
  base.period = str(raw.period);
  base.amount = str(raw.amount);
  return base;
}

export async function loadBudgetImportMap(tenantId: string): Promise<SavedBudgetImportMap | null> {
  if (!tenantId) return null;
  await ensureGlBudgetImportMapSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, name, column_mapping, line_mapping, updated_at
      FROM public.gl_budget_import_map
      WHERE tenant_id = ${tenantId}::uuid
      LIMIT 1
    `;
    const row = rows && rows[0] ? (rows[0] as Record<string, unknown>) : null;
    if (!row) return null;
    return {
      id: str(row.id),
      tenantId: str(row.tenant_id),
      name: str(row.name) || "Budget import map",
      columnMapping: mappingFrom(row.column_mapping),
      lineMap: readLineMap(row.line_mapping),
      updatedAt: isoOrNull(row.updated_at),
    };
  } catch (e: any) {
    return wrapImportMapDb(e);
  }
}

export async function saveBudgetImportMap(input: {
  tenantId: string;
  name?: string;
  columnMapping: GlBudgetImportMapping;
  lineMap: GlBudgetLineMap;
}): Promise<SavedBudgetImportMap> {
  await ensureGlBudgetImportMapSchema();
  const sql = getSql();
  const name = str(input.name) || "Budget import map";
  const columnJson = JSON.stringify(mappingFrom(input.columnMapping));
  const lineJson = JSON.stringify(readLineMap(input.lineMap));
  const existing = await loadBudgetImportMap(input.tenantId);
  try {
    if (existing) {
      await sql`
        UPDATE public.gl_budget_import_map
        SET name = ${name},
            column_mapping = ${columnJson}::jsonb,
            line_mapping = ${lineJson}::jsonb,
            updated_at = now()
        WHERE tenant_id = ${input.tenantId}::uuid
      `;
    } else {
      const id = randomUUID();
      await sql`
        INSERT INTO public.gl_budget_import_map (
          id, tenant_id, name, column_mapping, line_mapping
        )
        VALUES (
          ${id}::uuid, ${input.tenantId}::uuid, ${name}, ${columnJson}::jsonb, ${lineJson}::jsonb
        )
      `;
    }
  } catch (e: any) {
    return wrapImportMapDb(e);
  }
  const saved = await loadBudgetImportMap(input.tenantId);
  if (!saved) throw new Error("Budget import map was not saved");
  return saved;
}
