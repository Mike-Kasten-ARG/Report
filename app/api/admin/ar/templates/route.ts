import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr/guard";
import { arErrorResponse, readJsonBody } from "../../../../lib/mcubedAr/http";
import { createTemplate, listTemplates, parseAllowlist } from "../../../../lib/mcubedAr/templates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    return NextResponse.json({
      rows: await listTemplates(),
      sendAllowlist: parseAllowlist(process.env.MCUBED_AR_SEND_ALLOWLIST),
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
    const template = await createTemplate({
      tenantId: body.tenantId == null ? null : String(body.tenantId),
      customerName: body.customerName,
      cycle: body.cycle,
      amountCents: body.amountCents,
      recipientEmail: body.recipientEmail,
      startDate: body.startDate,
      autoSend: body.autoSend,
      createdBy: gated.userId,
    });
    return NextResponse.json({ template });
  } catch (err) {
    return arErrorResponse(err);
  }
}
