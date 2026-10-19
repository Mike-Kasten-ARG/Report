import { NextResponse } from "next/server";
import { tenantUiLabel } from "../../../../lib/auth/tenantFilter";
import { requireApiSessionTenant } from "../../../../lib/auth/sessionTenant";
import { canAccessTab } from "../../../../lib/nav/tabs";
import { MOM_LOCKED_REASON, momPreviewForRestrictedRead } from "../../../../lib/mom/scope";
import { getMomPreviewSvg } from "../../../../lib/mom/store";
import { isMomSection, tabIdForMomSection } from "../../../../lib/mom/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const tenant = scoped.tenant;
    const url = new URL(request.url);
    const section = url.searchParams.get("section");
    const month = String(url.searchParams.get("month") || "").trim();
    if (!isMomSection(section) || !month) {
      return NextResponse.json({ error: "section and month are required" }, { status: 400 });
    }
    const tabId = tabIdForMomSection(section);
    if (!canAccessTab({ isMaster: tenant.isMaster, allowedTabs: tenant.allowedTabs }, tabId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const gated = await momPreviewForRestrictedRead({
      request: request,
      tenant: tenant,
      section: section,
      monthKey: month,
      tenantName: tenantUiLabel({
        tenantName: tenant.tenantName,
        tenantCompanyTag: tenant.tenantCompanyTag,
      }),
    });
    if (gated.kind === "locked") {
      return NextResponse.json({ error: MOM_LOCKED_REASON, locked: true }, { status: 403 });
    }
    const svg = gated.kind === "svg" ? gated.svg : await getMomPreviewSvg(tenant.tenantId, section, month);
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
