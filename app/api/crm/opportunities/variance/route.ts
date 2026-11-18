import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../../../lib/auth/sessionTenant";
import { getCrmAccount } from "../../../../lib/crm/accounts";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { crmCollectionsCustomerId } from "../../../../lib/crm/collectionsBridge";
import {
  CRM_OPP_VARIANCE_ID_LIMIT,
  CRM_OPP_VARIANCE_IDS_PARAM,
  buildOpportunityVarianceSoftness,
  emptyOpportunityVariancePayload,
  parseOpportunityVarianceIds,
  uniqueOpportunityCustomerIds,
} from "../../../../lib/crm/opportunityVariance";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { customerVariancePeriod } from "../../../../lib/mikes360/customerVariance";
import { loadCustomerVarianceSoftnessBatch } from "../../../../lib/mikes360/loadCustomerVariance";
import { parseYearMonth } from "../../../../lib/db";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

/**
 * GET /api/crm/opportunities/variance?ids=
 * Chrome-first slice for Open Opps / pipeline desk / opp detail.
 * Reuses the same customer-variance loader as Account / 360 (line grain).
 * Not Invoice Dash rollup.
 */

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const scoped = await requireApiSessionTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = String(scoped.tenant.tenantCompanyTag || "").trim();
    if (!companyTag) {
      return NextResponse.json({ error: "Select a tenant" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const requested = parseOpportunityVarianceIds(searchParams.get(CRM_OPP_VARIANCE_IDS_PARAM));
    const sliced = uniqueOpportunityCustomerIds(
      requested.map(function (id) {
        return { nteCustomerId: id };
      }),
      CRM_OPP_VARIANCE_ID_LIMIT
    );
    const parsed = parseYearMonth(request);
    const period = customerVariancePeriod(parsed.year, parsed.month);
    const payload = emptyOpportunityVariancePayload(period.currentKind);
    payload.truncated = sliced.truncated;
    if (!sliced.ids.length) {
      return demoJson(payload, { headers: { "Cache-Control": "no-store" } });
    }

    const accounts = await Promise.all(
      sliced.ids.map(function (id) {
        return getCrmAccount({
          tenantId: gated.tenantId,
          companyTag: gated.companyTag,
          nteCustomerId: id,
          scope: gated.scope,
        }).catch(function () {
          return null;
        });
      })
    );

    const informByNte: Record<string, { customer: string; name: string }> = {};
    const informIds: string[] = [];
    const seenInform: Record<string, boolean> = {};
    for (let i = 0; i < sliced.ids.length; i++) {
      const nteCustomerId = sliced.ids[i];
      const account = accounts[i];
      const customer = account ? crmCollectionsCustomerId(account) : "";
      if (!customer) {
        payload.byNteCustomerId[nteCustomerId] = buildOpportunityVarianceSoftness({
          nteCustomerId: nteCustomerId,
          customerName: account ? account.name : "",
          status: "unlinked",
          currentKind: period.currentKind,
        });
        continue;
      }
      informByNte[nteCustomerId] = { customer: customer, name: account && account.name ? account.name : "" };
      const key = customer.toLowerCase();
      if (!seenInform[key]) {
        seenInform[key] = true;
        informIds.push(customer);
      }
    }

    const batch = informIds.length
      ? await loadCustomerVarianceSoftnessBatch({
          request: request,
          companyTag: companyTag,
          customers: informIds,
        })
      : {};

    const nteIds = Object.keys(informByNte);
    for (let i = 0; i < nteIds.length; i++) {
      const nteCustomerId = nteIds[i];
      const link = informByNte[nteCustomerId];
      const softness = batch[link.customer.toLowerCase()] || null;
      payload.byNteCustomerId[nteCustomerId] = buildOpportunityVarianceSoftness({
        nteCustomerId: nteCustomerId,
        customer: link.customer,
        customerName: link.name,
        status: softness ? "ok" : "empty",
        softness: softness,
        currentKind: period.currentKind,
      });
    }

    return demoJson(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load opportunity account variance");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/opportunities/variance');
  }
}
