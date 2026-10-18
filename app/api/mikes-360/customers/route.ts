import { NextResponse } from "next/server";
import { requireApiTenantTab } from "../../../lib/auth/sessionTenant";
import { listTopCustomersLite, searchCustomersLite } from "../../../lib/mikes360/lists";
import { MIKES_360_TAB_ID } from "../../../lib/nav/tabs";
import { demoJson, sessionDemoEnabled } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const runtime = "nodejs";

/**
 * Search-first Customer 360 pick list.
 * ?mode=top — small top-accounts set.
 * ?q= — name / customer # search. Never returns the full customer universe.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantTab(request, MIKES_360_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const mode = String(searchParams.get("mode") || "").trim().toLowerCase();
    if (mode === "top") {
      const customers = await listTopCustomersLite(request, scoped.companyTag, scoped.salesmanScope);
      return demoJson({ customers: customers, mode: "top" });
    }
    const q = String(searchParams.get("q") || "").trim();
    const demoMode = await sessionDemoEnabled();
    const customers = await searchCustomersLite(
      request,
      scoped.companyTag,
      q,
      searchParams.get("limit"),
      scoped.salesmanScope,
      demoMode
    );
    return demoJson({ customers: customers, mode: "search", q: q });
  } catch (e: any) {
    return NextResponse.json(
      { error: e && e.message ? String(e.message) : "Customer search failed" },
      { status: 500 }
    );
  }
}
