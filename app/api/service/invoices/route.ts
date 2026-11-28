import { readJson, withServiceWrite } from "../_d";
import { loadSettings } from "../../../lib/service/estimatesStore";
import { createInvoiceFromSoldEstimate, listInvoices } from "../../../lib/service/invoicesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withServiceWrite(request, "service/invoices", async function (ctx) {
    const { searchParams } = new URL(request.url);
    const invoices = await listInvoices(ctx.tenantId, searchParams.get("jobId"));
    const settings = await loadSettings(ctx.tenantId);
    return { invoices: invoices, timezone: settings.timezone };
  });
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/invoices", async function (ctx) {
    const body = await readJson(request);
    const created = await createInvoiceFromSoldEstimate(ctx.tenantId, {
      estimateId: String(body.estimateId || ""),
      createdBy: ctx.username,
      invoiceDate: body.invoiceDate == null ? null : String(body.invoiceDate),
    });
    // 200 + existing:true when this sold estimate already has an invoice. Intended, not 409.
    return { invoice: created.invoice, existing: created.existing };
  });
}
