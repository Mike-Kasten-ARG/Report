import { NextResponse } from "next/server";
import { buildOverview, loadInventoryBundle } from "../../../lib/inventoryLib";
import { parseInventoryQuery } from "../../../lib/inventoryQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const q = parseInventoryQuery(request);
    const bundle = await loadInventoryBundle();
    return NextResponse.json(buildOverview(bundle, q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
