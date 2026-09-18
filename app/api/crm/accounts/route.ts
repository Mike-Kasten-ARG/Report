import { NextResponse } from "next/server";
import { listCrmAccountsPage } from "../../../lib/crm/accounts";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { searchQueryFromParams } from "../../../lib/crm/accountsRoutes";
import { resolveCrmBookScope } from "../../../lib/crm/bookScope";
import { parseLiteFlag } from "../../../lib/crm/chromeLoad";
import { parseGeoSearchParams } from "../../../lib/crm/geo";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const lite = parseLiteFlag(searchParams.get("lite"));
    const geo = parseGeoSearchParams(searchParams);
    const bookScope = await resolveCrmBookScope({
      userId: gated.userId,
      tenantId: gated.tenantId,
      isMaster: gated.isMaster,
    });
    const page = await listCrmAccountsPage({
      tenantId: gated.tenantId,
      q: q,
      lite: lite,
      origin: geo.origin,
      bookScope: bookScope,
    });
    return NextResponse.json({
      accounts: page.accounts,
      q: q,
      tenantId: gated.tenantId,
      lite: page.lite,
      truncated: page.truncated,
      limit: page.limit,
      sort: page.sort,
      origin: geo.origin,
      located: page.located,
      missingGeo: page.missingGeo,
      bookScope: bookScope,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM accounts");
    return NextResponse.json({ error: msg }, { status: crmRouteStatus(msg) });
  }
}
