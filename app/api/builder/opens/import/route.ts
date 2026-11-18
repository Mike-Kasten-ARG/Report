import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../../lib/auth/sessionTenant";
import { importOpened, parseOpenedImportItems, parseOpenedMap, requireOpenKind } from "../../../../lib/builderOpens";
import { MIKES_BUILDER_TAB_ID } from "../../../../lib/nav/tabs";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    let items = parseOpenedImportItems(body && body.items, body && body.kind);
    if (!items.length && body && body.map && typeof body.map === "object") {
      const kind = requireOpenKind(body.kind);
      const map = parseOpenedMap(body.map);
      const ids = Object.keys(map);
      items = ids.map(function (id) {
        return { kind: kind, itemId: id, openedAt: map[id] };
      });
    }
    const opens = await importOpened({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      items: items,
    });
    return NextResponse.json({ imported: opens.length, opens: opens });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to import last opened";
    if (msg === "Select a tenant" || /kind must|itemId must/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "builder/opens/import");
  }
}
