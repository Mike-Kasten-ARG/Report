import { NextResponse } from "next/server";
import { buildGmroi, gmroiExportRows, loadInventoryBundle } from "../../../lib/inventoryLib";
import { GMROI_RULE, parseInventoryQuery } from "../../../lib/inventoryQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantScope } from "../../../lib/tenantScopeQuery";
import { resolveDemoInventoryQuery } from "../../../lib/demo/resolveIdentityFilter";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../../lib/export";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

const EXPORT_COLUMNS = [
  { key: "prod", label: "Product" },
  { key: "warehouses", label: "Warehouse" },
  { key: "rank", label: "Overall rank" },
  { key: "vendor", label: "Primary vendor" },
  { key: "productLine", label: "Product line" },
  { key: "demandType", label: "Demand type" },
  { key: "oh", label: "On hand", format: "number" },
  { key: "value", label: "Stock value", format: "money" },
  { key: "revenue12w", label: "12-week sales $", format: "money" },
  { key: "gp12w", label: "12-week GP $", format: "money" },
  { key: "cogs12w", label: "12-week COGS $", format: "money" },
  { key: "gmPct", label: "GM %", format: "number" },
  { key: "turns", label: "Turns (annualized)", format: "number" },
  { key: "gmroi", label: "GMROI (annualized)", format: "number" },
  { key: "periodGmroi", label: "12-week GMROI", format: "number" },
  { key: "cogsTurns", label: "COGS turns (annualized)", format: "number" },
  { key: "dio", label: "Days inventory", format: "number" },
  { key: "weeksCover", label: "Weeks of cover", format: "number" },
];

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoInventoryQuery(attachTenantScope(parseInventoryQuery(request), scoped.scope));
    const format = parseExportFormat(request);
    const bundle = await loadInventoryBundle(scoped.scope);

    if (!format) {
      return demoJson(buildGmroi(bundle, q));
    }

    const rows = gmroiExportRows(bundle, q);
    return respondTableExport({
      request: request,
      tenant: scoped.tenant,
      format: format,
      action: AUDIT_ACTIONS.EXPORT_INVENTORY_GMROI,
      entityId: "inventory-gmroi",
      filenameBase: "inventory-gmroi",
      sheetName: "GMROI Turns",
      columns: EXPORT_COLUMNS,
      rows: rows,
      note: GMROI_RULE,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
