// @ts-nocheck
import { loadVendors } from "../../../lib/purchasingLib";
import { parsePurchasingQuery, vendorRollupPeriodLabels } from "../../../lib/purchasingQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { exportIfRequested } from "../../../lib/export";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../lib/purchasingDemoQuery";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { restatePurchasingVendors } from "../../../lib/whatIf/purchasing";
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
    const data = await loadVendors(q);
    const period = vendorRollupPeriodLabels(data.kpiLabel);
    const exported = await exportIfRequested(request, scoped.tenant, {
      action: AUDIT_ACTIONS.EXPORT_PURCHASING_VENDORS,
      entityId: "purchasing-vendors",
      filenameBase: "purchasing-vendors",
      sheetName: "Vendors",
      columns: [
        { key: "vendor", label: "Vendor" },
        { key: "openCount", label: "Open POs", format: "number" },
        { key: "openValue", label: "Open $", format: "money" },
        { key: "orderedYtd", label: period.orderedHeader, format: "money" },
        { key: "receivedYtd", label: period.receivedHeader, format: "money" },
        { key: "avgLeadDays", label: "Avg lead days", format: "number" },
        { key: "pctComplete", label: "Pct complete", format: "number" },
        { key: "overdueOpens", label: "Overdue opens", format: "number" },
      ],
      rows: data.rows || [],
      note: data.ruleNote,
    });
    if (exported) return exported;
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restatePurchasingVendors(data, scenario) : data);
  } catch (e: any) {
    return internalErrorResponse(e, "purchasing/vendors");
  }
}
