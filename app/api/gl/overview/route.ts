import { NextResponse } from "next/server";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { parseGlQuery } from "../../../lib/glLib";
import { buildGlOverviewModel } from "../../../lib/glOverview";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";
import { loadGlPeriodsForScope } from "../../../lib/glTenantScope";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateGlOverview } from "../../../lib/whatIf/restate";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const q = parseGlQuery(request);
    const loaded = await loadGlPeriodsForScope(q.year, 2, scoped.load);
    const aligned = await loadCoaAlignment(scoped.scope, q.year);
    const scales = await loadWhatIfScales(request);
    const payload = withGlAlign(
      Object.assign(
        {},
        buildGlOverviewModel(loaded, {
          year: q.year,
          month: q.month,
          report: q.report,
          groups: q.groups,
          item: q.item,
        }),
        { alignmentBanner: loaded.alignmentBanner }
      ),
      aligned.aligned
    );
    return NextResponse.json(scales ? restateGlOverview(payload, scales.scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "gl/overview");
  }
}
