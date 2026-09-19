import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { layoutLineChoices, parseStatementKind } from "../../../../lib/glStatement";
import { loadStatementMappingPage } from "../../../../lib/glStatementLoad";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const kind = parseStatementKind(new URL(request.url).searchParams.get("kind"));
    const data = await loadStatementMappingPage({
      request: request,
      companyTag: scoped.companyTag,
      tenantId: scoped.tenant && scoped.tenant.tenantId,
      kind: kind,
    });
    return NextResponse.json(Object.assign({}, data, { choices: layoutLineChoices(kind) }));
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load mapping" }, { status: 500 });
  }
}
