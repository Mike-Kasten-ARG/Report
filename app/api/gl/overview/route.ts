import { NextResponse } from "next/server";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { parseGlQuery } from "../../../lib/glLib";
import { buildGlOverviewModel } from "../../../lib/glOverview";
import { loadGlPeriodsForScope } from "../../../lib/glTenantScope";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = Object.assign({}, parseGlQuery(request), {
      companyTag: scoped.scope.mode === "single" ? scoped.scope.primary.tag : null,
    });
    const loaded = await loadGlPeriodsForScope(q.year, 2, scoped.scope);
    const model = buildGlOverviewModel(loaded, {
      year: q.year,
      month: q.month,
      report: q.report,
      groups: q.groups,
      item: q.item,
    });
    return NextResponse.json(
      Object.assign({}, model, {
        alignmentBanner: loaded.alignmentBanner,
      })
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
