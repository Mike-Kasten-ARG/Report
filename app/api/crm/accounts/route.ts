import { NextResponse } from "next/server";
import { listCrmAccountsPage } from "../../../lib/crm/accounts";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { searchQueryFromParams } from "../../../lib/crm/accountsRoutes";
import { parseLiteFlag } from "../../../lib/crm/chromeLoad";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const lite = parseLiteFlag(searchParams.get("lite"));
    const page = await listCrmAccountsPage({ tenantId: gated.tenantId, q: q, lite: lite });
    return NextResponse.json({
      accounts: page.accounts,
      q: q,
      tenantId: gated.tenantId,
      lite: page.lite,
      truncated: page.truncated,
      limit: page.limit,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM accounts");
    return NextResponse.json({ error: msg }, { status: crmRouteStatus(msg) });
  }
}
