import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import type { SessionTenant } from "../../../lib/auth/sessionTenant";
import { canAccessTab } from "../../../lib/nav/tabs";
import { currentMonthKey, monthLabel } from "../../../lib/mom/clock";
import { captureTenantSection } from "../../../lib/mom/run";
import { dashboardPayload } from "../../../lib/mom/payload";
import { isMomSetupError, MOM_SETUP_PUBLIC } from "../../../lib/mom/schema";
import {
  MOM_CAPTURE_FORBIDDEN,
  applyMomReadScope,
  salesmanScopeForMomRead,
  salesmanScopeIsForced,
} from "../../../lib/mom/scope";
import { listMomSnapshots } from "../../../lib/mom/store";
import { isMomSection, sectionTitle, tabIdForMomSection, type MomSection } from "../../../lib/mom/types";
import { mergeMomSnapshotsForDashboard, presentMomDashboard } from "../../../lib/momMerge";
import { PICK_ONE_TENANT_STATUS, pickOneTenantResponseBody } from "../../../lib/tenantScopeConstants";
import { requireApiTenantScope, requireSingleTenantScope } from "../../../lib/tenant-scope";
import { publicDbSetupMessage } from "../../../lib/http/curatedRouteError";
import { internalErrorResponse } from "../../../lib/http/internalError";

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

function readTenantFromScope(scope: { tenants: Array<{ id: string; tag: string; name?: string }> }) {
  const row = scope.tenants[0];
  return {
    id: row && row.id,
    tag: row && row.tag,
    name: row && row.name,
  };
}

export async function GET(request: Request) {
  let tenant: SessionTenant | null = null;
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    tenant = scoped.tenant;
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
      const parts = await Promise.all(
        scope.tenants.map(function (row) {
          return listMomSnapshots(row.id, section).then(function (snapshots) {
            return { tag: row.tag, tenantId: row.id, snapshots: snapshots };
          });
        })
      );
      const merged = mergeMomSnapshotsForDashboard(parts, section);
      const missing = merged.missingByMonth[month] || merged.missingByMonth[currentMonthKey()] || [];
      const payload = await applyMomReadScope({
        request: request,
        tenant: tenant,
        section: section,
        payload: presentMomDashboard(section, merged.snapshots, month, true, missing),
        tenantScope: scope,
      });
      return NextResponse.json(payload);
    }
    const read = readTenantFromScope(scope);
    const snapshots = await listMomSnapshots(read.id, section);
    const payload = await applyMomReadScope({
      request: request,
      tenant: tenant,
      section: section,
      payload: dashboardPayload({
        section: section,
        snapshots: snapshots,
        selectedMonth: month,
      }),
      readTenantId: read.id,
      readCompanyTag: read.tag,
      tenantScope: scope,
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
      const empty = dashboardPayload({
        section: section,
        snapshots: [],
        selectedMonth: month,
      });
      return NextResponse.json({
        ...(tenant
          ? await applyMomReadScope({
              request: request,
              tenant: tenant,
              section: section,
              payload: empty,
              readTenantId: tenant.tenantId,
              readCompanyTag: tenant.tenantCompanyTag,
            })
          : empty),
        dbError: publicDbSetupMessage(e, "mom/snapshots", MOM_SETUP_PUBLIC),
      });
    }
    return internalErrorResponse(e, "mom/snapshots");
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
    const read = readTenantFromScope(scoped.scope);
    const salesmanScope = await salesmanScopeForMomRead(tenant, read.id);
    if (salesmanScopeIsForced(salesmanScope)) {
      return NextResponse.json({ error: MOM_CAPTURE_FORBIDDEN, locked: true }, { status: 403 });
    }
    const monthKey = currentMonthKey();
    const result = await captureTenantSection({
      request: request,
      tenantId: read.id,
      companyTag: read.tag || tenant.tenantCompanyTag,
      tenantName: read.name || tenant.tenantName,
      section: section,
      monthKey: monthKey,
      captureKind: "backfill",
      mode: "session",
    });
    if (result.status === "error") {
      return internalErrorResponse(result.error || "Capture failed", "mom/snapshots");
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
    const snapshots = await listMomSnapshots(read.id, section);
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
    return internalErrorResponse(e, "mom/snapshots");
  }
}
