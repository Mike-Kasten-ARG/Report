import { NextResponse } from "next/server";
import {
  assignmentVisibleToScope,
  canAssignToSlsman,
  canManageCrmAssignments,
  parseApplyTerritoryBody,
  serializeCrmAssignment,
  serializeCrmAssignmentHistory,
  serializeCrmTerritory,
} from "../../../../../lib/crm/assignment";
import { applyCrmTerritory, getCrmTerritory } from "../../../../../lib/crm/assignmentStore";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../../lib/crm/accountsAuth";
import { crmErrorText, crmRouteStatus } from "../../../../../lib/crm/schemaErrors";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    if (!canManageCrmAssignments(gated.scope)) {
      return NextResponse.json({ error: "Managers and admins assign territories" }, { status: 403 });
    }
    const id = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!id) return NextResponse.json({ error: "territory id is required" }, { status: 400 });
    const territory = await getCrmTerritory({ tenantId: gated.tenantId, id: id });
    if (!territory || !assignmentVisibleToScope(gated.scope, { slsman: territory.slsman })) {
      return NextResponse.json({ error: "Territory not found" }, { status: 404 });
    }
    if (!territory.active) {
      return NextResponse.json({ error: "Territory is inactive" }, { status: 400 });
    }
    if (!canAssignToSlsman(gated.scope, territory.slsman)) {
      return NextResponse.json({ error: "Territory slsman is outside this book" }, { status: 403 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseApplyTerritoryBody(body);
    if (!parsed.accounts.length && !parsed.customerNums.length) {
      return NextResponse.json(
        { error: "Provide accounts (geo/branch/customerType/slsman) or customerNums to apply this territory" },
        { status: 400 }
      );
    }
    const result = await applyCrmTerritory({
      tenantId: gated.tenantId,
      territory: territory,
      customerNums: parsed.customerNums,
      accounts: parsed.accounts,
      reason: parsed.reason,
      actorId: gated.userId,
      actorLabel: gated.username,
    });
    return NextResponse.json({
      territory: serializeCrmTerritory(territory),
      assigned: result.assigned.map(serializeCrmAssignment),
      history: result.history.map(serializeCrmAssignmentHistory),
      matched: result.matched,
      skipped: result.skipped,
      tenantId: gated.tenantId,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to apply CRM territory");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/territories/id/apply');
  }
}
