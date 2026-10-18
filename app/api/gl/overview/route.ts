import { NextResponse } from "next/server";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { loadGlPeriods, parseGlQuery } from "../../../lib/glLib";
import { buildGlOverviewModel } from "../../../lib/glOverview";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const q = parseGlQuery(request);
    const loaded = await loadGlPeriods(q.year, 2, scoped.load);
    const aligned = await loadCoaAlignment(scoped.scope, q.year);
    return NextResponse.json(
      withGlAlign(
        buildGlOverviewModel(loaded, {
          year: q.year,
          month: q.month,
          report: q.report,
          groups: q.groups,
          item: q.item,
        }),
        aligned.aligned
      )
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
