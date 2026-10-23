import { NextResponse } from "next/server";
import { requireMasterAdmin } from "../../../../../lib/auth/sessionTenant";
import { requireCrmAccountsApi } from "../../../../../lib/crm/accountsAuth";
import { CRM_YB_COMPANY_TAG } from "../../../../../lib/crm/accountsRoutes";
import { loadCrmMeetingPrep } from "../../../../../lib/crm/meetingPrepLoad";
import { crmErrorText, crmRouteStatus } from "../../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../../lib/demo/session";

export const dynamic = "force-dynamic";

function firstParam(value: string | null): string {
  return String(value || "").trim();
}

/** Master-only 60-second meeting Brief. Fail-soft per source. Demo Mode overlays names. */
export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const nteCustomerId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!nteCustomerId) {
      return NextResponse.json({ error: "nteCustomerId is required" }, { status: 400 });
    }
    const url = new URL(request.url);
    const admin = await requireMasterAdmin();
    const companyTag =
      (admin.ok && admin.tenant && String(admin.tenant.tenantCompanyTag || "").trim()) || CRM_YB_COMPANY_TAG;
    const loaded = await loadCrmMeetingPrep({
      request: request,
      tenantId: gated.tenantId,
      companyTag: companyTag,
      tenantScope: companyTag ? { tenantTags: [companyTag] } : null,
      accountId: nteCustomerId,
      opportunityName: firstParam(url.searchParams.get("opportunityName") || url.searchParams.get("opp")),
      followUpAt: firstParam(url.searchParams.get("followUpAt")),
      salesman: firstParam(url.searchParams.get("salesman")),
      scope: gated.scope,
    });
    if (!loaded.ok) {
      return NextResponse.json({ error: loaded.error }, { status: loaded.error === "Account not found" ? 404 : 400 });
    }
    return demoJson({
      nteCustomerId: loaded.context.nteCustomerId,
      accountName: loaded.context.accountName,
      informCustomerId: loaded.context.informCustomerId,
      salesman: loaded.context.salesman,
      creditHold: loaded.context.creditHold,
      headline: loaded.context.headline,
      text: loaded.context.text,
      brief: loaded.context.brief,
      input: loaded.context.input,
      sources: loaded.context.sources,
      sourceNote: loaded.context.sourceNote,
      hrefs: loaded.context.hrefs,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to prep this meeting");
    return NextResponse.json({ error: msg }, { status: crmRouteStatus(msg) });
  }
}
