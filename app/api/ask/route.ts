import { NextResponse } from "next/server";
import { runAskQuestion } from "../../lib/ask/run";
import { requireApiTenantTab } from "../../lib/auth/sessionTenant";
import { requireApiTenantScope, requireSingleTenantScope, TenantScopeError } from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const scoped = await requireApiTenantTab(request, "ask-mike");
  if (!scoped.ok) return scoped.response;
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
  return NextResponse.json({
    openaiApiKey: Boolean(process.env.OPENAI_API_KEY || process.env.OPENAI_KEY),
    aiGatewayKey: Boolean(process.env.AI_GATEWAY_API_KEY),
    oidc: Boolean(oidc),
    vercelEnv: process.env.VERCEL_ENV || null,
  });
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiTenantTab(request, "ask-mike");
    if (!scoped.ok) return scoped.response;
    const gated = await requireApiTenantScope(request);
    if (!gated.ok) return gated.response;
    try {
      requireSingleTenantScope(gated.scope);
    } catch (e) {
      const err = e as TenantScopeError;
      return NextResponse.json({ error: err.message || "Pick one tenant" }, { status: err.status || 400 });
    }
    const body = await request.json().catch(function () {
      return {};
    });
    const result = await runAskQuestion({
      request: request,
      companyTag: scoped.companyTag,
      question: body && body.question,
      year: body && body.year,
      month: body && body.month,
      salesman: body && body.salesman,
      branch: body && body.branch,
      productLine: body && body.productLine,
      priceGroup: body && body.priceGroup,
      customer: body && body.customer,
      vendor: body && body.vendor,
      product: body && body.product,
      predict: body && body.predict,
      history: body && body.history,
      allowedTabs: scoped.tenant ? scoped.tenant.allowedTabs : null,
      isMaster: scoped.tenant ? scoped.tenant.isMaster : false,
      tenantId: scoped.tenant ? scoped.tenant.tenantId : "",
      surface: body && body.surface,
      prepContext: body && body.prepContext,
      whyDownContext: body && body.whyDownContext,
      salesmanScope: scoped.salesmanScope,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return demoJson({
      answer: result.answer,
      sources: result.sources,
      nextSteps: result.nextSteps,
      tools: result.tools,
      chart: result.chart,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
