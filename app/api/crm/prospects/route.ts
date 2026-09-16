import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { isProspectWriteParseError, parseProspectWrite } from "../../../lib/crm/prospectModel";
import { createCrmProspect, listCrmProspects } from "../../../lib/crm/prospects";
import { searchQueryFromParams } from "../../../lib/crm/prospectRoutes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const data = await listCrmProspects({ tenantId: gated.tenantId, q: q });
    return NextResponse.json({
      prospects: data.prospects,
      q: q,
      storage: data.storage,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load CRM prospects";
    const missing = /CRM_DATABASE_URL is not set|crm_prospects was not found/i.test(msg);
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", storage: "crm_prospects" } },
      { status: missing ? 503 : 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseProspectWrite(body);
    if (isProspectWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const data = await createCrmProspect({
      tenantId: gated.tenantId,
      createdBy: gated.username || gated.userId,
      actorId: gated.userId,
      actorLabel: gated.username,
      write: parsed,
    });
    return NextResponse.json(
      {
        prospect: data.prospect,
        storage: data.storage,
        tenantId: gated.tenantId,
        source: data.source,
      },
      { status: 201 }
    );
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create CRM prospect";
    const missing = /CRM_DATABASE_URL is not set|crm_prospects was not found/i.test(msg);
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", storage: "crm_prospects" } },
      { status: missing ? 503 : 500 }
    );
  }
}
