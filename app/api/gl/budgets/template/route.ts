import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../../lib/auth/sessionTenant";
import { TEMPLATE_CSV, TEMPLATE_WIDE_CSV } from "../../../../lib/glBudget/types";
import { buildXlsxBuffer } from "../../../../lib/writeXlsx";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const scoped = await requireApiSessionTenant(request);
  if (!scoped.ok) return scoped.response;
  const url = new URL(request.url);
  const layout = String(url.searchParams.get("layout") || "").toLowerCase();
  const format = String(url.searchParams.get("format") || "csv").toLowerCase();
  const wide = layout === "wide";
  const csv = wide ? TEMPLATE_WIDE_CSV : TEMPLATE_CSV;
  const base = wide ? "gl-budget-template-wide" : "gl-budget-template";
  if (format === "xlsx" || format === "excel") {
    const lines = csv.trim().split("\n");
    const headers = lines[0].split(",");
    const columns = headers.map(function (header) {
      return { key: header, label: header, format: header === "amount" || /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.test(header) ? "number" : undefined };
    });
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(",");
      const row: Record<string, string> = {};
      for (let c = 0; c < headers.length; c++) row[headers[c]] = cells[c] || "";
      rows.push(row);
    }
    const body = buildXlsxBuffer({
      sheetName: "Budget",
      columns: columns,
      rows: rows,
    });
    return new NextResponse(new Uint8Array(body), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="' + base + '.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  }
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + base + '.csv"',
      "Cache-Control": "no-store",
    },
  });
}
