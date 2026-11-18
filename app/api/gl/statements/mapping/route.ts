import { NextResponse } from "next/server";
import { loadCoaAlignment } from "../../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../../lib/glScope";
import { parseStatementKind } from "../../../../lib/glStatement";
import { loadStatementMappingPage } from "../../../../lib/glStatementLoad";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const kind = parseStatementKind(new URL(request.url).searchParams.get("kind"));
    const data = await loadStatementMappingPage({
      request: request,
      load: scoped.load,
      tenantId: scoped.load.primaryId,
      kind: kind,
    });
    const qYear = Number(new URL(request.url).searchParams.get("year") || "") || null;
    const aligned = await loadCoaAlignment(scoped.scope, qYear);
    return NextResponse.json(withGlAlign(data, aligned.aligned));
  } catch (err: any) {
    return internalErrorResponse(err, "gl/statements/mapping");
  }
}
