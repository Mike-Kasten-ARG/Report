// @ts-nocheck
import { loadReceipts } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { exportIfRequested } from "../../../lib/export";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../lib/purchasingDemoQuery";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { restatePurchasingReceipts } from "../../../lib/whatIf/purchasing";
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
    const data = await loadReceipts(q);
    const exported = await exportIfRequested(request, scoped.tenant, {
      action: AUDIT_ACTIONS.EXPORT_PURCHASING_RECEIPTS,
      entityId: "purchasing-receipts",
      filenameBase: "purchasing-receipts",
      sheetName: "Receipts",
      columns: [
        { key: "recDate", label: "Date", format: "date" },
        { key: "poNum", label: "PO" },
        { key: "rcvngNum", label: "Rcvng#" },
        { key: "prod", label: "Product" },
        { key: "qty", label: "Qty", format: "number" },
        { key: "ext", label: "Ext $", format: "money" },
        { key: "vendor", label: "Vendor" },
        { key: "branch", label: "Branch" },
        { key: "whse", label: "Whse" },
        { key: "apInvoice", label: "AP invoice" },
      ],
      rows: data.rows || [],
      note: data.ruleNote,
      truncated: Number(data.totals && data.totals.matching) > Number(data.totals && data.totals.loaded),
      totalRows: data.totals && data.totals.matching,
    });
    if (exported) return exported;
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restatePurchasingReceipts(data, scenario) : data);
  } catch (e: any) {
    return internalErrorResponse(e, "purchasing/receipts");
  }
}
