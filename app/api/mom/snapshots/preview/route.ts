import { NextResponse } from "next/server";
import { canAccessTab } from "../../../../lib/nav/tabs";
import { ALL_TENANTS_LABEL } from "../../../../lib/tenantScopeConstants";
import { buildMomPreviewSvg } from "../../../../lib/mom/preview";
import { getMomPreviewSvg, listMomSnapshots } from "../../../../lib/mom/store";
import { isMomSection, tabIdForMomSection } from "../../../../lib/mom/types";
import { mergeMomSnapshotsForDashboard } from "../../../../lib/momMerge";
import { requireApiTenantScope, requireSingleTenantScope, type TenantScope } from "../../../../lib/tenant-scope";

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
      const svg = buildMomPreviewSvg({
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
    const tenantId = scope.tenants[0] && scope.tenants[0].id;
    const svg = await getMomPreviewSvg(tenantId, section, month);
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
    return NextResponse.json({ error: e && e.message ? e.message : "Preview failed" }, { status: 500 });
  }
}
