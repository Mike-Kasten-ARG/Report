// @ts-nocheck
import { NextResponse } from "next/server";
import { loadPurchasingOverview } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const q = parsePurchasingQuery(request);
    return NextResponse.json(await loadPurchasingOverview(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
