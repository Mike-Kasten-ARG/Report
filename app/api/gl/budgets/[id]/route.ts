import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, auditGlBudgetSettingsSave } from "../../../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../../../lib/export";
import { loadCoaAlignment } from "../../../../lib/glCoaAlign";
import { GL_INSUFFICIENT_DATA, glScopeCustomer, glWriteIdentity, requireGlRead, requireGlWrite, withGlAlign } from "../../../../lib/glScope";
import { budgetDisplayForTenant } from "../../../../lib/glStatementBudgetCombined";
import {
  budgetPackageRef,
  compareBudgetVersionLines,
  filterLinesByBudgetScope,
  parseBudgetPrefs,
  parseBudgetVersionKind,
  sameBudgetFamily,
} from "../../../../lib/glBudget/prefs";
import { GL_BUDGET_STATUSES, type GlBudgetStatus } from "../../../../lib/glBudget/types";
import {
  attachActuals,
  createGlBudgetVersion,
  deleteGlBudget,
  getGlBudget,
  listGlBudgetLines,
  listGlBudgets,
  updateGlBudget,
} from "../../../../lib/glBudget/store";
import { fiscalYearNum } from "../../../../lib/glLib";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type RouteContext = { params: { id: string } };

function displayOf(companyTag: string, name: string) {
  return { companyTag: companyTag, name: name };
}

export async function GET(request: Request, context: RouteContext) {
  const scoped = await requireGlRead(request);
  if (!scoped.ok) return scoped.response;
  const id = String((context.params && context.params.id) || "").trim();
  if (!id) return NextResponse.json({ error: "Budget id is required" }, { status: 400 });
  try {
    const budget = await getGlBudget(scoped.load.tenantIds, id);
    if (!budget) return NextResponse.json({ error: "Budget not found" }, { status: 404 });
    const customer = glScopeCustomer(scoped.scope);
    const tenantDisplay = budgetDisplayForTenant(scoped.scope.tenants, budget);
    const companyTag = tenantDisplay.companyTag || customer.companyTag || scoped.load.primaryTag;
    const display = displayOf(companyTag, tenantDisplay.name || customer.name || companyTag);
    const all = await listGlBudgets(scoped.load.tenantIds);
    const family = all.filter(function (row) {
      return sameBudgetFamily(row, budget);
    });
    const versions = family.map(function (row) {
      return budgetPackageRef(row, display);
    });
    const lines = await listGlBudgetLines(budget.tenantId, id);
    const scopedLines = filterLinesByBudgetScope(lines, budget.scope);
    const withActuals = await attachActuals(scoped.load, budget, scopedLines);
    const search = new URL(request.url).searchParams;
    const format = parseExportFormat(request);
    if (format) {
      const group = String(search.get("group") || "").trim();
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
        note:
          budget.name +
          " · FY " +
          budget.fiscalYear +
          " · " +
          budgetPackageRef(budget, display).versionLabel +
          " · " +
          budgetPackageRef(budget, display).scopeLabel,
      });
    }
    const totalBudget = scopedLines.reduce(function (sum, line) {
      return sum + line.amount;
    }, 0);
    let compare = null;
    const compareRaw = String(search.get("compare") || "").trim();
    if (compareRaw) {
      let compareId = "";
      for (let i = 0; i < family.length; i++) {
        if (family[i].id === compareRaw || family[i].versionKind === parseBudgetVersionKind(compareRaw)) {
          compareId = family[i].id;
          break;
        }
      }
      if (compareId && compareId !== budget.id) {
        const other = await getGlBudget(scoped.load.tenantIds, compareId);
        const otherLines = other ? await listGlBudgetLines(other.tenantId, compareId) : [];
        compare = {
          budget: other,
          packageRef: other ? budgetPackageRef(other, display) : null,
          rows: compareBudgetVersionLines(scopedLines, filterLinesByBudgetScope(otherLines, budget.scope)),
        };
      }
    }
    const aligned = await loadCoaAlignment(scoped.scope, fiscalYearNum(budget.fiscalYear) || null);
    const empty = !scopedLines.length;
    return NextResponse.json(
      withGlAlign(
        {
          budget: budget,
          packageRef: budgetPackageRef(budget, display),
          versions: versions,
          customer: {
            displayLabel: customer.displayLabel,
            companyTag: customer.companyTag,
          },
          kpis: {
            totalBudget: totalBudget,
            totalActual: withActuals.totalActual,
            variance: withActuals.totalActual - totalBudget,
            matchedLines: withActuals.matched,
            lineCount: scopedLines.length,
          },
          lines: withActuals.lines,
          compare: compare,
          insufficientData: empty,
          insufficientDataLabel: empty ? GL_INSUFFICIENT_DATA : null,
        },
        aligned.aligned
      )
    );
  } catch (e: any) {
    return internalErrorResponse(e, "gl/budgets/id");
  }
}

