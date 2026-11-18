import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { getBookedSalesOrder } from "../../../../lib/crm/quoteTruth";
import { demoJson } from "../../../../lib/demo/session";
import { crmHttpResponse } from "../../../../lib/crm/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const orderNum = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!orderNum) {
      return NextResponse.json({ error: "orderNum is required" }, { status: 400 });
    }
    const order = await getBookedSalesOrder({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      orderNum: orderNum,
      includeLines: true,
    });
    if (!order) {
      return NextResponse.json({ error: "Sales order not found" }, { status: 404 });
    }
    return demoJson({
      order: order,
      tenantId: gated.tenantId,
      source: { env: "CRM_DATABASE_URL", table: "public.nte_so_h" },
    });
  } catch (e: any) {
    return crmHttpResponse(e, "crm/orders/id", { fallback: "Failed to load booked sales order", extra: { source: { env: "CRM_DATABASE_URL" } } });
  }
}
