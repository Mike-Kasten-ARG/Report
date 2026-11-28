import { parseOpsQuery } from "../../../lib/opsQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../../lib/export";
import { loadWarehouse, warehouseLoadMode } from "../../../lib/opsWarehouseMode";
import { loadWarehouseCore } from "../../../lib/opsWarehouseCore";
import { loadWarehouseSlices, warehouseExportRows } from "../../../lib/opsWarehouseSlices";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpsQuery } from "../../../lib/demo/resolveIdentityFilter";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { restateOpsWarehouse } from "../../../lib/whatIf/operations";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoOpsQuery(
      Object.assign({}, parseOpsQuery(request, scoped.salesmanScope), { companyTag: companyTag })
    );
    const format = parseExportFormat(request);
    const mode = warehouseLoadMode(new URL(request.url).searchParams);

    if (format) {
      const rows = await warehouseExportRows(q);
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_OPS_WAREHOUSE,
        entityId: "ops-warehouse-exceptions",
        filenameBase: "ops-warehouse-exceptions",
        sheetName: "Ops Warehouse Exceptions",
        columns: [
          { key: "prod", label: "Product" },
          { key: "warehouse", label: "Warehouse" },
          { key: "rank", label: "Overall rank" },
          { key: "oh", label: "On hand", format: "number" },
          { key: "committed", label: "Committed", format: "number" },
          { key: "onPo", label: "On PO", format: "number" },
          { key: "avail", label: "Available", format: "number" },
          { key: "ordered", label: "Qty ordered (90d)", format: "number" },
          { key: "shipped", label: "Qty shipped (90d)", format: "number" },
          { key: "bo", label: "Qty backordered (90d)", format: "number" },
          { key: "shortQty", label: "Short vs avail", format: "number" },
          { key: "reason", label: "Reason" },
        ],
        rows: rows,
        note: "Exception SKUs invoiced in the last 90 days (within the sidebar window) with on hand 0, available ≤ 0, or backorder qty above available. Stock is the current inventory snapshot.",
      });
    }

    const scenario = scenarioFromRequest(request);
    if (mode === "core") {
      const payload = await loadWarehouseCore(q);
      return demoJson(scenario ? restateOpsWarehouse(payload, scenario) : payload);
    }
    if (mode === "slices") {
      const payload = await loadWarehouseSlices(q);
      return demoJson(scenario ? restateOpsWarehouse(payload, scenario) : payload);
    }
    const payload = await loadWarehouse(q);
    return demoJson(scenario ? restateOpsWarehouse(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "ops/warehouse");
  }
}
