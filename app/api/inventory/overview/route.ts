import { NextResponse } from "next/server";
import { buildOverview, loadInventoryBundle } from "../../../lib/inventoryLib";
import { parseInventoryQuery } from "../../../lib/inventoryQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = Object.assign({}, parseInventoryQuery(request), { companyTag: companyTag });
    const bundle = await loadInventoryBundle(companyTag);
    return NextResponse.json(buildOverview(bundle, q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
