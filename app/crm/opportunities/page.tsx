import type { Metadata } from "next";
import Link from "next/link";
import { DataTimestamp } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";
import { listCrmAccounts } from "../../lib/crm/accounts";
import { listCrmOpportunities } from "../../lib/crm/opportunities";
import { resolveCrmPageContext } from "../../lib/crm/accountsAuth";
import { formatCrmMoney, opportunityMatchesQuery, buildOpportunityPipeline } from "../../lib/crm/opportunityModel";
import { buildOpenOpportunitiesDash } from "../../lib/crm/opportunitiesDash";
import { CRM_OPPORTUNITIES_DASH_HREF, CRM_QUOTES_HREF, ownerFilterFromParams, searchQueryFromParams } from "../../lib/crm/opportunityRoutes";
import { opportunityMatchesOwnerFilter } from "../../lib/crm/ownerFilters";
import { attachStalePipeline } from "../../lib/crm/stalePipelineLoad";
import { filterStaleOpportunities, staleDaysFromParams, staleOnlyFromParams } from "../../lib/crm/stalePipeline";
import { OpportunityVarianceScope } from "../../components/crm/OpportunityVarianceScope";
import CrmOpportunitiesFrame from "./CrmOpportunitiesFrame";
import OpenOpportunitiesTable from "./OpenOpportunitiesTable";
import OpportunitiesKpiStrip from "./OpportunitiesKpiStrip";
import OpportunitiesSoftnessBar from "./OpportunitiesSoftnessBar";
import OpportunityEditor, { type AccountOption } from "./OpportunityEditor";
import OpportunityPipeline from "./OpportunityPipeline";
import OpportunitySearchForm from "./OpportunitySearchForm";
import StalePipelineFilter from "./StalePipelineFilter";
import { demoPayload } from "../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Opportunities · Ask Mike CRM",
  description: "Open opportunities dash and pipeline from public.crm_opportunities.",
};

export default async function CrmOpportunitiesPage({
  searchParams,
}: {
  searchParams: { q?: string | string[]; stage?: string | string[]; stale?: string | string[]; staleDays?: string | string[]; owner?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  const owner = ownerFilterFromParams(searchParams);
  const staleOnly = staleOnlyFromParams(searchParams);
  const staleDays = staleDaysFromParams(searchParams);
  let error = "";
  let dash = null;
  let pipeline = null;
  let accounts: AccountOption[] = [];
  let bookScope = null as Awaited<ReturnType<typeof resolveCrmPageContext>>["scope"] | null;
  try {
    const ctx = await resolveCrmPageContext();
    const tenantId = ctx.tenantId;
    bookScope = ctx.scope;
    const [listed, accountRows] = await Promise.all([
      listCrmOpportunities({ tenantId: tenantId, scope: ctx.scope }),
      listCrmAccounts({ tenantId: tenantId, limit: 400, scope: ctx.scope }).catch(function () {
        return [] as Awaited<ReturnType<typeof listCrmAccounts>>;
      }),
    ]);
    const marked = await attachStalePipeline(listed.opportunities, { tenantId: tenantId, days: staleDays });
    const scoped = owner
      ? marked.filter(function (row) {
          return opportunityMatchesOwnerFilter(row, owner, ctx.scope);
        })
      : marked;
    const opportunities = await demoPayload(scoped);
    dash = buildOpenOpportunitiesDash(opportunities);
    const filtered = q
      ? opportunities.filter(function (row) {
          return opportunityMatchesQuery(row, q);
        })
      : opportunities;
    pipeline = buildOpportunityPipeline(filtered);
    accounts = accountRows.map(function (account) {
      return { nteCustomerId: account.nteCustomerId, name: account.name };
    });
    accounts = await demoPayload(accounts);
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load CRM opportunities";
  }

  const matchedOpen = q && dash
    ? dash.openOpportunities.filter(function (row) {
        return opportunityMatchesQuery(row, q);
      })
    : dash
      ? dash.openOpportunities
      : [];
  const staleCount = matchedOpen.filter(function (row) {
    return "stale" in row && row.stale;
  }).length;
  const openRows = filterStaleOpportunities(matchedOpen, staleOnly);

  return (
    <CrmOpportunitiesFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike CRM</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Opportunities</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Open Opportunities Dash: KPI cards on top, open list below. Account YTD softness sits next to each
            deal — same variance as the account page, not a separate BI tab. Stages are Lead → Quote → Won | Lost
            from <code className="text-white/80">public.crm_opportunities</code>.{" "}
            <Link href={CRM_OPPORTUNITIES_DASH_HREF} className="text-m-accent hover:underline">
              Dash view
            </Link>
            {" · "}
            <Link href={CRM_QUOTES_HREF} className="text-m-accent hover:underline">
              Quotes
            </Link>
            .
          </p>
          <DataTimestamp
            asOf={dash ? dash.asOf : null}
            extra="Open pipeline from public.crm_opportunities"
          />
        </div>
      </div>
      {error ? (
        <div className="mt-6">
          <UiError error={error} />
        </div>
      ) : (
        <OpportunityVarianceScope
          opportunities={(openRows || []).concat(pipeline ? pipeline.opportunities : [])}
        >
          {dash ? <OpportunitiesKpiStrip dash={dash} /> : null}
          <OpportunitiesSoftnessBar />
          <h2 className="mt-8 text-lg font-semibold text-white">Open opportunities</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            Name, account, account YTD softness, stage, amount, owner, close date. Won / Lost marks the row in one
            click. A red Stale badge means no logged call, email, or note in {staleDays} days.
          </p>
          <StalePipelineFilter q={q} owner={owner} staleOnly={staleOnly} staleDays={staleDays} staleCount={staleCount} />
          <div className="ui-card mt-4 overflow-hidden">
            <OpenOpportunitiesTable opportunities={openRows} staleOnly={staleOnly} owner={owner} />
          </div>
          <OpportunitySearchForm q={q} staleOnly={staleOnly} staleDays={staleDays} owner={owner} scope={bookScope} />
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
            <h2 className="mt-8 text-lg font-semibold text-white">Pipeline board</h2>
            <p className="mt-1 mb-4 text-sm text-m-text-muted">
              Kanban board for Lead, Quote, Won, and Lost. Softness on each card is the account’s YTD vs last year.
            </p>
            {pipeline ? <OpportunityPipeline opportunities={pipeline.opportunities} byStage={pipeline.byStage} /> : null}
          </div>
        </OpportunityVarianceScope>
      )}
    </CrmOpportunitiesFrame>
  );
}
