// @ts-nocheck
import { NextResponse } from "next/server";
import { loadReceipts } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantScope } from "../../../lib/tenantScopeQuery";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { exportIfRequested } from "../../../lib/export";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../lib/purchasingDemoQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoPurchasingQuery(
      attachTenantScope(parsePurchasingQuery(request), scoped.scope)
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
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