export async function POST(request: Request, context: RouteContext) {
  const scoped = await requireGlWrite(request);
  if (!scoped.ok) return scoped.response;
  const identity = glWriteIdentity(scoped);
  const id = String((context.params && context.params.id) || "").trim();
  if (!id) return NextResponse.json({ error: "Budget id is required" }, { status: 400 });
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    if (String(body.action || "") !== "createVersion") {
      return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
    }
    const budget = await createGlBudgetVersion({
      tenantId: identity.tenantId,
      budgetId: id,
      versionKind: parseBudgetVersionKind(body.versionKind || body.version),
      companyTag: identity.companyTag,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await auditGlBudgetSettingsSave({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      entityId: budget.id,
      summary: "Created " + budgetPackageRef(budget).versionLabel + " version of " + budget.name,
      before: { sourceBudgetId: id },
      after: {
        name: budget.name,
        fiscalYear: budget.fiscalYear,
        versionKind: budget.versionKind,
        scope: budget.scope,
      },
    });
    return NextResponse.json({
      ok: true,
      budget: budget,
      packageRef: budgetPackageRef(budget, displayOf(identity.companyTag, identity.tenantName)),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create budget version";
    if (msg.indexOf("not found") >= 0) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    if (msg.indexOf("already") >= 0 || msg.indexOf("TODO(backend)") === 0) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "gl/budgets/id");
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const scoped = await requireGlWrite(request);
  if (!scoped.ok) return scoped.response;
  const identity = glWriteIdentity(scoped);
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
    const previous = await getGlBudget(identity.tenantId, id);
    const prefs = parseBudgetPrefs(body, identity.companyTag);
    const budget = await updateGlBudget({
      tenantId: identity.tenantId,
      budgetId: id,
      name: body.name != null ? String(body.name) : undefined,
      fiscalYear: body.fiscalYear != null ? String(body.fiscalYear) : body.fiscal_year != null ? String(body.fiscal_year) : undefined,
      status: status,
      versionKind: body.versionKind != null || body.version != null ? prefs.versionKind : undefined,
      scope: body.scope != null || body.scopeKind != null || body.scope_kind != null ? prefs.scope : undefined,
      companyTag: identity.companyTag,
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
        ? {
            name: previous.name,
            fiscalYear: previous.fiscalYear,
            status: previous.status,
            versionKind: previous.versionKind,
            scope: previous.scope,
          }
        : null,
      after: {
        name: budget.name,
        fiscalYear: budget.fiscalYear,
        status: budget.status,
        versionKind: budget.versionKind,
        scope: budget.scope,
      },
    });
    return NextResponse.json({
      ok: true,
      budget: budget,
      packageRef: budgetPackageRef(budget, displayOf(identity.companyTag, identity.tenantName)),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update budget";
    if (msg.indexOf("not found") >= 0) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    if (msg.indexOf("required") >= 0 || msg.indexOf("already exists") >= 0 || msg.indexOf("TODO(backend)") === 0) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "gl/budgets/id");
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const scoped = await requireGlWrite(_request);
  if (!scoped.ok) return scoped.response;
  const identity = glWriteIdentity(scoped);
  const id = String((context.params && context.params.id) || "").trim();
  if (!id) return NextResponse.json({ error: "Budget id is required" }, { status: 400 });
  try {
    await deleteGlBudget(identity.tenantId, id);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to delete budget";
    if (msg.indexOf("not found") >= 0) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    return internalErrorResponse(e, "gl/budgets/id");
  }
}
