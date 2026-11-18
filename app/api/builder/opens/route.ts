import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { listOpenedAt, markOpened, normalizeOpenKind } from "../../../lib/builderOpens";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";
import { PUBLIC_SETUP_MESSAGE } from "../../../lib/auth/setupHttpCopy";

const BUILDER_OPEN_CLIENT_400 = new Set([
  "Select a tenant",
  "kind must be dashboard or report",
  "itemId must be a dashboard or report id",
  "Sign in is required to persist last opened",
]);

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
    return curatedRouteErrorResponse(e, "builder/opens", {
      client400: BUILDER_OPEN_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: PUBLIC_SETUP_MESSAGE,
    });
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
    return curatedRouteErrorResponse(e, "builder/opens", {
      client400: BUILDER_OPEN_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: PUBLIC_SETUP_MESSAGE,
    });
  }
}
