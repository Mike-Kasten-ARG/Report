import { NextResponse } from "next/server";
import { requireApiTenant, requireMasterSession } from "../../../lib/auth/sessionTenant";
import { parseAgingQuery } from "../../../lib/collections/aging";
import { loadAgingCustomers } from "../../../lib/collections/loadAging";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Letters page (Coder 2): same payload as /api/collections/aging/customers with bucket= filter. */
export async function GET(request: Request) {
  try {
    const master = await requireMasterSession();
    if (!master.ok) return master.response;
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const parsed = parseAgingQuery(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const data = await loadAgingCustomers(scoped.companyTag, parsed.query);
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load letters aging filter" }, { status: 500 });
  }
}
