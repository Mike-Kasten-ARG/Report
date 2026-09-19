import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { emptyMapping, parseStatementKind } from "../../../../lib/glStatement";
import { loadActiveStatementLayout, saveActiveStatementLayout } from "../../../../lib/glStatement/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant && scoped.tenant.tenantId;
    if (!tenantId) return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    const kind = parseStatementKind(new URL(request.url).searchParams.get("kind"));
    const saved = await loadActiveStatementLayout(tenantId, kind);
    return NextResponse.json(saved || { kind: kind, name: "", mapping: emptyMapping(), saved: false });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load layout" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant && scoped.tenant.tenantId;
    if (!tenantId) return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    const body = await request.json();
    const kind = parseStatementKind(body && body.kind);
    const saved = await saveActiveStatementLayout({
      tenantId: tenantId,
      kind: kind,
      name: String((body && body.name) || ""),
      mapping: (body && body.mapping) || emptyMapping(),
    });
    return NextResponse.json(saved);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to save layout" }, { status: 500 });
  }
}
