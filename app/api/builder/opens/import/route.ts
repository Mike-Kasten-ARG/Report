import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../../lib/auth/sessionTenant";
import { importOpened, parseOpenedImportItems, parseOpenedMap, requireOpenKind } from "../../../../lib/builderOpens";
import { MIKES_BUILDER_TAB_ID } from "../../../../lib/nav/tabs";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../../lib/http/curatedRouteError";
import { PUBLIC_SETUP_MESSAGE } from "../../../../lib/auth/setupHttpCopy";

const BUILDER_OPEN_CLIENT_400 = new Set([
  "Select a tenant",
  "kind must be dashboard or report",
  "itemId must be a dashboard or report id",
  "Sign in is required to persist last opened",
]);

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
    return curatedRouteErrorResponse(e, "builder/opens/import", {
      client400: BUILDER_OPEN_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: PUBLIC_SETUP_MESSAGE,
    });
  }
}
