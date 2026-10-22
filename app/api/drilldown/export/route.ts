import { NextResponse } from "next/server";
import { EXPORT_ROW_MAX } from "../../../lib/drilldown";
import { loadDrilldown } from "../../../lib/loadDrilldown";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../../lib/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function fileBase(dash: string, grain: string) {
  if (dash === "orders") return grain === "lines" ? "open-order-lines" : "open-orders";
  if (dash === "quotes") return grain === "lines" ? "quote-lines" : "quotes";
  if (dash === "ar-open") return "ar-open-invoices";
  if (dash === "ar-paid") return "ar-paid-invoices";
  if (dash === "ap-open") return "ap-open-invoices";
  if (dash === "ap-paid") return "ap-payments";
  if (dash === "inventory") {
    if (grain === "weekly") return "inventory-demand";
    if (grain === "shorts") return "inventory-shorts";
    if (grain === "products") return "inventory-products";
    return "inventory-cells";
  }
  if (grain === "customers") return "invoice-customers";
  if (grain === "lines") return "invoice-lines";
  return "invoices";
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const pageOnly = new URL(request.url).searchParams.get("scope") === "page";
    const data: any = await loadDrilldown(request, {
      allRows: !pageOnly,
      scope: scoped.scope,
      salesmanScope: scoped.scope.mode === "combined" ? null : querySalesmanScope(scoped.scope),
    });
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
    const dash = String(data.dash || "invoice");
    const grain = String(data.grain || "headers");
    const name = fileBase(dash, grain);
    const format = parseExportFormat(request) || "xlsx";
    return respondTableExport({
      request: request,
      tenant: scoped.tenant,
      format: format,
      action: AUDIT_ACTIONS.EXPORT_DRILLDOWN,
      entityId: dash + ":" + grain,
      filenameBase: name,
      sheetName: data.title || "Raw Data",
      columns: columns,
      rows: rows,
      note: notes.length ? notes.join(" ") : undefined,
      truncated: truncated,
      totalRows: Number(data.totalRows || rows.length),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Export failed" }, { status: 500 });
  }
}
