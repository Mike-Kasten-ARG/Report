import { NextResponse } from "next/server";
import { parseYearMonthForApi } from "../../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../../lib/demo/session";
import { loadSeasonalNoShow } from "../../../lib/seasonalNoShow";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const parsed = await parseYearMonthForApi(
      request,
      undefined,
      querySalesmanScope(scope),
      scope.primary.tag,
      scope
    );
    const result = await loadSeasonalNoShow({
      scope: scope,
      year: parsed.year,
      month: parsed.month,
      salesman: parsed.salesman,
      branch: parsed.branch,
      productLine: parsed.productLine,
      priceGroup: parsed.priceGroup,
    });
    return demoJson(result);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Seasonal no-show failed" }, { status: 500 });
  }
}
