import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr/guard";
import { arErrorResponse, readJsonBody } from "../../../../lib/mcubedAr/http";
import { createPayable, listPayables } from "../../../../lib/mcubedAr/payables";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    return NextResponse.json({ rows: await listPayables() });
  } catch (err) {
    return arErrorResponse(err);
  }
}

export async function POST(request: Request) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const body = await readJsonBody(request);
    const payable = await createPayable(
      {
        paidDate: body.paidDate,
        payee: body.payee,
        amountCents: body.amountCents,
        memo: body.memo,
      },
      { userId: gated.userId, username: gated.username }
    );
    return NextResponse.json({ payable });
  } catch (err) {
    return arErrorResponse(err);
  }
}
