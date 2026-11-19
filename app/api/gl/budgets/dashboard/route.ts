import { NextResponse } from "next/server";
import { glLoadScopeForBudget, glScopeCustomer, requireGlRead } from "../../../../lib/glScope";
import { budgetDisplayForTenant } from "../../../../lib/glStatementBudgetCombined";
import { budgetPackageRef, filterLinesByBudgetScope } from "../../../../lib/glBudget/prefs";
import {
  budgetAsOfPeriod,
  budgetGroupName,
  buildBudgetDashboard,
  pickBudgetDashboard,
} from "../../../../lib/glBudget/dashboard";
import { BUDGET_SETUP_USER } from "../../../../lib/glBudget/httpError";
import { isGlBudgetSetupError } from "../../../../lib/glBudget/schema";
import { attachActuals, listGlBudgetLines, listGlBudgets, loadGlCatalog } from "../../../../lib/glBudget/store";
import { publicDbSetupMessage } from "../../../../lib/http/curatedRouteError";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function yearParam(value: string | null) {
  const n = parseInt(String(value || ""), 10);
  return Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : 0;
}

export async function GET(request: Request) {
  const scoped = await requireGlRead(request);
  if (!scoped.ok) return scoped.response;
  try {
    const search = new URL(request.url).searchParams;
    const budgets = await listGlBudgets(scoped.load.tenantIds);
    const requested = String(search.get("budget") || "").trim();
    const picked = pickBudgetDashboard(budgets, { budgetId: requested, year: yearParam(search.get("year")) });
    if (requested && !picked) {
      return NextResponse.json({ error: "Budget not found" }, { status: 404 });
    }
    const customer = glScopeCustomer(scoped.scope);
    const choices = budgets.map(function (row) {
      const tenant = budgetDisplayForTenant(scoped.scope.tenants, row);
      const display = {
        companyTag: tenant.companyTag || customer.companyTag || scoped.load.primaryTag,
        name: tenant.name || customer.name || tenant.companyTag,
      };
      return budgetPackageRef(row, display);
    });
    if (!picked) {
      return NextResponse.json({
        choices: choices,
        selected: null,
        dashboard: null,
        customer: customer,
      });
    }
    const tenant = budgetDisplayForTenant(scoped.scope.tenants, picked);
    const display = {
      companyTag: tenant.companyTag || customer.companyTag || scoped.load.primaryTag,
      name: tenant.name || customer.name || tenant.companyTag,
    };
    const owner = glLoadScopeForBudget(scoped.load, picked);
    const [withActuals, catalog] = await Promise.all([
      listGlBudgetLines(picked.tenantId, picked.id).then(function (lines) {
        return attachActuals(scoped.load, picked, filterLinesByBudgetScope(lines, picked.scope));
      }),
      loadGlCatalog(owner).catch(function () {
        return null;
      }),
    ]);
    const groupNames: Record<string, string> = {};
    if (catalog) {
      for (let i = 0; i < catalog.groups.length; i++) {
        const group = catalog.groups[i];
        groupNames[group.code] = budgetGroupName(group.code, group.desc);
      }
    }
    const dashboard = buildBudgetDashboard(withActuals.lines, {
      asOfPeriod: budgetAsOfPeriod(picked.fiscalYear, new Date()),
      groupNames: groupNames,
    });
    return NextResponse.json({
      choices: choices,
      selected: budgetPackageRef(picked, display),
      dashboard: dashboard,
      customer: customer,
    });
  } catch (e: any) {
    if (isGlBudgetSetupError(e)) {
      return NextResponse.json({
        choices: [],
        selected: null,
        dashboard: null,
        dbError: publicDbSetupMessage(e, "gl/budgets/dashboard", BUDGET_SETUP_USER),
      });
    }
    return internalErrorResponse(e, "gl/budgets/dashboard");
  }
}
