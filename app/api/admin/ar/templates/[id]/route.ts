import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../../lib/mcubedAr/guard";
import { arErrorResponse, idFromParams, readJsonBody } from "../../../../../lib/mcubedAr/http";
import { updateTemplate } from "../../../../../lib/mcubedAr/templates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const body = await readJsonBody(request);
    const template = await updateTemplate(idFromParams(context.params), {
      tenantId: body.tenantId === undefined ? undefined : body.tenantId == null ? null : String(body.tenantId),
      customerName: body.customerName,
      cycle: body.cycle,
      amountCents: body.amountCents,
      recipientEmail: body.recipientEmail,
      startDate: body.startDate,
      autoSend: body.autoSend,
      active: body.active,
    });
    return NextResponse.json({ template });
  } catch (err) {
    return arErrorResponse(err);
  }
}
