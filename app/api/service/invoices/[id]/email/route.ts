import { auditService, readJson, withServiceWrite } from "../../../_d";
import { serviceRoleCanManage } from "../../../../../lib/service/auth";
import { serviceClientError } from "../../../../../lib/service/db";
import { emailInvoiceCsv } from "../../../../../lib/service/invoiceEmail";
import { EMAIL_NOT_CONFIGURED } from "../../../../../lib/service/serviceMail";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/invoices/email", async function (auth) {
    if (!auth.isMaster && !serviceRoleCanManage(auth.serviceRole)) {
      throw serviceClientError(403, "This action is for the office.");
    }
    const body = await readJson(request);
    const result = await emailInvoiceCsv(auth.tenantId, ctx.params.id, body.to);
    if (!result.configured) {
      return {
        ok: false,
        configured: false,
        error: EMAIL_NOT_CONFIGURED,
        invoice: result.invoice,
      };
    }
    if (!result.sent) {
      return { ok: false, configured: true, error: result.error, invoice: result.invoice };
    }
    await auditService(
      request,
      auth.tenantId,
      auth.username,
      "service.invoice.email",
      "service_invoice",
      result.invoice.id,
      "Emailed INV-" + result.invoice.number + " CSV to " + String(body.to || "").trim(),
      { to: body.to }
    );
    return { ok: true, configured: true, sent: true, invoice: result.invoice };
  });
}
