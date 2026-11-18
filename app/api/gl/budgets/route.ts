import { NextResponse } from "next/server";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { GL_INSUFFICIENT_DATA, glScopeCustomer, glWriteIdentity, missingBudgetBanner, requireGlRead, requireGlWrite, withGlAlign } from "../../../lib/glScope";
import { budgetDisplayForTenant, tenantsMissingBudgets } from "../../../lib/glStatementBudgetCombined";
import { glBudgetPrefsColumnsReady, isGlBudgetSetupError } from "../../../lib/glBudget/schema";
import { BUDGET_SETUP_USER, GL_BUDGET_CLIENT_400 } from "../../../lib/glBudget/httpError";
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
import { curatedRouteErrorResponse, publicDbSetupMessage } from "../../../lib/http/curatedRouteError";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const scoped = await requireGlRead(request);
  if (!scoped.ok) return scoped.response;
  try {
    const customer = glScopeCustomer(scoped.scope);
    const companyTag = customer.companyTag || scoped.load.primaryTag;
    const display = {
      companyTag: companyTag,
      name: customer.name || companyTag,
    };
    const [budgets, catalog, prefsReady] = await Promise.all([
      listGlBudgets(scoped.load.tenantIds),
      loadBudgetScopeCatalog(scoped.load),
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
      return budgetPackageRef(row, budgetDisplayForTenant(scoped.scope.tenants, row) || display);
    });
    const budgetsWithTenant = filtered.map(function (row) {
      const tenant = budgetDisplayForTenant(scoped.scope.tenants, row);
      return Object.assign({}, row, { tenantTag: tenant.companyTag || row.scope.company || "" });
    });
    const missingTenants =
      scoped.load.mode === "combined" && scoped.load.tenantIds.length > 1
        ? tenantsMissingBudgets(scoped.load, filtered)
        : [];
    const aligned = await loadCoaAlignment(scoped.scope, Number(search.get("year") || "") || null);
    const empty = filtered.length === 0;
    return NextResponse.json(
      withGlAlign(
        {
          budgets: budgetsWithTenant,
          families: groupBudgetFamilies(budgetsWithTenant),
          packageRefs: refs,
          missingBudgetTenants: missingTenants,
          missingBudgetBanner: missingBudgetBanner(missingTenants),
          prefsReady: prefsReady,
          versions: GL_BUDGET_VERSIONS,
          scopeKinds: GL_BUDGET_SCOPE_KINDS,
          insufficientData: empty,
          insufficientDataLabel: empty ? GL_INSUFFICIENT_DATA : null,
          customer: customer,
          catalog: {
            companies: scoped.scope.tenants.map(function (row) {
              return {
                tag: row.tag,
                label: tenantDisplayLabel({ companyTag: row.tag, name: row.name }),
              };
            }),
            branches: catalog.branches,
            depts: catalog.groups,
            accounts: catalog.accounts,
            years: catalog.years,
          },
        },
        aligned.aligned
      )
    );
  } catch (e: any) {
    if (isGlBudgetSetupError(e)) {
      return NextResponse.json({
        budgets: [],
        dbError: publicDbSetupMessage(e, "gl/budgets", BUDGET_SETUP_USER),
      });
    }
    return internalErrorResponse(e, "gl/budgets");
  }
}

export async function POST(request: Request) {
  const scoped = await requireGlWrite(request);
  if (!scoped.ok) return scoped.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const identity = glWriteIdentity(scoped);
    const statusRaw = String(body.status || "draft");
    let status: GlBudgetStatus = "draft";
    for (let i = 0; i < GL_BUDGET_STATUSES.length; i++) {
      if (GL_BUDGET_STATUSES[i] === statusRaw) status = GL_BUDGET_STATUSES[i];
    }
    const prefs = parseBudgetPrefs(body, identity.companyTag);
    if (prefs.scope.kind === "company" && !prefs.scope.company) {
      prefs.scope.company = identity.companyTag;
    }
    const budget = await createGlBudget({
      tenantId: identity.tenantId,
      name: String(body.name || ""),
      fiscalYear: String(body.fiscalYear || body.fiscal_year || ""),
      status: status,
      versionKind: prefs.versionKind,
      scope: prefs.scope,
      companyTag: identity.companyTag,
    });
    return NextResponse.json({
      ok: true,
      budget: budget,
      packageRef: budgetPackageRef(budget, {
        companyTag: identity.companyTag,
        name: identity.tenantName,
      }),
    });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "gl/budgets", {
      client400: GL_BUDGET_CLIENT_400,
      isSetup: function (err) {
        return isGlBudgetSetupError(err);
      },
      setupCopy: BUDGET_SETUP_USER,
    });
  }
}
