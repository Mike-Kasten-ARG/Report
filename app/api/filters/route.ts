import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { TenantAuthError, getAuthSession } from "../../lib/auth/sessionTenant";
import { querySalesmanScope, requireApiTenantScope, salesmanUiFromTenantScope, buildSalesmanFilterOptions, withProductExclusions } from "../../lib/tenant-scope";
import { nteScopeFrag, nteTenantFrag, scopedSql } from "../../lib/scope-sql";
import { demoJson } from "../../lib/demo/session";
import { loadFiltersCached } from "../../lib/filtersLoad";

export const dynamic = "force-dynamic";

function labels(rows: any[], key: string) {
  const list = Array.isArray(rows) ? rows : [];
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row || typeof row !== "object") continue;
    const label = String((row as Record<string, unknown>)[key] || "").trim();
    if (label) out.push(label);
  }
  return out;
}

function emptyFilters() {
  return {
    salesmen: [] as string[],
    salesmanOptions: [] as Array<{ value: string; label: string; tenantTag: string }>,
    salesmanUserType: "tenant_admin",
    salesmanReadOnly: false,
    salesmanAssignedCodes: [] as string[],
    branches: [] as string[],
    productLines: [] as string[],
    priceGroups: [] as string[],
  };
}

const FILTERS_FAILED = "Failed to load filters";

function filtersFailedResponse(err: unknown) {
  console.error("[filters]", err);
  return NextResponse.json({ error: FILTERS_FAILED }, { status: 500 });
}

function filterListWindow(
  request: Request,
  parsed: { startDate: string; endDate: string }
): { startDate: string | null; endDate: string | null } {
  let search: URLSearchParams;
  try {
    search = new URL(request.url).searchParams;
  } catch {
    return { startDate: null, endDate: null };
  }
  const yearRaw = search.get("year");
  const yearParsed = yearRaw ? parseInt(yearRaw, 10) : NaN;
  const hasYear = Number.isInteger(yearParsed) && yearParsed >= 1900 && yearParsed <= 2100;
  const hasRange = !!(search.get("from") && search.get("to"));
  if (hasYear || hasRange) {
    return { startDate: parsed.startDate, endDate: parsed.endDate };
  }
  return { startDate: null, endDate: null };
}

async function masterWithoutTenant() {
  const session = await getAuthSession();
  const user = session && session.user;
  if (!user || !user.isMaster) return false;
  return !String(user.tenantId || "").trim() || !String(user.tenantCompanyTag || "").trim();
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) {
      // Admin User as temp_master (Master, no tenant): Sidebar still fetches
      // /api/filters. Empty 200 keeps the console clean; there is no NTE to list.
      if (await masterWithoutTenant()) return NextResponse.json(emptyFilters());
      return scoped.response;
    }
    const scope = scoped.scope;
    const sql = scopedSql(getSql() as any);
    const salesmanScope = querySalesmanScope(scope);
    const parsed = parseYearMonth(request, undefined, salesmanScope);
    // Sidebar fires bare /api/filters when year/month are "all". parseYearMonth
    // then applies the 3-year YoY window, and the salesman EXISTS + DISTINCT
    // scan 500s for restricted combined/single books. No year/month/from/to →
    // null dates so the SQL `::date IS NULL` short-circuit keeps chrome 200.
    const { startDate, endDate } = filterListWindow(request, parsed);

    const payload = await loadFiltersCached(
      scope,
      { startDate: startDate, endDate: endDate },
      async function () {
        const [salesmen, branches, productLines, priceGroups] = await Promise.all([
          sql`
            SELECT DISTINCT
              TRIM(h.tenant_id::text) as tenant_tag,
              NULLIF(TRIM(h.slsman), '') as value,
              COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as label
            FROM public.nte_invoice_h h
            WHERE 1=1
            AND NULLIF(TRIM(h.slsman), '') IS NOT NULL
            AND ${nteScopeFrag("h", scope)}
            AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            ORDER BY 1, 2
          `,
          sql`
            SELECT DISTINCT COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch
            FROM public.nte_invoice_h h
            WHERE 1=1
            AND ${nteTenantFrag("h", scope)}
            AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            ORDER BY branch
          `,
          sql`
            SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
            FROM public.nte_invoice_d d
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("d", scope)}
            ORDER BY label
            LIMIT 400
          `,
          sql`
            SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as label
            FROM public.nte_invoice_d d
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("d", scope)}
            ORDER BY label
            LIMIT 400
          `,
        ]);

        const salesmanOptions = buildSalesmanFilterOptions(scope, Array.isArray(salesmen) ? salesmen : []);
        const ui = salesmanUiFromTenantScope(scope);
        return {
          salesmen: salesmanOptions.map(function (opt) {
            return opt.value;
          }),
          salesmanOptions: salesmanOptions,
          salesmanUserType: ui.salesmanUserType,
          salesmanReadOnly: ui.salesmanReadOnly,
          salesmanAssignedCodes: ui.salesmanAssignedCodes,
          branches: labels(branches, "branch"),
          productLines: labels(productLines, "label"),
          priceGroups: labels(priceGroups, "label"),
        };
      },
      scoped.productExclusions
    );
    try {
      return await demoJson(withProductExclusions(payload, scoped.productExclusions));
    } catch (overlayErr: unknown) {
      if (overlayErr instanceof TenantAuthError) {
        return NextResponse.json({ error: overlayErr.message }, { status: overlayErr.status });
      }
      // Demo must fail closed: never return the raw NTE lists if overlay throws.
      if (scope.demo) {
        return NextResponse.json(emptyFilters());
      }
      return filtersFailedResponse(overlayErr);
    }
  } catch (e: any) {
    if (e instanceof TenantAuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return filtersFailedResponse(e);
  }
}
