import { auditService, readJson, withServiceWrite } from "../_d";
import { AUDIT_ACTIONS } from "../../../lib/service/_d_contract_shims";
import { recordPayment } from "../../../lib/service/invoicesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withServiceWrite(request, "service/payments", async function (ctx) {
    const body = await readJson(request);
    const invoice = await recordPayment(ctx.tenantId, {
      invoiceId: String(body.invoiceId || ""),
      amount: Number(body.amount),
      method: String(body.method || ""),
      reference: body.reference == null ? null : String(body.reference),
      receivedOn: body.receivedOn == null ? null : String(body.receivedOn),
      createdBy: ctx.username,
    });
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
