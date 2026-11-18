import { NextResponse } from "next/server";
import {
  assignmentVisibleToScope,
  canAssignToSlsman,
  canManageCrmAssignments,
  isAssignmentParseError,
  parseTerritoryWrite,
  serializeCrmTerritory,
} from "../../../lib/crm/assignment";
import { createCrmTerritory, listCrmTerritories } from "../../../lib/crm/assignmentStore";
import { crmScopePayload, requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { crmHttpResponse } from "../../../lib/crm/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const slsman = String(searchParams.get("slsman") || "").trim();
    const rows = await listCrmTerritories({
      tenantId: gated.tenantId,
      slsman: slsman || null,
      activeOnly: searchParams.get("active") === "1" || searchParams.get("active") === "true",
    });
    const territories = rows.filter(function (row) {
      return assignmentVisibleToScope(gated.scope, { slsman: row.slsman });
    });
    return NextResponse.json({
      territories: territories.map(serializeCrmTerritory),
      tenantId: gated.tenantId,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: unknown) {
    return crmHttpResponse(e, "crm/territories", { fallback: "Failed to load CRM territories" });
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    if (!canManageCrmAssignments(gated.scope)) {
      return NextResponse.json({ error: "Managers and admins assign territories" }, { status: 403 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseTerritoryWrite(body);
    if (isAssignmentParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    if (!canAssignToSlsman(gated.scope, parsed.slsman)) {
      return NextResponse.json({ error: "Territory slsman is outside this book" }, { status: 403 });
    }
    const territory = await createCrmTerritory({
      tenantId: gated.tenantId,
      write: parsed,
      actorId: gated.userId,
      actorLabel: gated.username,
    });
    return NextResponse.json(
      {
        territory: serializeCrmTerritory(territory),
        tenantId: gated.tenantId,
        crmScope: crmScopePayload(gated.scope),
      },
      { status: 201 }
    );
  } catch (e: unknown) {
    return crmHttpResponse(e, "crm/territories", { fallback: "Failed to create CRM territory" });
  }
}
