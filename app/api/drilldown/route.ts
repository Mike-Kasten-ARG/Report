import { NextResponse } from "next/server";
import { loadDrilldown } from "../../lib/loadDrilldown";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const data = await loadDrilldown(request);
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
