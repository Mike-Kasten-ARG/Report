import { NextResponse } from "next/server";
import { tenantUiLabel } from "../../../../lib/auth/tenantFilter";
import { canAccessTab } from "../../../../lib/nav/tabs";
import { ALL_TENANTS_LABEL } from "../../../../lib/tenantScopeConstants";
import { MOM_LOCKED_REASON, momPreviewForRestrictedRead } from "../../../../lib/mom/scope";
import { buildMomPreviewSvg } from "../../../../lib/mom/preview";
import { getMomPreviewSvg, listMomSnapshots } from "../../../../lib/mom/store";
import { isMomSection, tabIdForMomSection } from "../../../../lib/mom/types";
import { mergeMomSnapshotsForDashboard } from "../../../../lib/momMerge";
import { requireApiTenantScope, requireSingleTenantScope } from "../../../../lib/tenant-scope";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const tenant = scoped.tenant;
    const url = new URL(request.url);
    const section = url.searchParams.get("section");
    const month = String(url.searchParams.get("month") || "").trim();
    if (!isMomSection(section) || !month) {
      return NextResponse.json({ error: "section and month are required" }, { status: 400 });
    }
    const tabId = tabIdForMomSection(section);
    if (!canAccessTab({ isMaster: !!(tenant && tenant.isMaster), allowedTabs: tenant ? tenant.allowedTabs : null }, tabId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const scope = scoped.scope;
    const read = scope.tenants[0];
    const gated = await momPreviewForRestrictedRead({
      request: request,
      tenant: tenant,
      section: section,
      monthKey: month,
      tenantName: tenant
        ? tenantUiLabel({
            tenantName: tenant.tenantName,
            tenantCompanyTag: (read && read.tag) || tenant.tenantCompanyTag,
          })
        : ALL_TENANTS_LABEL,
      readTenantId: read && read.id,
      readCompanyTag: read && read.tag,
      tenantScope: scope,
    });
    if (gated.kind === "locked") {
      return NextResponse.json({ error: MOM_LOCKED_REASON, locked: true }, { status: 403 });
    }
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
      let selected = null;
      for (let i = 0; i < merged.snapshots.length; i++) {
        if (merged.snapshots[i].monthKey === month) {
          selected = merged.snapshots[i];
          break;
        }
      }
      if (!selected) {
        return NextResponse.json({ error: "No preview" }, { status: 404 });
      }
      const svg =
        gated.kind === "svg"
          ? gated.svg
          : buildMomPreviewSvg({
              section: section,
              monthKey: month,
              tenantName: ALL_TENANTS_LABEL,
              kpis: selected.kpis,
              captureKind: selected.captureKind,
            });
      return new NextResponse(svg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "private, max-age=60",
        },
      });
    }
    const svg =
      gated.kind === "svg"
        ? gated.svg
        : await getMomPreviewSvg(read && read.id, section, month);
    if (!svg) {
      return NextResponse.json({ error: "No preview" }, { status: 404 });
    }
    return new NextResponse(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (e: any) {
    return internalErrorResponse(e, "mom/snapshots/preview");
  }
}
