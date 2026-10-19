import { NextResponse } from "next/server";
import { loadCoaAlignment } from "../../../lib/glCoaAlign";
import { parseGlQuery } from "../../../lib/glLib";
import { requireGlRead, withGlAlign } from "../../../lib/glScope";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const q = parseGlQuery(request);
    const aligned = await loadCoaAlignment(scoped.scope, q.year);
    return NextResponse.json(
      withGlAlign(
        {
          aligned: aligned.aligned,
          flagged: aligned.flagged,
          fiscalYear: aligned.fiscalYear,
          cacheKey: scoped.scope.cacheKey,
        },
        aligned.aligned
      )
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
