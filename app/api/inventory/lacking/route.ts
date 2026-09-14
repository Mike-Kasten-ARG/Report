import { NextResponse } from "next/server";
import { buildXlsxBuffer } from "../../../lib/writeXlsx";
import { buildLacking, lackingExportRows, loadInventoryBundle } from "../../../lib/inventoryLib";
import { parseInventoryQuery } from "../../../lib/inventoryQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const q = parseInventoryQuery(request);
    const wantXlsx = new URL(request.url).searchParams.get("format") === "xlsx";
    const bundle = await loadInventoryBundle();

    if (!wantXlsx) {
      return NextResponse.json(buildLacking(bundle, q));
    }

    const rows = lackingExportRows(bundle, q);
    const buffer = buildXlsxBuffer({
      sheetName: "Inventory Lacking",
      columns: [
        { key: "prod", label: "PROD#" },
        { key: "warehouses", label: "Warehouse" },
        { key: "rank", label: "Overall rank" },
        { key: "vendor", label: "Primary vendor" },
        { key: "productLine", label: "Product line" },
        { key: "demandType", label: "Demand analysis" },
        { key: "oh", label: "On hand", format: "number" },
        { key: "onPo", label: "On PO", format: "number" },
        { key: "inbound", label: "Inbound transfer", format: "number" },
        { key: "avail", label: "Available", format: "number" },
        { key: "avgWeekly", label: "Avg weekly demand", format: "number" },
        { key: "peakWeekly", label: "Peak weekly demand", format: "number" },
        { key: "need", label: "Need (peak × 4)", format: "number" },
        { key: "shortQty", label: "Short qty", format: "number" },
        { key: "shortValue", label: "Short $", format: "money" },
        { key: "weeksCover", label: "Weeks of cover", format: "number" },
      ],
      rows: rows,
      note: "Need = peak weekly demand × 4. Short = max(0, need − on hand − on PO − inbound transfers). Demand is last 12 weeks of invoice shipments.",
    });
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="inventory-lacking.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
