import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { listOpenedAt, markOpened } from "../../../lib/builderOpens";
import {
  lastOpenedResponse,
  optionalOpenedAt,
  requireDashboardId,
} from "../../../lib/dashboardBuilder/contract";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";
import { PUBLIC_SETUP_MESSAGE } from "../../../lib/auth/setupHttpCopy";

const LAST_OPENED_CLIENT_400 = new Set([
  "Select a tenant",
  "dashboardId must be a dashboard id",
  "kind must be dashboard or report",
  "itemId must be a dashboard or report id",
]);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const opens = await listOpenedAt(scoped.tenant.tenantId, scoped.tenant.userId, "dashboard");
    return NextResponse.json(lastOpenedResponse(opens));
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "dashboard-builder/last-opened", {
      client400: LAST_OPENED_CLIENT_400,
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
    const dashboardId = requireDashboardId(body);
    const openedAt = optionalOpenedAt(body);
    const saved = await markOpened({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      kind: "dashboard",
      itemId: dashboardId,
      openedAt: openedAt,
    });
    return NextResponse.json({
      dashboardId: saved.itemId,
      lastOpenedAt: saved.openedAt,
      open: saved,
    });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "dashboard-builder/last-opened", {
      client400: LAST_OPENED_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: PUBLIC_SETUP_MESSAGE,
    });
  }
}
