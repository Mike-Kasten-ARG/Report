import type { Metadata } from "next";
import Link from "next/link";
import { UiError } from "../../../components/UiStates";
import { resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../lib/crm/opportunitiesDash";
import { CRM_OPPORTUNITIES_HREF } from "../../../lib/crm/opportunityRoutes";
import { OpportunityVarianceScope } from "../../../components/crm/OpportunityVarianceScope";
import CrmOpportunitiesFrame from "../CrmOpportunitiesFrame";
import OpenOpportunitiesTable from "../OpenOpportunitiesTable";
import OpportunitiesKpiStrip from "../OpportunitiesKpiStrip";
import OpportunitiesSoftnessBar from "../OpportunitiesSoftnessBar";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open Opportunities Dash · Ask Mike CRM",
  description: "KPI cards and open opportunity list from public.crm_opportunities.",
};

export default async function CrmOpportunitiesDashPage() {
  let error = "";
  let dash = null;
  try {
    const ctx = await resolveCrmPageContext();
    const data = await listCrmOpportunities({ tenantId: ctx.tenantId, scope: ctx.scope });
    dash = buildOpenOpportunitiesDash(data.opportunities);
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load open opportunities dash";
  }

  return (
    <CrmOpportunitiesFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike CRM</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Open Opportunities Dash</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Sales Scorecard pattern: metrics above, open list below. Account YTD softness sits on each open row.
            Stages Lead → Quote → Won | Lost.
          </p>
        </div>
        <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
          Pipeline board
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
          <h2 className="mt-8 text-lg font-semibold text-white">Open opportunities</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            One-click Won / Lost on each row. Account YTD softness is why the account is soft — name still opens
            detail.
          </p>
          <div className="ui-card mt-4 overflow-hidden">
            <OpenOpportunitiesTable opportunities={dash.openOpportunities} />
          </div>
        </OpportunityVarianceScope>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
