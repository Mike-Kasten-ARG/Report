import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { loadGlPeriods, parseGlQuery } from "../../../lib/glLib";
import { buildGlOverviewModel } from "../../../lib/glOverview";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = Object.assign({}, parseGlQuery(request), { companyTag: companyTag });
    const loaded = await loadGlPeriods(q.year, 2, companyTag);
    return NextResponse.json(
      buildGlOverviewModel(loaded, {
        year: q.year,
        month: q.month,
        report: q.report,
        groups: q.groups,
        item: q.item,
      })
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
