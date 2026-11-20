import type { Metadata } from "next";
import Link from "next/link";
import { DataTimestamp } from "../../components/DashLoadStates";
import CrmUiError from "../../components/crm/CrmUiError";
import { crmPageError } from "../../lib/crm/schemaErrors";
import { listCrmAccounts } from "../../lib/crm/accounts";
import { listCrmOpportunities } from "../../lib/crm/opportunities";
import CrmPageAccessNotice from "../../components/crm/CrmPageAccessNotice";
import { crmPageDenied, resolveCrmPageContext } from "../../lib/crm/accountsAuth";
import {
  formatCrmMoney,
  isOpenOpportunityStage,
  opportunityMatchesQuery,
  buildOpportunityPipeline,
} from "../../lib/crm/opportunityModel";
import {
  accountIdFromOpportunityParams,
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_QUOTES_HREF,
  newOpportunityFromParams,
  ownerFilterFromParams,
  searchQueryFromParams,
} from "../../lib/crm/opportunityRoutes";
import { opportunityMatchesOwnerFilter } from "../../lib/crm/ownerFilters";
import { attachStalePipeline } from "../../lib/crm/stalePipelineLoad";
import { filterStaleOpportunities, staleDaysFromParams, staleOnlyFromParams } from "../../lib/crm/stalePipeline";
import { OpportunityVarianceScope } from "../../components/crm/OpportunityVarianceScope";
import CrmOpportunitiesFrame from "./CrmOpportunitiesFrame";
import OpenOpportunitiesTable from "./OpenOpportunitiesTable";
import OpportunityEditor, { type AccountOption } from "./OpportunityEditor";
import OpportunityPipeline from "./OpportunityPipeline";
import OpportunitySearchForm from "./OpportunitySearchForm";
import StalePipelineFilter from "./StalePipelineFilter";
import { demoPayload } from "../../lib/demo/session";
import { nyToday } from "../../lib/collections/aging";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pipeline · Ask Mike CRM",
  description: "Working pipeline board and open deal list.",
};

export default async function CrmOpportunitiesPage({
  searchParams,
}: {
  searchParams: {
    q?: string | string[];
    stage?: string | string[];
    stale?: string | string[];
    staleDays?: string | string[];
    owner?: string | string[];
    nteCustomerId?: string | string[];
    new?: string | string[];
  };
}) {
  const q = searchQueryFromParams(searchParams);
  const prefillAccountId = accountIdFromOpportunityParams(searchParams);
  const openNew = newOpportunityFromParams(searchParams);
  const owner = ownerFilterFromParams(searchParams);
  const staleOnly = staleOnlyFromParams(searchParams);
  const staleDays = staleDaysFromParams(searchParams);
  if (await crmPageDenied()) {
    return (
      <CrmOpportunitiesFrame>
        <CrmPageAccessNotice title="Pipeline" />
      </CrmOpportunitiesFrame>
    );
  }
  let error = "";
  let asOf = "";
  let pipeline = null;
  let accounts: AccountOption[] = [];
  let openRows: Awaited<ReturnType<typeof attachStalePipeline>> = [];
  let staleCount = 0;
  let bookScope = null as Awaited<ReturnType<typeof resolveCrmPageContext>>["scope"] | null;
  try {
    const ctx = await resolveCrmPageContext();
    const tenantId = ctx.tenantId;
    bookScope = ctx.scope;
    const [listed, accountRows] = await Promise.all([
      listCrmOpportunities({ tenantId: tenantId, companyTag: ctx.companyTag, scope: ctx.scope }),
      listCrmAccounts({ tenantId: tenantId, companyTag: ctx.companyTag, limit: 400, scope: ctx.scope }).catch(function () {
        return [] as Awaited<ReturnType<typeof listCrmAccounts>>;
      }),
    ]);
    const marked = await attachStalePipeline(listed.opportunities, {
      tenantId: tenantId,
      scope: ctx.scope,
      days: staleDays,
    });
    const scoped = owner
      ? marked.filter(function (row) {
          return opportunityMatchesOwnerFilter(row, owner, ctx.scope);
        })
      : marked;
    const opportunities = await demoPayload(scoped);
    asOf = nyToday();
    const filtered = q
      ? opportunities.filter(function (row) {
          return opportunityMatchesQuery(row, q);
        })
      : opportunities;
    pipeline = buildOpportunityPipeline(filtered);
    const matchedOpen = filtered.filter(function (row) {
      return isOpenOpportunityStage(row.stage);
    });
    staleCount = matchedOpen.filter(function (row) {
      return row.stale;
    }).length;
    openRows = filterStaleOpportunities(matchedOpen, staleOnly);
    accounts = accountRows.map(function (account) {
      return { nteCustomerId: account.nteCustomerId, name: account.name };
    });
    accounts = await demoPayload(accounts);
  } catch (e: any) {
    error = crmPageError(e, "Failed to load CRM opportunities");
  }

  return (
    <CrmOpportunitiesFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike CRM</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-m-text">Pipeline</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Work the book: open list, search, create, and the Lead → Quote → Won | Lost board. Account YTD
            softness sits on each deal — same variance as the account page. KPIs and owner scorecards live on{" "}
            <Link href={CRM_OPPORTUNITIES_DASH_HREF} className="text-m-accent hover:underline">
              Manager Dashboard
            </Link>
            {" · "}
            <Link href={CRM_QUOTES_HREF} className="text-m-accent hover:underline">
              Quotes
            </Link>
            .
          </p>
          <DataTimestamp asOf={asOf || null} extra="Open pipeline from the CRM book" />
        </div>
      </div>
      {error ? (
        <div className="mt-6">
          <CrmUiError error={error} />
        </div>
      ) : (
        <OpportunityVarianceScope
          opportunities={(openRows as Array<{ nteCustomerId?: string | null }>).concat(
            pipeline ? pipeline.opportunities : []
          )}
        >
          <h2 className="mt-8 text-lg font-semibold text-m-text">Open opportunities</h2>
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
            <OpportunityEditor
              mode="create"
              accounts={accounts}
              initialNteCustomerId={prefillAccountId}
              initialOpen={openNew || !!prefillAccountId}
            />
            <h2 className="mt-8 text-lg font-semibold text-m-text">Pipeline board</h2>
            <p className="mt-1 mb-4 text-sm text-m-text-muted">
              Kanban board for Lead, Quote, Won, and Lost. On a phone the stages stack as cards — no sideways
              scroll. Softness on each card is the account’s YTD vs last year.
            </p>
            {pipeline ? <OpportunityPipeline opportunities={pipeline.opportunities} byStage={pipeline.byStage} /> : null}
          </div>
        </OpportunityVarianceScope>
      )}
    </CrmOpportunitiesFrame>
  );
}
