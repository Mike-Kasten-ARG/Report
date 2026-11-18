import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { getDashboard } from "../../../lib/dashboards";
import { requireDashboardId } from "../../../lib/dashboardBuilder/contract";
import {
  HOME_SCREEN_API_PATH,
  OVERVIEW_HREF,
  clearHomeDashboard,
  homeDashboardDbSetupError,
  homeDashboardHref,
  resolvePostLoginHref,
  setHomeDashboard,
} from "../../../lib/homeDashboard";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function setupStatus(e: any) {
  const msg = e && e.message ? String(e.message) : "Failed to load home screen";
  if (msg === "Select a tenant" || /dashboardId must/i.test(msg)) {
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  if (msg.indexOf("TODO(backend)") === 0) {
    return NextResponse.json({ error: homeDashboardDbSetupError(e), href: OVERVIEW_HREF, dashboardId: null }, { status: 503 });
  }
  return internalErrorResponse(e, "dashboard-builder/home-screen");
}

export async function GET() {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const decided = await resolvePostLoginHref({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      isMaster: scoped.tenant.isMaster,
      allowedTabs: scoped.tenant.allowedTabs,
    });
    return NextResponse.json({
      dashboardId: decided.dashboardId,
      href: decided.href,
      path: HOME_SCREEN_API_PATH,
    });
  } catch {
    return NextResponse.json({
      dashboardId: null,
      href: OVERVIEW_HREF,
      path: HOME_SCREEN_API_PATH,
    });
  }
}

export async function PUT(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const dashboardId = requireDashboardId(body);
    const dashboard = await getDashboard(scoped.tenant.tenantId, dashboardId, scoped.tenant.userId);
    if (!dashboard || dashboard.layout.archived === true) {
      return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
    }
    const saved = await setHomeDashboard({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      dashboardId: dashboard.id,
    });
    return NextResponse.json({
      dashboardId: saved.dashboardId,
      updatedAt: saved.updatedAt,
      href: homeDashboardHref(saved.dashboardId),
    });
  } catch (e: any) {
    return setupStatus(e);
  }
}

export async function DELETE() {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    await clearHomeDashboard(scoped.tenant.tenantId, scoped.tenant.userId);
    return NextResponse.json({
      dashboardId: null,
      href: OVERVIEW_HREF,
    });
  } catch (e: any) {
    return setupStatus(e);
  }
}
