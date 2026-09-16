import { NextResponse } from "next/server";
import { respondAgingCustomers } from "../../../../../../lib/collections/agingApi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: { id: string } };

/** Alias of GET /api/collections/aging/customers?bucket=:id */
export async function GET(request: Request, ctx: Ctx) {
  try {
    return await respondAgingCustomers(request, ctx.params && ctx.params.id);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging customers" }, { status: 500 });
  }
}
