import { NextResponse } from "next/server";
import { requireApiTenantScope, requireSingleTenantScope } from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";
import { resolveSessionCrmScope } from "../../lib/crm/accountsAuth";
import { canAccessTab } from "../../lib/nav/tabs";
import { parseYearMonthForApi } from "../../lib/demo/resolveIdentityFilter";
import { runCrmPredictions } from "../../lib/predictive/crm";
import { toPublicPredictResult } from "../../lib/predictive/public";
import { runPredictions } from "../../lib/predictive/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const tenant = scoped.tenant;
    const salesmanScope = tenant ? tenant.salesmanScope : undefined;
    if (tenant) {
      const access = { isMaster: tenant.isMaster, allowedTabs: tenant.allowedTabs };
      if (!canAccessTab(access, "ask-mike") && !canAccessTab(access, "executive-overview")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    const parsed = await parseYearMonthForApi(request, undefined, salesmanScope, scoped.scope.primary.tag);
    const { searchParams } = new URL(request.url);
    const surface = String(searchParams.get("surface") || "").trim();
    if (surface === "crm") {
      const single = requireSingleTenantScope(scoped.scope);
      if (!single.ok) return single.response;
      const crmScope = await resolveSessionCrmScope({
        isMaster: tenant ? tenant.isMaster : false,
        tenantId: tenant ? tenant.tenantId : "",
      });
      const result = await runCrmPredictions({
        request: request,
        companyTag: scoped.scope.primary.tag,
        tenantScope: scoped.scope,
        tenantId: tenant ? tenant.tenantId : "",
        year: "all",
        month: "all",
        salesman: "all",
        branch: "all",
        allowedTabs: tenant ? tenant.allowedTabs : null,
        isMaster: tenant ? tenant.isMaster : false,
        surface: "crm",
        scope: crmScope,
      });
      return demoJson(toPublicPredictResult(result));
    }
    const result = await runPredictions({
      request: request,
      companyTag: scoped.scope.primary.tag,
      tenantScope: scoped.scope,
      year: searchParams.get("year") || (parsed.year != null ? String(parsed.year) : "all"),
      month: searchParams.get("month") || (parsed.month != null ? String(parsed.month) : "all"),
      salesman: parsed.salesman || "all",
      branch: parsed.branch || "all",
      productLine: parsed.productLine || "all",
      priceGroup: parsed.priceGroup || "all",
      allowedTabs: tenant ? tenant.allowedTabs : null,
      isMaster: tenant ? tenant.isMaster : true,
    });
    return demoJson(toPublicPredictResult(result));
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Predict failed" }, { status: 500 });
  }
}
