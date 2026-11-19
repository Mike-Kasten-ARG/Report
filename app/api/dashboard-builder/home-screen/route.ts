import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { getDashboard } from "../../../lib/dashboards";
import { requireDashboardId } from "../../../lib/dashboardBuilder/contract";
import {
  HOME_SCREEN_API_PATH,
  OVERVIEW_HREF,
  clearHomeDashboard,
  HOME_DASHBOARD_SETUP_PUBLIC,
  homeDashboardHref,
  resolvePostLoginHref,
  setHomeDashboard,
} from "../../../lib/homeDashboard";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HOME_SCREEN_CLIENT_400 = new Set(["Select a tenant", "dashboardId must be a dashboard id"]);

function setupStatus(e: unknown) {
  return curatedRouteErrorResponse(e, "dashboard-builder/home-screen", {
    client400: HOME_SCREEN_CLIENT_400,
    isSetup: isTodoOrPermissionSetup,
    setupCopy: HOME_DASHBOARD_SETUP_PUBLIC,
    setupExtra: { href: OVERVIEW_HREF, dashboardId: null },
  });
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
