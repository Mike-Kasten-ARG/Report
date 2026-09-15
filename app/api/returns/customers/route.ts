// @ts-nocheck
import { NextResponse } from "next/server";
import { loadReturnCustomers } from "../../../lib/returnsLib";
import { parseReturnsQuery } from "../../../lib/returnsQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const q = parseReturnsQuery(request);
    return NextResponse.json(await loadReturnCustomers(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
