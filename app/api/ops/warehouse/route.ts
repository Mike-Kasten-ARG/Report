import { NextResponse } from "next/server";
import { loadWarehouse, warehouseExportRows } from "../../../lib/opsLib";
import { parseOpsQuery } from "../../../lib/opsQuery";
import { buildXlsxBuffer } from "../../../lib/writeXlsx";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = Object.assign({}, parseOpsQuery(request), { companyTag: companyTag });
    const wantXlsx = new URL(request.url).searchParams.get("format") === "xlsx";

    if (!wantXlsx) {
      return NextResponse.json(await loadWarehouse(q));
    }

    const rows = await warehouseExportRows(q);
    const buffer = buildXlsxBuffer({
      sheetName: "Ops Warehouse Exceptions",
      columns: [
        { key: "prod", label: "PROD#" },
        { key: "warehouse", label: "WHSE" },
        { key: "rank", label: "Overall rank" },
        { key: "oh", label: "On hand", format: "number" },
        { key: "committed", label: "Committed", format: "number" },
        { key: "onPo", label: "On PO", format: "number" },
        { key: "avail", label: "Available", format: "number" },
        { key: "ordered", label: "Qty ordered (90d)", format: "number" },
        { key: "shipped", label: "Qty shipped (90d)", format: "number" },
        { key: "bo", label: "QTY.BO (90d)", format: "number" },
        { key: "shortQty", label: "Short vs avail", format: "number" },
        { key: "reason", label: "Reason" },
      ],
      rows: rows,
      note: "Exception SKUs invoiced in the last 90 days (within the sidebar window) with OH=0, avail≤0, or backorder qty above available. Stock is nte_inventory_status as-of.",
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.EXPORT_OPS_WAREHOUSE,
      entityType: "export",
      entityId: "ops-warehouse-exceptions",
      summary: "Exported ops-warehouse-exceptions.xlsx (" + rows.length + " rows)",
      after: { filename: "ops-warehouse-exceptions.xlsx", format: "xlsx", rowCount: rows.length },
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="ops-warehouse-exceptions.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
