import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { isProspectWriteParseError, parseProspectWrite } from "../../../lib/crm/prospectModel";
import { createCrmProspect, listCrmProspects } from "../../../lib/crm/prospects";
import { searchQueryFromParams } from "../../../lib/crm/prospectRoutes";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const data = await listCrmProspects({ tenantId: gated.tenantId, q: q });
    return demoJson({
      prospects: data.prospects,
      q: q,
      storage: data.storage,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM prospects");
    const status = crmRouteStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json(
        { error: msg, source: { env: "CRM_DATABASE_URL", storage: "crm_prospects" } },
        { status: status }
      );
    }
    return internalErrorResponse(e, "crm/prospects");
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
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
    const msg = crmErrorText(e, "Failed to create CRM prospect");
    const status = crmRouteStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json(
        { error: msg, source: { env: "CRM_DATABASE_URL", storage: "crm_prospects" } },
        { status: status }
      );
    }
    return internalErrorResponse(e, "crm/prospects");
  }
}
