import { NextResponse } from "next/server";
import { runAskQuestion } from "../../lib/ask/run";
import { TenantAuthError } from "../../lib/auth/sessionTenant";
import { bindRequestTenantScope } from "../../lib/auth/tenantRequestScope";
import { canAccessTab } from "../../lib/nav/tabs";
import { parseSalesmanTokens } from "../../lib/auth/salesmanFilter";
import {
  assertTenantTokenList,
  applySalesmanSelectionToScope,
  querySalesmanScope,
  requireApiTenantScope,
  tenantTokensFromUnknown,
} from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const gated = await requireApiTenantScope(request);
  if (!gated.ok) return gated.response;
  if (
    gated.tenant &&
    !canAccessTab({ isMaster: gated.tenant.isMaster, allowedTabs: gated.tenant.allowedTabs }, "ask-mike")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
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
    const body = await request.json().catch(function () {
      return {};
    });
    const gated = await requireApiTenantScope(request);
    if (!gated.ok) return gated.response;
    try {
      if (gated.tenant) {
        await assertTenantTokenList(gated.tenant, tenantTokensFromUnknown(body));
      }
    } catch (e) {
      if (e instanceof TenantAuthError) {
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      throw e;
    }
    if (
      gated.tenant &&
      !canAccessTab({ isMaster: gated.tenant.isMaster, allowedTabs: gated.tenant.allowedTabs }, "ask-mike")
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    let scope = gated.scope;
    const ownGlAccess = gated.tenant ? gated.tenant.hasGlAccess !== false : undefined;
    try {
      const bodySalesman = parseSalesmanTokens(body && body.salesman);
      if (bodySalesman.length) scope = await applySalesmanSelectionToScope(scope, bodySalesman);
    } catch (e) {
      if (e instanceof TenantAuthError) {
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      throw e;
    }
    bindRequestTenantScope({ scope: scope, tenant: gated.tenant });
    const companyTag = scope.mode === "single" ? scope.primary.tag : null;
    const tenantId = scope.mode === "single" ? scope.primary.id : gated.tenant ? gated.tenant.tenantId : "";
    const result = await runAskQuestion({
      request: request,
      companyTag: companyTag,
      tenantScope: scope,
      sessionTenant: gated.tenant,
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
      allowedTabs: gated.tenant ? gated.tenant.allowedTabs : null,
      isMaster: gated.tenant ? gated.tenant.isMaster : false,
      tenantId: tenantId,
      surface: body && body.surface,
      prepContext: body && body.prepContext,
      whyDownContext: body && body.whyDownContext,
      salesmanScope: gated.tenant ? gated.tenant.salesmanScope : querySalesmanScope(scope),
      hasGlAccess: ownGlAccess,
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
    return internalErrorResponse(e, "ask");
  }
}
