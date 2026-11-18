import { NextResponse } from "next/server";
import {
  assignmentVisibleToScope,
  canAssignToSlsman,
  canManageCrmAssignments,
  isAssignmentParseError,
  parseTerritoryPatch,
  serializeCrmTerritory,
} from "../../../../lib/crm/assignment";
import { getCrmTerritory, updateCrmTerritory } from "../../../../lib/crm/assignmentStore";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const id = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!id) return NextResponse.json({ error: "territory id is required" }, { status: 400 });
    const territory = await getCrmTerritory({ tenantId: gated.tenantId, id: id });
    if (!territory || !assignmentVisibleToScope(gated.scope, { slsman: territory.slsman })) {
      return NextResponse.json({ error: "Territory not found" }, { status: 404 });
    }
    return NextResponse.json({
      territory: serializeCrmTerritory(territory),
      tenantId: gated.tenantId,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to load CRM territory");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/territories/id');
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    if (!canManageCrmAssignments(gated.scope)) {
      return NextResponse.json({ error: "Managers and admins assign territories" }, { status: 403 });
    }
    const id = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!id) return NextResponse.json({ error: "territory id is required" }, { status: 400 });
    const current = await getCrmTerritory({ tenantId: gated.tenantId, id: id });
    if (!current || !assignmentVisibleToScope(gated.scope, { slsman: current.slsman })) {
      return NextResponse.json({ error: "Territory not found" }, { status: 404 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseTerritoryPatch(body);
    if (isAssignmentParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const nextSlsman = parsed.slsman || current.slsman;
    if (!canAssignToSlsman(gated.scope, nextSlsman)) {
      return NextResponse.json({ error: "Territory slsman is outside this book" }, { status: 403 });
    }
    const territory = await updateCrmTerritory({ tenantId: gated.tenantId, id: id, patch: parsed });
    if (!territory) return NextResponse.json({ error: "Territory not found" }, { status: 404 });
    return NextResponse.json({
      territory: serializeCrmTerritory(territory),
      tenantId: gated.tenantId,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to update CRM territory");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/territories/id');
  }
}
