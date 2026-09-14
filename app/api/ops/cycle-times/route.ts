import { NextResponse } from "next/server";
import { loadCycleTimes } from "../../../lib/opsLib";
import { parseOpsQuery } from "../../../lib/opsQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const q = parseOpsQuery(request);
    return NextResponse.json(await loadCycleTimes(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
