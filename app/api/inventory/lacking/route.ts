import { buildLacking, lackingExportRows, loadInventoryBundle } from "../../../lib/inventoryLib";
import { DEMAND_TYPE_NOTE, parseInventoryQuery } from "../../../lib/inventoryQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { resolveDemoInventoryQuery } from "../../../lib/demo/resolveIdentityFilter";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../../lib/export";
import { demoJson } from "../../../lib/demo/session";
import { restateInventoryShorts } from "../../../lib/whatIf/inventory";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoInventoryQuery(Object.assign({}, parseInventoryQuery(request), { companyTag: companyTag }));
    const format = parseExportFormat(request);
    const bundle = await loadInventoryBundle(companyTag);

    if (!format) {
      const payload = buildLacking(bundle, q);
      const scenario = scenarioFromRequest(request);
      return demoJson(scenario ? restateInventoryShorts(payload, scenario) : payload);
    }

    const rows = lackingExportRows(bundle, q);
    return respondTableExport({
      request: request,
      tenant: scoped.tenant,
      format: format,
      action: AUDIT_ACTIONS.EXPORT_INVENTORY_SHORTS,
      entityId: "inventory-shorts",
      filenameBase: "inventory-shorts",
      sheetName: "Inventory Shorts",
      columns: [
        { key: "prod", label: "Product" },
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
  } catch (e: any) {
    return internalErrorResponse(e, "inventory/lacking");
  }
}
