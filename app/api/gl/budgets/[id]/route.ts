import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, auditGlBudgetSettingsSave } from "../../../../lib/audit";
import { requireApiSessionTenant } from "../../../../lib/auth/sessionTenant";
import { parseExportFormat, respondTableExport } from "../../../../lib/export";
import { GL_BUDGET_STATUSES, type GlBudgetStatus } from "../../../../lib/glBudget/types";
import {
  attachActuals,
  deleteGlBudget,
  getGlBudget,
  listGlBudgetLines,
  updateGlBudget,
} from "../../../../lib/glBudget/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type RouteContext = { params: { id: string } };

export async function GET(request: Request, context: RouteContext) {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  const id = String((context.params && context.params.id) || "").trim();
  if (!id) return NextResponse.json({ error: "Budget id is required" }, { status: 400 });
  try {
    const budget = await getGlBudget(scoped.tenant.tenantId, id);
    if (!budget) return NextResponse.json({ error: "Budget not found" }, { status: 404 });
    const lines = await listGlBudgetLines(scoped.tenant.tenantId, id);
    const withActuals = await attachActuals(scoped.tenant.tenantCompanyTag, budget, lines);
    const format = parseExportFormat(request);
    if (format) {
      const group = String(new URL(request.url).searchParams.get("group") || "").trim();
      const exportLines =
        group && group !== "all"
          ? withActuals.lines.filter(function (line) {
              return line.groupCode === group;
            })
          : withActuals.lines;
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_GL_BUDGET_LINES,
        entityId: id,
        filenameBase: "gl-budget-lines",
        sheetName: "Budget lines",
        columns: [
          { key: "glNum", label: "Account" },
          { key: "glDesc", label: "Description" },
          { key: "groupCode", label: "Group" },
          { key: "period", label: "Period", format: "number" },
          { key: "periodLabel", label: "Period label" },
          { key: "amount", label: "Budget", format: "money" },
          { key: "actual", label: "Actual", format: "money" },
          { key: "variance", label: "Variance", format: "money" },
          { key: "variancePct", label: "Var %", format: "number" },
        ],
        rows: exportLines,
        note: budget.name + " · FY " + budget.fiscalYear,
      });
    }
    const totalBudget = lines.reduce(function (sum, line) {
      return sum + line.amount;
    }, 0);
    return NextResponse.json({
      budget: budget,
      kpis: {
        totalBudget: totalBudget,
        totalActual: withActuals.totalActual,
        variance: withActuals.totalActual - totalBudget,
        matchedLines: withActuals.matched,
        lineCount: lines.length,
      },
      lines: withActuals.lines,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load budget" }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  const id = String((context.params && context.params.id) || "").trim();
  if (!id) return NextResponse.json({ error: "Budget id is required" }, { status: 400 });
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    let status: GlBudgetStatus | undefined;
    if (body.status != null) {
      const raw = String(body.status);
      for (let i = 0; i < GL_BUDGET_STATUSES.length; i++) {
        if (GL_BUDGET_STATUSES[i] === raw) status = GL_BUDGET_STATUSES[i];
      }
      if (!status) return NextResponse.json({ error: "Status must be draft, active, or archived" }, { status: 400 });
    }
    const previous = await getGlBudget(scoped.tenant.tenantId, id);
    const budget = await updateGlBudget({
      tenantId: scoped.tenant.tenantId,
      budgetId: id,
      name: body.name != null ? String(body.name) : undefined,
      fiscalYear: body.fiscalYear != null ? String(body.fiscalYear) : body.fiscal_year != null ? String(body.fiscal_year) : undefined,
      status: status,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await auditGlBudgetSettingsSave({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      entityId: budget.id,
      summary: "Updated GL budget settings for " + budget.name,
      before: previous
        ? { name: previous.name, fiscalYear: previous.fiscalYear, status: previous.status }
        : null,
      after: { name: budget.name, fiscalYear: budget.fiscalYear, status: budget.status },
    });
    return NextResponse.json({ ok: true, budget: budget });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update budget";
    const status = msg.indexOf("not found") >= 0 ? 404 : msg.indexOf("required") >= 0 || msg.indexOf("already exists") >= 0 ? 400 : 500;
    return NextResponse.json({ error: msg }, { status: status });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  const id = String((context.params && context.params.id) || "").trim();
  if (!id) return NextResponse.json({ error: "Budget id is required" }, { status: 400 });
  try {
    await deleteGlBudget(scoped.tenant.tenantId, id);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to delete budget";
    const status = msg.indexOf("not found") >= 0 ? 404 : 500;
    return NextResponse.json({ error: msg }, { status: status });
  }
}
