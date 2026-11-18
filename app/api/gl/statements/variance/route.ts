import { NextResponse } from "next/server";
import { loadCoaAlignment } from "../../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../../lib/glScope";
import { parseStatementKind } from "../../../../lib/glStatement";
import { loadStatementLineDrill } from "../../../../lib/glStatementLoad";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const lineId = String(url.searchParams.get("stmtLine") || url.searchParams.get("line") || "").trim();
    if (!lineId) return NextResponse.json({ error: "stmtLine is required" }, { status: 400 });
    const data = await loadStatementLineDrill({
      request: request,
      load: scoped.load,
      tenantId: scoped.load.primaryId,
      lineId: lineId,
      kind: parseStatementKind(url.searchParams.get("kind")),
    });
    const qYear = Number(url.searchParams.get("year") || "") || null;
    const aligned = await loadCoaAlignment(scoped.scope, qYear);
    return NextResponse.json(withGlAlign(data, aligned.aligned));
  } catch (err: any) {
    return internalErrorResponse(err, "gl/statements/variance");
  }
}
