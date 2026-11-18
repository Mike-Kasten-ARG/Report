import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { listOpenedAt, markOpened } from "../../../lib/builderOpens";
import {
  lastOpenedResponse,
  optionalOpenedAt,
  requireDashboardId,
} from "../../../lib/dashboardBuilder/contract";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const opens = await listOpenedAt(scoped.tenant.tenantId, scoped.tenant.userId, "dashboard");
    return NextResponse.json(lastOpenedResponse(opens));
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to list last opened";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "dashboard-builder/last-opened");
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
    const msg = e && e.message ? String(e.message) : "Failed to mark last opened";
    if (msg === "Select a tenant" || /dashboardId must|kind must|itemId must/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "dashboard-builder/last-opened");
  }
}
