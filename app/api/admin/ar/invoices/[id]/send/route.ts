import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../../../lib/mcubedAr";
import { arErrorResponse, idFromParams, readJsonBody } from "../../../../../../lib/mcubedAr/http";
import { sendEndpointBody, sendInvoiceExplicit } from "../../../../../../lib/mcubedArRun/send";
import { createPostgresStore } from "../../../../../../lib/mcubedArRun/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: { id: string } }) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const invoiceId = idFromParams(context.params);
    const body = await readJsonBody(request);
    const result = await sendInvoiceExplicit({
      invoiceId: invoiceId,
      store: createPostgresStore(),
      confirmResend: body.confirm === true || body.confirmResend === true,
    });
    if (!result.ok) {
      if (result.status >= 500) {
        console.error("[mcubed-ar]", result.error);
        return NextResponse.json({ error: "Request failed" }, { status: 500 });
      }
      return NextResponse.json(
        result.email ? { error: result.error, email: sendEndpointBody(result.email).email } : { error: result.error },
        { status: result.status }
      );
    }
    return NextResponse.json(sendEndpointBody(result.email));
  } catch (err) {
    return arErrorResponse(err);
  }
}
