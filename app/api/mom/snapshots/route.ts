import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { canAccessTab } from "../../../lib/nav/tabs";
import { currentMonthKey, monthLabel } from "../../../lib/mom/clock";
import { captureTenantSection } from "../../../lib/mom/run";
import { dashboardPayload } from "../../../lib/mom/payload";
import { isMomSetupError, momDbSetupError } from "../../../lib/mom/schema";
import { listMomSnapshots } from "../../../lib/mom/store";
import { isMomSection, sectionTitle, tabIdForMomSection, type MomSection } from "../../../lib/mom/types";
import { mergeMomSnapshotsForDashboard, presentMomDashboard } from "../../../lib/momMerge";
import { PICK_ONE_TENANT_STATUS, pickOneTenantResponseBody } from "../../../lib/tenantScopeConstants";
import { requireApiTenantScope, requireSingleTenantScope, type TenantScope } from "../../../lib/tenant-scope";

function momScopeIsSalesmanRestricted(scope: TenantScope): boolean {
  const tags = scope.tenantTags || [];
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    if (!Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tag)) continue;
    if (scope.salesmanByTenant[tag] != null) return true;
  }
  return false;
}

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const runtime = "nodejs";

function parseSection(request: Request): MomSection | null {
  const url = new URL(request.url);
  const fromQuery = url.searchParams.get("section");
  if (isMomSection(fromQuery)) return fromQuery;
  return null;
}

function forbidTab(tenant: { isMaster?: boolean; allowedTabs?: string[] | null } | null, tabId: "ar-ap-dash" | "inventory-dash") {
  if (
    !canAccessTab(
      { isMaster: !!(tenant && tenant.isMaster), allowedTabs: tenant ? tenant.allowedTabs : null },
      tabId
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const section = parseSection(request);
    if (!section) {
      return NextResponse.json({ error: "section must be ar, ap, or inventory" }, { status: 400 });
    }
    const tabId = tabIdForMomSection(section);
    const forbidden = forbidTab(scoped.tenant, tabId);
    if (forbidden) return forbidden;
    const url = new URL(request.url);
    const month = String(url.searchParams.get("month") || "").trim();
    const scope = scoped.scope;
    if (scope.mode === "combined" && scope.tenants.length > 1) {
      if (section === "inventory") {
        const single = requireSingleTenantScope(scope);
        if (!single.ok) return single.response;
      }
      if (momScopeIsSalesmanRestricted(scope)) {
        const single = requireSingleTenantScope(scope);
        if (!single.ok) return single.response;
      }
      const parts = await Promise.all(
        scope.tenants.map(function (tenant) {
          return listMomSnapshots(tenant.id, section).then(function (snapshots) {
            return { tag: tenant.tag, tenantId: tenant.id, snapshots: snapshots };
          });
        })
      );
      const merged = mergeMomSnapshotsForDashboard(parts, section);
      const missing = merged.missingByMonth[month] || merged.missingByMonth[currentMonthKey()] || [];
      return NextResponse.json(presentMomDashboard(section, merged.snapshots, month, true, missing));
    }
    const tenantId = scope.tenants[0] && scope.tenants[0].id;
    const snapshots = await listMomSnapshots(tenantId, section);
    const payload = dashboardPayload({
      section: section,
      snapshots: snapshots,
      selectedMonth: month,
    });
    return NextResponse.json(payload);
  } catch (e: any) {
    if (isMomSetupError(e)) {
      const url = new URL(request.url);
      const month = String(url.searchParams.get("month") || "").trim();
      const section = parseSection(request);
      if (!section) {
        return NextResponse.json({ error: "section must be ar, ap, or inventory" }, { status: 400 });
      }
      return NextResponse.json({
        ...dashboardPayload({
          section: section,
          snapshots: [],
          selectedMonth: month,
        }),
        dbError: momDbSetupError(e),
      });
    }
    return NextResponse.json({ error: e && e.message ? e.message : "MoM snapshots failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const single = requireSingleTenantScope(scoped.scope);
    if (!single.ok) return single.response;
    const tenant = scoped.tenant;
    if (!tenant) return NextResponse.json(pickOneTenantResponseBody(), { status: PICK_ONE_TENANT_STATUS });
    let section = parseSection(request);
    if (!section) {
      const body = await request.json().catch(function () {
        return {};
      });
      const raw = body && (body as { section?: unknown }).section;
      if (isMomSection(raw)) section = raw;
    }
    if (!section) {
      return NextResponse.json({ error: "section must be ar, ap, or inventory" }, { status: 400 });
    }
    const tabId = tabIdForMomSection(section);
    const forbidden = forbidTab(tenant, tabId);
    if (forbidden) return forbidden;
    const monthKey = currentMonthKey();
    const result = await captureTenantSection({
      request: request,
      tenantId: scoped.scope.tenants[0].id,
      companyTag: scoped.scope.tenants[0].tag || tenant.tenantCompanyTag,
      tenantName: scoped.scope.tenants[0].name || tenant.tenantName,
      section: section,
      monthKey: monthKey,
      captureKind: "backfill",
      mode: "session",
    });
    if (result.status === "error") {
      return NextResponse.json({ ok: false, error: result.error || "Capture failed" }, { status: 500 });
    }
    const actor = auditActorFromTenant(tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.MOM_SNAPSHOT_CAPTURE,
      entityType: "mom_snapshot",
      entityId: section + ":" + monthKey,
      summary:
        (result.status === "inserted" ? "Captured " : "MoM snapshot already exists for ") +
        sectionTitle(section) +
        " " +
        monthLabel(monthKey),
      after: {
        section: section,
        monthKey: monthKey,
        status: result.status,
        captureKind: "backfill",
      },
    });
    const snapshots = await listMomSnapshots(scoped.scope.tenants[0].id, section);
    return NextResponse.json({
      ok: true,
      status: result.status,
      dashboard: dashboardPayload({
        section: section,
        snapshots: snapshots,
        selectedMonth: monthKey,
      }),
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e && e.message ? e.message : "Backfill failed" }, { status: 500 });
  }
}
