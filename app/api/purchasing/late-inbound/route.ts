// @ts-nocheck
import { loadLateInbound } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { exportIfRequested } from "../../../lib/export";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../lib/purchasingDemoQuery";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { restatePurchasingLate } from "../../../lib/whatIf/purchasing";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoPurchasingQuery(
      Object.assign({}, parsePurchasingQuery(request), { companyTag: companyTag })
    );
    const data = await loadLateInbound(q);
    const exported = await exportIfRequested(request, scoped.tenant, {
      action: AUDIT_ACTIONS.EXPORT_PURCHASING_LATE,
      entityId: "purchasing-late-inbound",
      filenameBase: "late-inbound",
      sheetName: "Late inbound",
      columns: [
        { key: "poNum", label: "PO" },
        { key: "vendor", label: "Vendor" },
        { key: "buyer", label: "Buyer" },
        { key: "whse", label: "Whse" },
        { key: "dueDate", label: "Due", format: "date" },
        { key: "ageDays", label: "Age", format: "number" },
        { key: "qtyOpen", label: "Qty open", format: "number" },
        { key: "openValue", label: "Open $", format: "money" },
        { key: "products", label: "Products" },
        { key: "status", label: "Status" },
      ],
      rows: data.rows || [],
      note: data.ruleNote,
      truncated: Number(data.totals && data.totals.matching) > Number(data.totals && data.totals.loaded),
      totalRows: data.totals && data.totals.matching,
    });
    if (exported) return exported;
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restatePurchasingLate(data, scenario) : data);
  } catch (e: any) {
    return internalErrorResponse(e, "purchasing/late-inbound");
  }
}
