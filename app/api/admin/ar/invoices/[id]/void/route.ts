import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../../../lib/mcubedAr/guard";
import { arErrorResponse, idFromParams, readJsonBody } from "../../../../../../lib/mcubedAr/http";
import { voidInvoice } from "../../../../../../lib/mcubedAr/invoices";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: { id: string } }) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const body = await readJsonBody(request);
    return NextResponse.json({
      invoice: await voidInvoice(
        idFromParams(context.params),
        { reason: body.reason },
        { userId: gated.userId, username: gated.username }
      ),
    });
  } catch (err) {
    return arErrorResponse(err);
  }
}
