import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { listOpenedAt, markOpened, normalizeOpenKind } from "../../../lib/builderOpens";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const kind = normalizeOpenKind(url.searchParams.get("kind"));
    const opens = await listOpenedAt(scoped.tenant.tenantId, scoped.tenant.userId, kind || undefined);
    return NextResponse.json({ opens: opens });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to list last opened";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "builder/opens");
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await markOpened({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      kind: body && body.kind,
      itemId: body && (body.itemId || body.id),
      openedAt: body && (body.openedAt != null ? body.openedAt : undefined),
    });
    return NextResponse.json({ open: saved });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to mark last opened";
    if (msg === "Select a tenant" || /kind must|itemId must/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "builder/opens");
  }
}
