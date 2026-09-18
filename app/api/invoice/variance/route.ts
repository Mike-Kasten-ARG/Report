import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { parseYearMonth } from "../../../lib/db";
import { parseVarianceBy, parseVarianceCompare } from "../../../lib/invoiceVariance";
import { loadInvoiceVarianceRollup } from "../../../lib/invoiceVarianceLoad";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const parsed = parseYearMonth(request);
    const data = await loadInvoiceVarianceRollup({
      companyTag: scoped.companyTag,
      compare: parseVarianceCompare(searchParams.get("compare")),
      by: parseVarianceBy(searchParams.get("by")),
      year: parsed.year,
      month: parsed.month,
      salesman: parsed.salesman,
      branch: parsed.branch,
      productLine: parsed.productLine,
      priceGroup: parsed.priceGroup,
    });
    return NextResponse.json({
      partial: "core",
      compare: data.windows.compare,
      by: data.by,
      windows: data.windows,
      rows: data.rows,
      truncated: data.truncated,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error && error.message ? error.message : "Variance failed" }, { status: 500 });
  }
}
