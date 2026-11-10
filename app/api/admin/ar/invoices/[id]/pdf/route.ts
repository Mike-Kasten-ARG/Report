import { NextResponse } from "next/server";
import { getInvoice, requireMcubedArAdmin } from "../../../../../../lib/mcubedAr";
import { arErrorResponse, idFromParams } from "../../../../../../lib/mcubedAr/http";
import { buildInvoicePdf, invoicePdfFilename } from "../../../../../../lib/mcubedArRun/document";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: { id: string } }) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const invoiceId = idFromParams(context.params);
    const invoice = await getInvoice(invoiceId);
    if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    const pdf = buildInvoicePdf(invoice);
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline; filename=\"" + invoicePdfFilename(invoice) + "\"",
      },
    });
  } catch (err) {
    return arErrorResponse(err);
  }
}
