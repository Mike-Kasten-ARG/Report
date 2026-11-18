import { NextResponse } from "next/server";
import { listCrmAccountsPage } from "../../../lib/crm/accounts";
import { accountMatchesQuery } from "../../../lib/crm/accountsModel";
import { crmScopePayload, requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { searchQueryFromParams } from "../../../lib/crm/accountsRoutes";
import { accountMatchesOwnerFilter, ownerFilterFromParams } from "../../../lib/crm/ownerFilters";
import { scopeForOwnerFilter } from "../../../lib/crm/rolePreviewApply";
import { parseLiteFlag } from "../../../lib/crm/chromeLoad";
import { parseGeoSearchParams } from "../../../lib/crm/geo";
import { applyDemoOverlay } from "../../../lib/demo/overlay";
import { sessionDemoEnabled } from "../../../lib/demo/session";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const owner = ownerFilterFromParams(searchParams);
    const lite = parseLiteFlag(searchParams.get("lite"));
    const geo = parseGeoSearchParams(searchParams);
    const demo = await sessionDemoEnabled();
    const narrowed = await scopeForOwnerFilter(gated.scope, owner, {
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
    });
    const listOpts = {
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      q: demo ? "" : q,
      lite: lite,
      origin: geo.origin,
      scope: gated.scope,
    };
    if (owner) listOpts.scope = narrowed.scope;
    const page = await listCrmAccountsPage(listOpts);
    if (owner) {
      page.accounts = page.accounts.filter(function (account) {
        return accountMatchesOwnerFilter(account, owner, narrowed.assignedNums);
      });
    }
    const payload = {
      accounts: page.accounts,
      q: q,
      owner: owner,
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
    {
      const __status = crmRouteStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg }, { status: __status });
      }
      return internalErrorResponse(e, "crm/accounts");
    }
  }
}
