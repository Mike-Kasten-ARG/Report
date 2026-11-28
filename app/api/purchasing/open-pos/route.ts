// @ts-nocheck
import { loadOpenPos } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { exportIfRequested } from "../../../lib/export";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../lib/purchasingDemoQuery";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { restatePurchasingOpenPos } from "../../../lib/whatIf/purchasing";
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
    const data = await loadOpenPos(q);
    const exported = await exportIfRequested(request, scoped.tenant, {
      action: AUDIT_ACTIONS.EXPORT_OPEN_POS,
      entityId: "open-pos",
      filenameBase: "open-pos",
      sheetName: "Open POs",
      columns: [
        { key: "poNum", label: "PO" },
        { key: "vendor", label: "Vendor" },
        { key: "buyer", label: "Buyer" },
        { key: "branch", label: "Branch" },
        { key: "whse", label: "Whse" },
        { key: "poDate", label: "PO date", format: "date" },
        { key: "dueDate", label: "Due date", format: "date" },
        { key: "totalValue", label: "Total $", format: "money" },
        { key: "openValue", label: "Open $", format: "money" },
        { key: "status", label: "Status" },
        { key: "ageDays", label: "Age", format: "number" },
      ],
      rows: data.rows || [],
      note: data.ruleNote,
      truncated: Number(data.totals && data.totals.matching) > Number(data.totals && data.totals.loaded),
      totalRows: data.totals && data.totals.matching,
    });
    if (exported) return exported;
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restatePurchasingOpenPos(data, scenario) : data);
  } catch (e: any) {
    return internalErrorResponse(e, "purchasing/open-pos");
  }
}
