import { NextResponse } from "next/server";
import { listCrmAccountsPage } from "../../../lib/crm/accounts";
import { accountMatchesQuery } from "../../../lib/crm/accountsModel";
import { crmScopePayload, requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { searchQueryFromParams } from "../../../lib/crm/accountsRoutes";
import { parseLiteFlag } from "../../../lib/crm/chromeLoad";
import { parseGeoSearchParams } from "../../../lib/crm/geo";
import { applyDemoOverlay } from "../../../lib/demo/overlay";
import { sessionDemoEnabled } from "../../../lib/demo/session";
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
    const demo = await sessionDemoEnabled();
    const page = await listCrmAccountsPage({
      tenantId: gated.tenantId,
      q: demo ? "" : q,
      lite: lite,
      origin: geo.origin,
      scope: gated.scope,
    });
    const payload = {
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
      crmScope: crmScopePayload(gated.scope),
    };
    if (!demo) return NextResponse.json(payload);
    const overlaid = applyDemoOverlay(payload);
    if (q) {
      overlaid.accounts = overlaid.accounts.filter(function (account) {
        return accountMatchesQuery(account, q);
      });
    }
    return NextResponse.json(overlaid);
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM accounts");
    return NextResponse.json({ error: msg }, { status: crmRouteStatus(msg) });
  }
}
