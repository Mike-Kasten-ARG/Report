import { withServiceWrite } from "../../_d";
import { getInvoice } from "../../../../lib/service/invoicesStore";
import { getServiceMailer } from "../../../../lib/service/serviceMail";
import { ownJobScope } from "../../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/invoices/id", async function (auth) {
    const scope = await ownJobScope(auth);
    const invoice = await getInvoice(auth.tenantId, ctx.params.id, scope.techId);
    return { invoice: invoice, emailConfigured: getServiceMailer().configured() };
  });
}
