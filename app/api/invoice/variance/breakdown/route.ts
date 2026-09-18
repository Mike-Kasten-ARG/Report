import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { parseYearMonth } from "../../../../lib/db";
import { parseVarianceBy, parseVarianceCompare } from "../../../../lib/invoiceVariance";
import { loadInvoiceVarianceBreakdown } from "../../../../lib/invoiceVarianceLoad";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const entityId = String(searchParams.get("id") || searchParams.get("entity") || "").trim();
    if (!entityId) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const parsed = parseYearMonth(request);
    const data = await loadInvoiceVarianceBreakdown({
      companyTag: scoped.companyTag,
      compare: parseVarianceCompare(searchParams.get("compare")),
      by: parseVarianceBy(searchParams.get("by")),
      year: parsed.year,
      month: parsed.month,
      salesman: parsed.salesman,
      branch: parsed.branch,
      productLine: parsed.productLine,
      priceGroup: parsed.priceGroup,
      entityId: entityId,
    });
    return NextResponse.json({
      partial: "breakdown",
      compare: data.windows.compare,
      by: data.by,
      entityId: data.entityId,
      windows: data.windows,
      products: data.breakdown.products,
      productLines: data.breakdown.productLines,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error && error.message ? error.message : "Variance breakdown failed" }, { status: 500 });
  }
}
