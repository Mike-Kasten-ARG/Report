import { NextResponse } from "next/server";
import {
  assignmentVisibleToScope,
  canAssignToSlsman,
  canManageCrmAssignments,
  isAssignmentParseError,
  parseAssignmentWrite,
  serializeCrmAssignment,
  serializeCrmAssignmentHistory,
} from "../../../lib/crm/assignment";
import { assignCrmAccount, listCrmAccountAssignments } from "../../../lib/crm/assignmentStore";
import { crmScopePayload, requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const rows = await listCrmAccountAssignments({
      tenantId: gated.tenantId,
      slsman: searchParams.get("slsman"),
      customerNum: searchParams.get("customer") || searchParams.get("customerNum"),
      territoryId: searchParams.get("territoryId") || searchParams.get("territory"),
    });
    const assignments = rows.filter(function (row) {
      return assignmentVisibleToScope(gated.scope, { slsman: row.slsman, customerNum: row.customerNum });
    });
    return NextResponse.json({
      assignments: assignments.map(serializeCrmAssignment),
      tenantId: gated.tenantId,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to load CRM assignments");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/assignments');
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    if (!canManageCrmAssignments(gated.scope)) {
      return NextResponse.json({ error: "Managers and admins reassign accounts" }, { status: 403 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseAssignmentWrite(body);
    if (isAssignmentParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    if (!canAssignToSlsman(gated.scope, parsed.slsman)) {
      return NextResponse.json({ error: "Assignment slsman is outside this book" }, { status: 403 });
    }
    const result = await assignCrmAccount({
      tenantId: gated.tenantId,
      write: parsed,
      actorId: gated.userId,
      actorLabel: gated.username,
    });
    return NextResponse.json(
      {
        assignment: serializeCrmAssignment(result.assignment),
        history: result.history ? serializeCrmAssignmentHistory(result.history) : null,
        changed: result.changed,
        tenantId: gated.tenantId,
        crmScope: crmScopePayload(gated.scope),
      },
      { status: result.changed ? 201 : 200 }
    );
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to assign CRM account");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/assignments');
  }
}
