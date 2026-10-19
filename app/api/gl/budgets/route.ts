import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { glBudgetDbSetupError, glBudgetPrefsColumnsReady, isGlBudgetSetupError } from "../../../lib/glBudget/schema";
import {
  GL_BUDGET_SCOPE_KINDS,
  GL_BUDGET_VERSIONS,
  budgetPackageRef,
  groupBudgetFamilies,
  parseBudgetPrefs,
  parseBudgetPrefsQuery,
} from "../../../lib/glBudget/prefs";
import { GL_BUDGET_STATUSES, type GlBudgetStatus } from "../../../lib/glBudget/types";
import { createGlBudget, listGlBudgets, loadBudgetScopeCatalog } from "../../../lib/glBudget/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const scoped = await requireApiSessionTenant(request);
  if (!scoped.ok) return scoped.response;
  try {
    const companyTag = scoped.tenant.tenantCompanyTag;
    const display = {
      companyTag: companyTag,
      name: scoped.tenant.tenantName,
    };
    const [budgets, catalog, prefsReady] = await Promise.all([
      listGlBudgets(scoped.tenant.tenantId),
      loadBudgetScopeCatalog(companyTag),
      glBudgetPrefsColumnsReady(),
    ]);
    const search = new URL(request.url).searchParams;
    const query = parseBudgetPrefsQuery(search, companyTag);
    const filtered = budgets.filter(function (row) {
      const qVersion = search.get("version");
      if (qVersion && row.versionKind !== query.versionKind) return false;
      const qScope = search.get("scope");
      if (qScope && row.scope.kind !== query.scope.kind) return false;
      if (query.scope.branch && row.scope.branch !== query.scope.branch) return false;
      if (query.scope.dept && row.scope.dept !== query.scope.dept) return false;
      if (query.scope.account && row.scope.account !== query.scope.account) return false;
      return true;
    });
    const refs = filtered.map(function (row) {
      return budgetPackageRef(row, display);
    });
    return NextResponse.json({
      budgets: filtered,
      families: groupBudgetFamilies(filtered, display),
      packageRefs: refs,
      prefsReady: prefsReady,
      versions: GL_BUDGET_VERSIONS,
      scopeKinds: GL_BUDGET_SCOPE_KINDS,
      customer: {
        tenantId: scoped.tenant.tenantId,
        companyTag: companyTag,
        displayLabel: tenantDisplayLabel({ companyTag: companyTag, name: scoped.tenant.tenantName }),
      },
      catalog: {
        companies: [
          {
            tag: companyTag,
            label: tenantDisplayLabel({ companyTag: companyTag, name: scoped.tenant.tenantName }),
          },
        ],
        branches: catalog.branches,
        depts: catalog.groups,
        accounts: catalog.accounts,
        years: catalog.years,
      },
    });
  } catch (e: any) {
    if (isGlBudgetSetupError(e)) {
      return NextResponse.json({ budgets: [], dbError: glBudgetDbSetupError(e) });
    }
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list budgets" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const scoped = await requireApiSessionTenant(request);
  if (!scoped.ok) return scoped.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const statusRaw = String(body.status || "draft");
    let status: GlBudgetStatus = "draft";
    for (let i = 0; i < GL_BUDGET_STATUSES.length; i++) {
      if (GL_BUDGET_STATUSES[i] === statusRaw) status = GL_BUDGET_STATUSES[i];
    }
    const prefs = parseBudgetPrefs(body, scoped.tenant.tenantCompanyTag);
    if (prefs.scope.kind === "company" && !prefs.scope.company) {
      prefs.scope.company = scoped.tenant.tenantCompanyTag;
    }
    const budget = await createGlBudget({
      tenantId: scoped.tenant.tenantId,
      name: String(body.name || ""),
      fiscalYear: String(body.fiscalYear || body.fiscal_year || ""),
      status: status,
      versionKind: prefs.versionKind,
      scope: prefs.scope,
      companyTag: scoped.tenant.tenantCompanyTag,
    });
    return NextResponse.json({
      ok: true,
      budget: budget,
      packageRef: budgetPackageRef(budget, {
        companyTag: scoped.tenant.tenantCompanyTag,
        name: scoped.tenant.tenantName,
      }),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create budget";
    if (isGlBudgetSetupError(e)) {
      return NextResponse.json({ error: glBudgetDbSetupError(e) }, { status: 503 });
    }
    const status = msg.indexOf("already exists") >= 0 || msg.indexOf("required") >= 0 || msg.indexOf("TODO(backend)") === 0 ? 400 : 500;
    return NextResponse.json({ error: msg }, { status: status });
  }
}
