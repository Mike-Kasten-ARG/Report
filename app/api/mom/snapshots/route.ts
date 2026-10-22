import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireApiSessionTenant, type SessionTenant } from "../../../lib/auth/sessionTenant";
import { canAccessTab } from "../../../lib/nav/tabs";
import { currentMonthKey, monthLabel } from "../../../lib/mom/clock";
import { captureTenantSection } from "../../../lib/mom/run";
import { dashboardPayload } from "../../../lib/mom/payload";
import { isMomSetupError, momDbSetupError } from "../../../lib/mom/schema";
import {
  MOM_CAPTURE_FORBIDDEN,
  applyMomReadScope,
  salesmanScopeForMomRead,
  salesmanScopeIsForced,
} from "../../../lib/mom/scope";
import { listMomSnapshots } from "../../../lib/mom/store";
import { isMomSection, sectionTitle, tabIdForMomSection, type MomSection } from "../../../lib/mom/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const runtime = "nodejs";

function parseSection(request: Request): MomSection | null {
  const url = new URL(request.url);
  const fromQuery = url.searchParams.get("section");
  if (isMomSection(fromQuery)) return fromQuery;
  return null;
}

export async function GET(request: Request) {
  let tenant: SessionTenant | null = null;
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    tenant = scoped.tenant;
    const section = parseSection(request);
    if (!section) {
      return NextResponse.json({ error: "section must be ar, ap, or inventory" }, { status: 400 });
    }
    const tabId = tabIdForMomSection(section);
    if (!canAccessTab({ isMaster: tenant.isMaster, allowedTabs: tenant.allowedTabs }, tabId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const url = new URL(request.url);
    const month = String(url.searchParams.get("month") || "").trim();
    const snapshots = await listMomSnapshots(tenant.tenantId, section);
    const payload = await applyMomReadScope({
      request: request,
      tenant: tenant,
      section: section,
      payload: dashboardPayload({
        section: section,
        snapshots: snapshots,
        selectedMonth: month,
      }),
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
            })
          : empty),
        dbError: momDbSetupError(e),
      });
    }
    return NextResponse.json({ error: e && e.message ? e.message : "MoM snapshots failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const tenant = scoped.tenant;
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
    if (!canAccessTab({ isMaster: tenant.isMaster, allowedTabs: tenant.allowedTabs }, tabId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const salesmanScope = await salesmanScopeForMomRead(tenant);
    if (salesmanScopeIsForced(salesmanScope)) {
      return NextResponse.json({ error: MOM_CAPTURE_FORBIDDEN, locked: true }, { status: 403 });
    }
    const monthKey = currentMonthKey();
    const result = await captureTenantSection({
      request: request,
      tenantId: tenant.tenantId,
      companyTag: tenant.tenantCompanyTag,
      tenantName: tenant.tenantName,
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
    const snapshots = await listMomSnapshots(tenant.tenantId, section);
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
