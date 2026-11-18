import { NextResponse } from "next/server";
import { requireApiSessionUser } from "../../../lib/auth/sessionTenant";
import {
  GROUP_DEFAULT_REPORT_API_PATH,
  allowedReportsForUser,
  findReport,
  firstReportInGroup,
  GROUP_DEFAULT_SETUP_PUBLIC,
  isGroupKey,
  isReportKey,
  listResolvedGroupDefaults,
  navGroupSection,
  resolveGroupDefault,
  resolveGroupDefaultHref,
  setGroupDefaultReport,
  clearGroupDefaultReport,
  type GroupDefaultSession,
} from "../../../lib/groupDefaultReport";
import { canAccessTab, type TabAccess } from "../../../lib/nav/tabs";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sessionOf(tenant: {
  tenantId: string;
  userId: string;
  isMaster: boolean;
  allowedTabs: string[] | null;
  hasGlAccess?: boolean;
}): GroupDefaultSession {
  return {
    tenantId: tenant.tenantId,
    userId: tenant.userId,
    isMaster: tenant.isMaster,
    allowedTabs: tenant.allowedTabs,
    hasGlAccess: tenant.hasGlAccess,
  };
}

function accessOf(tenant: { isMaster: boolean; allowedTabs: string[] | null; hasGlAccess?: boolean }): TabAccess {
  return { isMaster: tenant.isMaster, allowedTabs: tenant.allowedTabs, hasGlAccess: tenant.hasGlAccess };
}

const GROUP_DEFAULT_CLIENT_400 = new Set(["Select a tenant", "groupKey is required", "reportKey is required"]);

function setupStatus(e: unknown) {
  return curatedRouteErrorResponse(e, "nav/group-default-report", {
    client400: GROUP_DEFAULT_CLIENT_400,
    isSetup: isTodoOrPermissionSetup,
    setupCopy: GROUP_DEFAULT_SETUP_PUBLIC,
    setupExtra: { defaults: [] },
  });
}

function readGroupKey(source: { groupKey?: unknown; group_key?: unknown }): string {
  return String(source.groupKey || source.group_key || "").trim();
}

function readReportKey(source: { reportKey?: unknown; report_key?: unknown }): string {
  return String(source.reportKey || source.report_key || "").trim();
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionUser();
    if (!scoped.ok) return scoped.response;
    if (!scoped.tenant) {
      return NextResponse.json({
        defaults: [],
        path: GROUP_DEFAULT_REPORT_API_PATH,
      });
    }
    const url = new URL(request.url);
    const groupKey = String(url.searchParams.get("groupKey") || url.searchParams.get("group_key") || "").trim();
    const session = sessionOf(scoped.tenant);
    if (groupKey) {
      if (!isGroupKey(groupKey) || !navGroupSection(groupKey)) {
        return NextResponse.json({ error: "Unknown group" }, { status: 400 });
      }
      if (!canAccessTab(accessOf(scoped.tenant), groupKey)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const decided = await resolveGroupDefaultHref(session, groupKey);
      return NextResponse.json({
        groupKey: groupKey,
        reportKey: decided.reportKey,
        href: decided.href,
        path: GROUP_DEFAULT_REPORT_API_PATH,
      });
    }
    const defaults = await listResolvedGroupDefaults(session);
    return NextResponse.json({
      defaults: defaults,
      path: GROUP_DEFAULT_REPORT_API_PATH,
    });
  } catch {
    return NextResponse.json({
      defaults: [],
      path: GROUP_DEFAULT_REPORT_API_PATH,
    });
  }
}

export async function PUT(request: Request) {
  try {
    const scoped = await requireApiSessionUser();
    if (!scoped.ok) return scoped.response;
    if (!scoped.tenant) {
      return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    }
    const body = await request.json().catch(function () {
      return {};
    });
    const groupKey = readGroupKey(body);
    const reportKey = readReportKey(body);
    if (!isGroupKey(groupKey) || !navGroupSection(groupKey)) {
      return NextResponse.json({ error: "Unknown group" }, { status: 400 });
    }
    if (!isReportKey(reportKey)) {
      return NextResponse.json({ error: "reportKey is required" }, { status: 400 });
    }
    const access = accessOf(scoped.tenant);
    if (!canAccessTab(access, groupKey)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const allowed = allowedReportsForUser(groupKey, access);
    const match = findReport(allowed, reportKey);
    if (!match) {
      return NextResponse.json({ error: "Report is not allowed in this group" }, { status: 400 });
    }
    const saved = await setGroupDefaultReport({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      groupKey: groupKey,
      reportKey: match.reportKey,
    });
    return NextResponse.json({
      groupKey: saved.groupKey,
      reportKey: saved.reportKey,
      href: match.href,
      updatedAt: saved.updatedAt,
    });
  } catch (e: any) {
    return setupStatus(e);
  }
}

export async function DELETE(request: Request) {
  try {
    const scoped = await requireApiSessionUser();
    if (!scoped.ok) return scoped.response;
    if (!scoped.tenant) {
      return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    }
    const url = new URL(request.url);
    const body = await request.json().catch(function () {
      return {};
    });
    const groupKey = readGroupKey(body) || String(url.searchParams.get("groupKey") || url.searchParams.get("group_key") || "").trim();
    if (!isGroupKey(groupKey) || !navGroupSection(groupKey)) {
      return NextResponse.json({ error: "Unknown group" }, { status: 400 });
    }
    if (!canAccessTab(accessOf(scoped.tenant), groupKey)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await clearGroupDefaultReport(scoped.tenant.tenantId, scoped.tenant.userId, groupKey);
    const first = firstReportInGroup(groupKey);
    const decided = resolveGroupDefault({
      groupKey: groupKey,
      storedReportKey: null,
      access: accessOf(scoped.tenant),
    });
    return NextResponse.json({
      groupKey: groupKey,
      reportKey: null,
      href: decided.href || (first && first.href) || "/no-access",
    });
  } catch (e: any) {
    return setupStatus(e);
  }
}
