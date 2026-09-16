import type { Metadata } from "next";
import { UiError } from "../../components/UiStates";
import { listCrmAccounts } from "../../lib/crm/accounts";
import { listCrmOpportunities } from "../../lib/crm/opportunities";
import { crmAccountsTenantId } from "../../lib/crm/accountsAuth";
import { CRM_QUOTES_HREF, searchQueryFromParams } from "../../lib/crm/opportunityRoutes";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import CrmOpportunitiesFrame from "./CrmOpportunitiesFrame";
import OpportunityEditor, { type AccountOption } from "./OpportunityEditor";
import OpportunityPipeline from "./OpportunityPipeline";
import OpportunitySearchForm from "./OpportunitySearchForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Opportunities · MCubed CRM",
  description: "CRM opportunity pipeline from public.crm_opportunities.",
};

export default async function CrmOpportunitiesPage({
  searchParams,
}: {
  searchParams: { q?: string | string[]; stage?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  let error = "";
  let pipeline = null;
  let accounts: AccountOption[] = [];
  try {
    const tenantId = await crmAccountsTenantId();
    const data = await listCrmOpportunities({ tenantId: tenantId, q: q });
    pipeline = data.pipeline;
    try {
      const listed = await listCrmAccounts({ tenantId: tenantId, limit: 400 });
      accounts = listed.map(function (account) {
        return { nteCustomerId: account.nteCustomerId, name: account.name };
      });
    } catch {
      accounts = [];
    }
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load CRM opportunities";
  }

  return (
    <CrmOpportunitiesFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed CRM</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Opportunities</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        Pipeline stages Lead → Qualified → Quote → Won/Lost from{" "}
        <code className="text-white/80">public.crm_opportunities</code>. Account names link to{" "}
        <code className="text-white/80">/crm/accounts/[nteCustomerId]</code>. Quotes live on each opportunity and at{" "}
        <a href={CRM_QUOTES_HREF} className="text-m-accent hover:underline">
          Quotes
        </a>
        .
      </p>
      <OpportunitySearchForm q={q} />
      {error ? (
        <div className="mt-6">
          <UiError error={error} />
        </div>
      ) : (
        <div className="mt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-m-text-muted">
              {pipeline ? pipeline.totals.count : 0}{" "}
              {pipeline && pipeline.totals.count === 1 ? "opportunity" : "opportunities"}
              {q ? " matching “" + q + "”" : ""}
              {pipeline ? " · " + formatCrmMoney(pipeline.totals.amount) : ""}
            </p>
          </div>
          <OpportunityEditor mode="create" accounts={accounts} />
          {pipeline ? <OpportunityPipeline opportunities={pipeline.opportunities} byStage={pipeline.byStage} /> : null}
        </div>
      )}
    </CrmOpportunitiesFrame>
  );
}
