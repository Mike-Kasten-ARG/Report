// @ts-nocheck
import { NextResponse } from "next/server";
import { loadOpenPos } from "../../../lib/purchasingLib";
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
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
