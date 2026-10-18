import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr/guard";
import { arErrorResponse, readJsonBody } from "../../../../lib/mcubedAr/http";
import { createManualInvoice, listInvoices } from "../../../../lib/mcubedAr/invoices";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const url = new URL(request.url);
    return NextResponse.json({
      rows: await listInvoices({
        status: url.searchParams.get("status"),
        source: url.searchParams.get("source"),
        customer: url.searchParams.get("customer"),
      }),
    });
  } catch (err) {
    return arErrorResponse(err);
  }
}

export async function POST(request: Request) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const body = await readJsonBody(request);
    const invoice = await createManualInvoice(
      {
        tenantId: body.tenantId,
        customerName: body.customerName,
        externalInvNo: body.externalInvNo,
        amountCents: body.amountCents,
        invoiceDate: body.invoiceDate,
      },
      { userId: gated.userId, username: gated.username }
    );
    return NextResponse.json({ invoice });
  } catch (err) {
    return arErrorResponse(err);
  }
}
