import type { Metadata } from "next";
import Link from "next/link";
import { DataTimestamp } from "../../../components/DashLoadStates";
import { UiError } from "../../../components/UiStates";
import { resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../lib/crm/opportunities";
import type { CrmOpportunity } from "../../../lib/crm/opportunityModel";
import { buildOpenOpportunitiesDash } from "../../../lib/crm/opportunitiesDash";
import { CRM_OPPORTUNITIES_HREF, crmOpportunitiesDashHref, ownerFilterFromParams } from "../../../lib/crm/opportunityRoutes";
import { opportunityMatchesOwnerFilter } from "../../../lib/crm/ownerFilters";
import { attachStalePipeline } from "../../../lib/crm/stalePipelineLoad";
import { filterStaleOpportunities, staleDaysFromParams, staleOnlyFromParams } from "../../../lib/crm/stalePipeline";
import { OpportunityVarianceScope } from "../../../components/crm/OpportunityVarianceScope";
import CrmOpportunitiesFrame from "../CrmOpportunitiesFrame";
import OpenOpportunitiesTable from "../OpenOpportunitiesTable";
import OpportunitiesKpiStrip from "../OpportunitiesKpiStrip";
import OpportunitiesSoftnessBar from "../OpportunitiesSoftnessBar";
import CrmOwnerFilterChips from "../../../components/crm/CrmOwnerFilterChips";
import StalePipelineFilter from "../StalePipelineFilter";
import { demoPayload } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open Opportunities Dash · Ask Mike CRM",
  description: "KPI cards and open opportunity list from public.crm_opportunities.",
};

export default async function CrmOpportunitiesDashPage({
  searchParams,
}: {
  searchParams?: { stale?: string | string[]; staleDays?: string | string[]; owner?: string | string[] };
}) {
  const staleOnly = staleOnlyFromParams(searchParams);
  const staleDays = staleDaysFromParams(searchParams);
  const owner = ownerFilterFromParams(searchParams);
  let error = "";
  let dash = null;
  let openRows: CrmOpportunity[] = [];
  let staleCount = 0;
  let bookScope = null as Awaited<ReturnType<typeof resolveCrmPageContext>>["scope"] | null;
  try {
    const ctx = await resolveCrmPageContext();
    bookScope = ctx.scope;
    const listed = await listCrmOpportunities({ tenantId: ctx.tenantId, scope: ctx.scope });
    const listedRows = owner
      ? listed.opportunities.filter(function (row) {
          return opportunityMatchesOwnerFilter(row, owner, ctx.scope);
        })
      : listed.opportunities;
    const opportunities = await attachStalePipeline(listedRows, {
      tenantId: ctx.tenantId,
      days: staleDays,
    });
    dash = buildOpenOpportunitiesDash(opportunities);
    staleCount = opportunities.filter(function (row) {
      return row.stale;
    }).length;
    openRows = filterStaleOpportunities(dash.openOpportunities, staleOnly);
    dash = await demoPayload(dash);
    openRows = await demoPayload(openRows);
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
          <DataTimestamp
            asOf={dash ? dash.asOf : null}
            extra="Open pipeline from public.crm_opportunities"
          />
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
            detail. A red Stale badge means no logged call, email, or note in {staleDays} days.
          </p>
          <CrmOwnerFilterChips
            scope={bookScope}
            owner={owner}
            hrefFor={function (chip) {
              return crmOpportunitiesDashHref({ stale: staleOnly, staleDays: staleDays, owner: chip.key });
            }}
          />
          <StalePipelineFilter owner={owner} staleOnly={staleOnly} staleDays={staleDays} staleCount={staleCount} dash />
          <div className="ui-card mt-4 overflow-hidden">
            <OpenOpportunitiesTable opportunities={openRows} staleOnly={staleOnly} owner={owner} />
          </div>
        </OpportunityVarianceScope>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
