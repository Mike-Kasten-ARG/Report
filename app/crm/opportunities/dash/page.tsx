import type { Metadata } from "next";
import Link from "next/link";
import { DataTimestamp } from "../../../components/DashLoadStates";
import { UiError } from "../../../components/UiStates";
import { resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../lib/crm/opportunitiesDash";
import { CRM_OPPORTUNITIES_HREF } from "../../../lib/crm/opportunityRoutes";
import { attachStalePipeline } from "../../../lib/crm/stalePipelineLoad";
import { staleDaysFromParams } from "../../../lib/crm/stalePipeline";
import { OpportunityVarianceScope } from "../../../components/crm/OpportunityVarianceScope";
import CrmOpportunitiesFrame from "../CrmOpportunitiesFrame";
import OpportunitiesKpiStrip from "../OpportunitiesKpiStrip";
import OpportunitiesManagerPanels from "../OpportunitiesManagerPanels";
import OpportunitiesSoftnessBar from "../OpportunitiesSoftnessBar";
import { demoPayload } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manager Dashboard · Ask Mike CRM",
  description: "Pipeline KPIs, rep performance, aging, and weighted forecast from public.crm_opportunities.",
};

export default async function CrmOpportunitiesDashPage({
  searchParams,
}: {
  searchParams?: { stale?: string | string[]; staleDays?: string | string[] };
}) {
  const staleDays = staleDaysFromParams(searchParams);
  let error = "";
  let dash = null;
  let staleCount = 0;
  try {
    const ctx = await resolveCrmPageContext();
    const listed = await listCrmOpportunities({ tenantId: ctx.tenantId, scope: ctx.scope });
    const opportunities = await attachStalePipeline(listed.opportunities, {
      tenantId: ctx.tenantId,
      days: staleDays,
    });
    dash = buildOpenOpportunitiesDash(opportunities);
    staleCount = dash.openOpportunities.filter(function (row) {
      return "stale" in row && row.stale;
    }).length;
    dash = await demoPayload(dash);
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load manager dashboard";
  }

  return (
    <CrmOpportunitiesFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike CRM</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Manager Dashboard</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Scorecard for the signed-in book: open $, weighted forecast, aging, conversion, and owner
            performance. Work deals on the{" "}
            <Link href={CRM_OPPORTUNITIES_HREF} className="text-m-accent hover:underline">
              Pipeline
            </Link>{" "}
            board — this page is not a second deal list.
          </p>
          <DataTimestamp
            asOf={dash ? dash.asOf : null}
            extra="Open pipeline from public.crm_opportunities"
          />
        </div>
        <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
          Pipeline
        </Link>
      </div>
      {error ? (
        <div className="mt-6">
          <UiError error={error} />
        </div>
      ) : dash ? (
        <OpportunityVarianceScope opportunities={dash.openOpportunities}>
          <OpportunitiesKpiStrip dash={dash} />
          <OpportunitiesSoftnessBar />
          <OpportunitiesManagerPanels dash={dash} staleCount={staleCount} staleDays={staleDays} />
        </OpportunityVarianceScope>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
