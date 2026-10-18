import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../../../lib/mcubedAr/guard";
import { arErrorResponse, idFromParams } from "../../../../../../lib/mcubedAr/http";
import { undoInvoicePaid } from "../../../../../../lib/mcubedAr/invoices";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: { id: string } }) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    return NextResponse.json(
      await undoInvoicePaid(idFromParams(context.params), {
        userId: gated.userId,
        username: gated.username,
      })
    );
  } catch (err) {
    return arErrorResponse(err);
  }
}
