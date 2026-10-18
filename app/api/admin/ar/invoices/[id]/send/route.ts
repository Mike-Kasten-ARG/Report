import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../../../lib/mcubedArRun/requireMcubedArAdmin";
import { sendEndpointBody, sendInvoiceExplicit } from "../../../../../../lib/mcubedArRun/send";
import { createPostgresStore } from "../../../../../../lib/mcubedArRun/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function invoiceIdFrom(params: { id?: string }) {
  return String((params && params.id) || "").trim();
}

export async function POST(_request: Request, context: { params: { id: string } }) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  const invoiceId = invoiceIdFrom(context.params);
  if (!invoiceId) return NextResponse.json({ error: "Invoice id is required" }, { status: 400 });
  try {
    const result = await sendInvoiceExplicit({
      invoiceId: invoiceId,
      store: createPostgresStore(),
    });
    if (!result.ok) {
      return NextResponse.json(
        result.email ? { error: result.error, email: sendEndpointBody(result.email).email } : { error: result.error },
        { status: result.status }
      );
    }
    return NextResponse.json(sendEndpointBody(result.email));
  } catch (e: unknown) {
    const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "Send failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
