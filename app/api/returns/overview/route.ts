// @ts-nocheck
import { NextResponse } from "next/server";
import { loadReturnsOverview } from "../../../lib/returnsLib";
import { parseReturnsQuery } from "../../../lib/returnsQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = Object.assign({}, parseReturnsQuery(request, scoped.salesmanScope), { companyTag: companyTag });
    return NextResponse.json(await loadReturnsOverview(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
