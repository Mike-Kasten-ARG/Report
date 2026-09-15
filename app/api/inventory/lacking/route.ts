import { NextResponse } from "next/server";
import { buildXlsxBuffer } from "../../../lib/writeXlsx";
import { buildLacking, lackingExportRows, loadInventoryBundle } from "../../../lib/inventoryLib";
import { DEMAND_TYPE_NOTE, parseInventoryQuery } from "../../../lib/inventoryQuery";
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
    const q = Object.assign({}, parseInventoryQuery(request), { companyTag: companyTag });
    const wantXlsx = new URL(request.url).searchParams.get("format") === "xlsx";
    const bundle = await loadInventoryBundle(companyTag);

    if (!wantXlsx) {
      return NextResponse.json(buildLacking(bundle, q));
    }

    const rows = lackingExportRows(bundle, q);
    const buffer = buildXlsxBuffer({
      sheetName: "Inventory Shorts",
      columns: [
        { key: "prod", label: "PROD#" },
        { key: "warehouses", label: "Warehouse" },
        { key: "rank", label: "Overall rank" },
        { key: "vendor", label: "Primary vendor" },
        { key: "productLine", label: "Product line" },
        { key: "demandType", label: "Demand type" },
        { key: "avgWeekly", label: "Avg weekly demand", format: "number" },
        { key: "peakWeekly", label: "Peak weekly demand", format: "number" },
        { key: "weeksSold", label: "Weeks sold (of 12)", format: "number" },
        { key: "demandRule", label: "Demand rule" },
        { key: "oh", label: "On hand", format: "number" },
        { key: "onPo", label: "On PO", format: "number" },
        { key: "inbound", label: "Inbound transfer", format: "number" },
        { key: "avail", label: "Available", format: "number" },
        { key: "need", label: "Need (peak × 4)", format: "number" },
        { key: "shortQty", label: "Short qty", format: "number" },
        { key: "shortValue", label: "Short $", format: "money" },
        { key: "weeksCover", label: "Weeks of cover", format: "number" },
      ],
      rows: rows,
      note:
        "Need = peak weekly demand × 4. Short = max(0, need − on hand − on PO − inbound transfers). " +
        DEMAND_TYPE_NOTE,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.EXPORT_INVENTORY_SHORTS,
      entityType: "export",
      entityId: "inventory-shorts",
      summary: "Exported inventory-shorts.xlsx (" + rows.length + " rows)",
      after: { filename: "inventory-shorts.xlsx", format: "xlsx", rowCount: rows.length },
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="inventory-shorts.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
