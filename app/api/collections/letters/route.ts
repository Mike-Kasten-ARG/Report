import { NextResponse } from "next/server";
import { respondAgingCustomers } from "../../../lib/collections/agingApi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Letters page can also call /api/collections/aging/customers?bucket= */
export async function GET(request: Request) {
  try {
    return await respondAgingCustomers(request);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load letters aging filter" }, { status: 500 });
  }
}
