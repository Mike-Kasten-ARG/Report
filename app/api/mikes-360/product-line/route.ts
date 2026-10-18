import { NextResponse } from "next/server";
import { requireApiTenantTab } from "../../../lib/auth/sessionTenant";
import { parseDimensionFilters } from "../../../lib/dimensionFilters";
import { resolveDemoProductLineFilter } from "../../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../../lib/demo/session";
import { mikes360LoadMode, scoped360SalesmanFromParams } from "../../../lib/mikes360/assemble";
import { loadProductLine360 } from "../../../lib/mikes360/productLine360";
import { MIKES_360_TAB_ID } from "../../../lib/nav/tabs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

function filterText(value: string | null) {
  return String(value || "all");
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantTab(request, MIKES_360_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const dims = parseDimensionFilters(searchParams);
    const rawLine = dims.productLines.length === 1 ? dims.productLines[0] : "";
    const productLine = rawLine ? String(await resolveDemoProductLineFilter(rawLine, scoped.companyTag) || "") : "";
    const priceGroup = String(await resolveDemoProductLineFilter(dims.priceGroup || "all", scoped.companyTag) || "all");
    const data = await loadProductLine360({
      request: request,
      companyTag: scoped.companyTag,
      year: filterText(searchParams.get("year")),
      month: filterText(searchParams.get("month")),
      salesman: scoped360SalesmanFromParams(searchParams, scoped.salesmanScope),
      salesmanScope: scoped.salesmanScope,
      branch: filterText(searchParams.get("branch")),
      productLine: productLine,
      priceGroup: priceGroup,
      skipNarrative: searchParams.get("skipNarrative") !== "0",
      mode: mikes360LoadMode(searchParams),
    });
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? String(e.message) : "Product Line 360 failed" }, { status: 500 });
  }
}
