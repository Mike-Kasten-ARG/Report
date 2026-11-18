import { NextResponse } from "next/server";
import {
  assignmentVisibleToScope,
  serializeCrmAssignmentHistory,
} from "../../../../lib/crm/assignment";
import { listCrmAssignmentHistory } from "../../../../lib/crm/assignmentStore";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const customerNum = String(searchParams.get("customer") || searchParams.get("customerNum") || "").trim();
    const rows = await listCrmAssignmentHistory({
      tenantId: gated.tenantId,
      customerNum: customerNum || null,
      limit: Number(searchParams.get("limit") || 100),
    });
    const history = rows.filter(function (row) {
      return (
        assignmentVisibleToScope(gated.scope, { slsman: row.toSlsman, customerNum: row.customerNum }) ||
        assignmentVisibleToScope(gated.scope, { slsman: row.fromSlsman, customerNum: row.customerNum })
      );
    });
    return NextResponse.json({
      history: history.map(serializeCrmAssignmentHistory),
      tenantId: gated.tenantId,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to load CRM assignment history");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/assignments/history');
  }
}
