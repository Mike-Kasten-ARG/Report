import { NextResponse } from "next/server";
import { requireApiTenantTab } from "../../../lib/auth/sessionTenant";
import { mikes360LoadMode, scoped360SalesmanFromParams } from "../../../lib/mikes360/assemble";
import { loadProduct360 } from "../../../lib/mikes360/product360";
import { MIKES_360_TAB_ID } from "../../../lib/nav/tabs";
import { resolveDemoProductLineFilter } from "../../../lib/demo/resolveIdentityFilter";
import { parseProductFilter } from "../../../lib/productFilter";
import { demoJson } from "../../../lib/demo/session";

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
    const skuFilter = parseProductFilter(searchParams);
    const data = await loadProduct360({
      request: request,
      companyTag: scoped.companyTag,
      year: filterText(searchParams.get("year")),
      month: filterText(searchParams.get("month")),
      salesman: scoped360SalesmanFromParams(searchParams, scoped.salesmanScope),
      salesmanScope: scoped.salesmanScope,
      branch: filterText(searchParams.get("branch")),
      productLine: String(await resolveDemoProductLineFilter(filterText(searchParams.get("productLine")), scoped.companyTag) || "all"),
      priceGroup: String(await resolveDemoProductLineFilter(filterText(searchParams.get("priceGroup")), scoped.companyTag) || "all"),
      product: String(skuFilter.product || ""),
      productTenant: skuFilter.productTenant,
      skipNarrative: searchParams.get("skipNarrative") !== "0",
      mode: mikes360LoadMode(searchParams),
    });
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? String(e.message) : "Product 360 failed" }, { status: 500 });
  }
}
