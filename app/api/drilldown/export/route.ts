import { NextResponse } from "next/server";
import { EXPORT_ROW_MAX } from "../../../lib/drilldown";
import { loadDrilldown } from "../../../lib/loadDrilldown";
import { buildXlsxBuffer } from "../../../lib/writeXlsx";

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
    const data = await loadDrilldown(request, { allRows: true });
    const payload = data as typeof data & { note?: string };
    const columns = Array.isArray(payload.columns) ? payload.columns : [];
    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    const truncated = Number(payload.totalRows || 0) > rows.length;
    const notes: string[] = [];
    if (payload.note) notes.push(String(payload.note));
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
      sheetName: payload.title || "Raw Data",
      columns,
      rows,
      note: notes.length ? notes.join(" ") : undefined,
    });
    const dash = String(payload.dash || "invoice");
    const name = fileName(dash, String(payload.grain || "headers"));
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
