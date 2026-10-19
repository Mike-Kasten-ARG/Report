import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { parseYearMonth } from "../../../lib/db";
import { loadSeasonalNoShow } from "../../../lib/seasonalNoShow";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const parsed = parseYearMonth(request);
    const result = await loadSeasonalNoShow({
      companyTag: scoped.companyTag,
      year: parsed.year,
      month: parsed.month,
      salesman: parsed.salesman,
      branch: parsed.branch,
      productLine: parsed.productLine,
      priceGroup: parsed.priceGroup,
    });
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Seasonal no-show failed" }, { status: 500 });
  }
}
