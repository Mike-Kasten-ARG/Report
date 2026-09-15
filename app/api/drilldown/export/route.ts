import { NextResponse } from "next/server";
import { EXPORT_ROW_MAX } from "../../../lib/drilldown";
import { loadDrilldown } from "../../../lib/loadDrilldown";
import { buildXlsxBuffer } from "../../../lib/writeXlsx";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function fileStamp() {
  return new Date().toISOString().slice(0, 10);
}

function fileName(dash: string, grain: string) {
  const stamp = fileStamp();
  if (dash === "orders") return grain === "lines" ? `open-order-lines-${stamp}.xlsx` : `open-orders-${stamp}.xlsx`;
  if (dash === "quotes") return grain === "lines" ? `quote-lines-${stamp}.xlsx` : `quotes-${stamp}.xlsx`;
  if (dash === "ar-open") return `ar-open-invoices-${stamp}.xlsx`;
  if (dash === "ar-paid") return `ar-paid-invoices-${stamp}.xlsx`;
  if (dash === "ap-open") return `ap-open-invoices-${stamp}.xlsx`;
  if (dash === "ap-paid") return `ap-payments-${stamp}.xlsx`;
  if (dash === "inventory") {
    if (grain === "weekly") return `inventory-demand-${stamp}.xlsx`;
    if (grain === "shorts") return `inventory-shorts-${stamp}.xlsx`;
    if (grain === "products") return `inventory-products-${stamp}.xlsx`;
    return `inventory-cells-${stamp}.xlsx`;
  }
  if (grain === "customers") return `invoice-customers-${stamp}.xlsx`;
  if (grain === "lines") return `invoice-lines-${stamp}.xlsx`;
  return `invoices-${stamp}.xlsx`;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const data: any = await loadDrilldown(request, { allRows: true });
    const columns = Array.isArray(data.columns) ? data.columns : [];
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const truncated = Number(data.totalRows || 0) > rows.length;
    const notes: string[] = [];
    if (data.note) notes.push(String(data.note));
    if (truncated) {
      notes.push(
        "Export capped at " +
          EXPORT_ROW_MAX.toLocaleString("en-US") +
          " rows. Matching rows: " +
          Number(data.totalRows).toLocaleString("en-US") +
          "."
      );
    }
    const buffer = buildXlsxBuffer({
      sheetName: data.title || "Raw Data",
      columns: columns,
      rows: rows,
      note: notes.length ? notes.join(" ") : undefined,
    });
    const dash = String(data.dash || "invoice");
    const grain = String(data.grain || "headers");
    const name = fileName(dash, grain);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.EXPORT_DRILLDOWN,
      entityType: "export",
      entityId: dash + ":" + grain,
      summary: "Exported " + name + " (" + rows.length + " rows)",
      after: {
        filename: name,
        dash: dash,
        grain: grain,
        rowCount: rows.length,
        truncated: truncated,
      },
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Export failed" }, { status: 500 });
  }
}
