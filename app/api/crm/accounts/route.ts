import { NextResponse } from "next/server";
import { listCrmAccounts } from "../../../lib/crm/accounts";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { searchQueryFromParams } from "../../../lib/crm/accountsRoutes";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const accounts = await listCrmAccounts({ tenantId: gated.tenantId, q: q });
    return NextResponse.json({
      accounts: accounts,
      q: q,
      tenantId: gated.tenantId,
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: e && e.message ? String(e.message) : "Failed to load CRM accounts" },
      { status: 500 }
    );
  }
}
