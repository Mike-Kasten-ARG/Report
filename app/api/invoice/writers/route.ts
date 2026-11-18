import { demoJson } from "../../../lib/demo/session";
import { parseYearMonthForApi, resolveDemoWriterFilter } from "../../../lib/demo/resolveIdentityFilter";
import { getSql } from "../../../lib/db";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { scopedSql } from "../../../lib/scope-sql";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { loadWriterSales, shapeWriterReport } from "../../../lib/writerSales";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const parsed = await parseYearMonthForApi(request, undefined, querySalesmanScope(scope), scope.primary.tag, scope);
    const writerRaw = (new URL(request.url).searchParams.get("writer") || "").trim();
    const writerPicked = writerRaw && writerRaw.toLowerCase() !== "all" ? writerRaw : null;
    const writer = await resolveDemoWriterFilter(writerPicked, scope.primary.tag);
    const sql = scopedSql(getSql() as any);
    const [scales, raw] = await Promise.all([
      loadWhatIfScales(request),
      loadWriterSales({
        sql: sql,
        scope: scope,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        salesman: parsed.salesman,
        branch: parsed.branch,
        productLine: parsed.productLine,
        priceGroup: parsed.priceGroup,
        writer: writer,
      }),
    ]);
    return demoJson(shapeWriterReport(raw, scales));
  } catch (error: unknown) {
    return internalErrorResponse(error, "invoice/writers");
  }
}
