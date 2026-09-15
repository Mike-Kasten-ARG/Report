// @ts-nocheck
import { NextResponse } from "next/server";
import { loadOpenPos } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const q = parsePurchasingQuery(request);
    return NextResponse.json(await loadOpenPos(q));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
