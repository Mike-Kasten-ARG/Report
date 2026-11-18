import { NextResponse } from "next/server";
import { loadCoaAlignment } from "../../../../lib/glCoaAlign";
import { requireGlRead, withGlAlign } from "../../../../lib/glScope";
import { loadAccountActivity } from "../../../../lib/glStatementLoad";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireGlRead(request);
    if (!scoped.ok) return scoped.response;
    const glNum = String(new URL(request.url).searchParams.get("item") || "").trim();
    if (!glNum) return NextResponse.json({ error: "item is required" }, { status: 400 });
    const data = await loadAccountActivity({
      request: request,
      load: scoped.load,
      glNum: glNum,
    });
    const qYear = Number(new URL(request.url).searchParams.get("year") || "") || null;
    const aligned = await loadCoaAlignment(scoped.scope, qYear);
    return NextResponse.json(withGlAlign(data, aligned.aligned));
  } catch (err: any) {
    return internalErrorResponse(err, "gl/statements/activity");
  }
}
