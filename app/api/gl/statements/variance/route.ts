import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { parseStatementKind } from "../../../../lib/glStatement";
import { loadStatementLineDrill } from "../../../../lib/glStatementLoad";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const lineId = String(url.searchParams.get("stmtLine") || url.searchParams.get("line") || "").trim();
    if (!lineId) return NextResponse.json({ error: "stmtLine is required" }, { status: 400 });
    const data = await loadStatementLineDrill({
      request: request,
      companyTag: scoped.companyTag,
      tenantId: scoped.tenant && scoped.tenant.tenantId,
      lineId: lineId,
      kind: parseStatementKind(url.searchParams.get("kind")),
    });
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load variance drill" }, { status: 500 });
  }
}
