import { NextResponse } from "next/server";
import { buildInvoicePdf, invoicePdfFilename } from "../../../../../../lib/mcubedArRun/document";
import { requireMcubedArAdmin } from "../../../../../../lib/mcubedArRun/requireMcubedArAdmin";
import { createPostgresStore } from "../../../../../../lib/mcubedArRun/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function invoiceIdFrom(params: { id?: string }) {
  return String((params && params.id) || "").trim();
}

export async function GET(_request: Request, context: { params: { id: string } }) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  const invoiceId = invoiceIdFrom(context.params);
  if (!invoiceId) return NextResponse.json({ error: "Invoice id is required" }, { status: 400 });
  try {
    const store = createPostgresStore();
    const invoice = await store.findInvoice(invoiceId);
    if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    const pdf = buildInvoicePdf(invoice);
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline; filename=\"" + invoicePdfFilename(invoice) + "\"",
      },
    });
  } catch (e: unknown) {
    const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "PDF failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
