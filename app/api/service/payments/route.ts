import { auditService, readJson, withServiceWrite } from "../_d";
import { AUDIT_ACTIONS } from "../../../lib/audit/actions";
import { getInvoice, recordPayment } from "../../../lib/service/invoicesStore";
import { ownJobScope } from "../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withServiceWrite(request, "service/payments", async function (ctx) {
    const scope = await ownJobScope(ctx);
    const invoiceId = new URL(request.url).searchParams.get("invoiceId");
    const invoice = await getInvoice(ctx.tenantId, String(invoiceId || ""), scope.techId);
    return { payments: invoice.payments };
  });
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/payments", async function (ctx) {
    const scope = await ownJobScope(ctx);
    const body = await readJson(request);
    const invoice = await recordPayment(
      ctx.tenantId,
      {
        invoiceId: String(body.invoiceId || ""),
        amount: Number(body.amount),
        method: String(body.method || ""),
        reference: body.reference == null ? null : String(body.reference),
        receivedOn: body.receivedOn == null ? null : String(body.receivedOn),
        createdBy: ctx.username,
      },
      scope.techId
    );
    await auditService(
      request,
      ctx.tenantId,
      ctx.username,
      AUDIT_ACTIONS.SERVICE_PAYMENT_RECORD,
      "service_invoice",
      invoice.id,
      "Recorded payment on INV-" + invoice.number,
      { paidTotal: invoice.paidTotal, balance: invoice.balance, status: invoice.status }
    );
    return { invoice: invoice };
  });
}
