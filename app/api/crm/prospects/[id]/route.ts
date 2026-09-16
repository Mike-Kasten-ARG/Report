import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { getCrmProspect } from "../../../../lib/crm/prospects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const prospectId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!prospectId) {
      return NextResponse.json({ error: "prospectId is required" }, { status: 400 });
    }
    const data = await getCrmProspect({ tenantId: gated.tenantId, prospectId: prospectId });
    if (!data) {
      return NextResponse.json({ error: "Prospect not found" }, { status: 404 });
    }
    return NextResponse.json({
      prospect: data.prospect,
      storage: data.storage,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load CRM prospect";
    const missing = /CRM_DATABASE_URL is not set|crm_opportunities was not found|crm_quotes was not found/i.test(msg);
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", storage: "crm_opportunities" } },
      { status: missing ? 503 : 500 }
    );
  }
}
