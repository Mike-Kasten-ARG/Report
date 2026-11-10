import { NextResponse } from "next/server";
import { demoJson } from "../../../lib/demo/session";
import { parseYearMonthForApi } from "../../../lib/demo/resolveIdentityFilter";
import { getSql } from "../../../lib/db";
import { scopedSql } from "../../../lib/scope-sql";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { loadVoidedInvoices, shapeVoidedReport } from "../../../lib/voidedInvoices";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const parsed = await parseYearMonthForApi(request, undefined, querySalesmanScope(scope), scope.primary.tag, scope);
    const customerRaw = (new URL(request.url).searchParams.get("customer") || "").trim();
    const customer = customerRaw && customerRaw.toLowerCase() !== "all" ? customerRaw : null;
    const sql = scopedSql(getSql() as any);
    const [scales, raw] = await Promise.all([
      loadWhatIfScales(request),
      loadVoidedInvoices({
        sql: sql,
        scope: scope,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        year: parsed.year,
        month: parsed.month,
        salesman: parsed.salesman,
        branch: parsed.branch,
        productLine: parsed.productLine,
        priceGroup: parsed.priceGroup,
        customer: customer,
      }),
    ]);
    return demoJson(shapeVoidedReport(raw, scales));
  } catch (error: any) {
    return NextResponse.json({ error: error && error.message ? error.message : "Voided orders failed" }, { status: 500 });
  }
}
