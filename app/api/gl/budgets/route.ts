import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";
import { glBudgetDbSetupError, isGlBudgetSetupError } from "../../../lib/glBudget/schema";
import { GL_BUDGET_STATUSES, type GlBudgetStatus } from "../../../lib/glBudget/types";
import { createGlBudget, listGlBudgets } from "../../../lib/glBudget/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  try {
    const budgets = await listGlBudgets(scoped.tenant.tenantId);
    return NextResponse.json({ budgets: budgets });
  } catch (e: any) {
    if (isGlBudgetSetupError(e)) {
      return NextResponse.json({ budgets: [], dbError: glBudgetDbSetupError(e) });
    }
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list budgets" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const scoped = await requireApiSessionTenant();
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
    const budget = await createGlBudget({
      tenantId: scoped.tenant.tenantId,
      name: String(body.name || ""),
      fiscalYear: String(body.fiscalYear || body.fiscal_year || ""),
      status: status,
    });
    return NextResponse.json({ ok: true, budget: budget });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create budget";
    if (isGlBudgetSetupError(e)) {
      return NextResponse.json({ error: glBudgetDbSetupError(e) }, { status: 503 });
    }
    const status = msg.indexOf("already exists") >= 0 || msg.indexOf("required") >= 0 ? 400 : 500;
    return NextResponse.json({ error: msg }, { status: status });
  }
}
