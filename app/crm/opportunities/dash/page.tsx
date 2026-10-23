import type { Metadata } from "next";
import Link from "next/link";
import { DataTimestamp } from "../../../components/DashLoadStates";
import CrmUiError from "../../../components/crm/CrmUiError";
import { crmUserFacingError } from "../../../lib/crm/userFacing";
import { resolveCrmPageContext } from "../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../lib/crm/opportunitiesDash";
import { CRM_OPPORTUNITIES_HREF, CRM_QUOTES_HREF, crmOpportunitiesDashHref, ownerFilterFromParams } from "../../../lib/crm/opportunityRoutes";
import { opportunityMatchesOwnerFilter } from "../../../lib/crm/ownerFilters";
import { emptyQuoteConversionIntel } from "../../../lib/crm/quoteConversion";
import { summarizeWarehouseQuotes } from "../../../lib/crm/quoteTruth";
import { scopeForOwnerFilter } from "../../../lib/crm/rolePreviewApply";
import { attachStalePipeline } from "../../../lib/crm/stalePipelineLoad";
import { staleDaysFromParams } from "../../../lib/crm/stalePipeline";
import { OpportunityVarianceScope } from "../../../components/crm/OpportunityVarianceScope";
import CrmOwnerFilterChips from "../../../components/crm/CrmOwnerFilterChips";
import CrmOpportunitiesFrame from "../CrmOpportunitiesFrame";
import OpportunitiesKpiStrip from "../OpportunitiesKpiStrip";
import OpportunitiesManagerPanels from "../OpportunitiesManagerPanels";
import OpportunitiesSoftnessBar from "../OpportunitiesSoftnessBar";
import QuotesConversionPanel from "../../quotes/QuotesConversionPanel";
import { demoPayload } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manager Dashboard · Ask Mike CRM",
  description: "Pipeline KPIs, rep performance, aging, and weighted forecast.",
};

export default async function CrmOpportunitiesDashPage({
  searchParams,
}: {
  searchParams?: { stale?: string | string[]; staleDays?: string | string[]; owner?: string | string[] };
}) {
  const staleDays = staleDaysFromParams(searchParams);
  const owner = ownerFilterFromParams(searchParams);
  let error = "";
  let dash = null;
  let staleCount = 0;
  let bookScope = null as Awaited<ReturnType<typeof resolveCrmPageContext>>["scope"] | null;
  let quoteConversion = emptyQuoteConversionIntel();
  let quoteConversionReady = false;
  let quoteConversionError = "";
  try {
    const ctx = await resolveCrmPageContext();
    bookScope = ctx.scope;
    const narrowed = owner
      ? await scopeForOwnerFilter(ctx.scope, owner, { tenantId: ctx.tenantId })
      : { scope: ctx.scope, assignedNums: null as string[] | null };
    const [listed, quoteSummary] = await Promise.all([
      listCrmOpportunities({ tenantId: ctx.tenantId, scope: ctx.scope }),
      summarizeWarehouseQuotes({
        tenantId: ctx.tenantId,
        scope: narrowed.scope,
        conversion: true,
        owner: owner,
        assignedNums: narrowed.assignedNums,
      }).catch(function (
        reason: unknown
      ) {
        quoteConversionError = crmUserFacingError(reason, "Failed to load quote conversion");
        return null;
      }),
    ]);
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
    staleCount = dash.openOpportunities.filter(function (row) {
      return "stale" in row && row.stale;
    }).length;
    dash = await demoPayload(dash);
    if (quoteSummary) {
      quoteConversion = quoteSummary.conversion;
      quoteConversionReady = true;
    }
  } catch (e: any) {
    error = crmUserFacingError(e, "Failed to load manager dashboard");
  }

  return (
    <CrmOpportunitiesFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike CRM</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Manager Dashboard</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Scorecard for the signed-in book: open $, weighted forecast, aging, opportunity conversion, quote →
            order conversion, and owner performance. Owner chips narrow the scorecard — they are not Master.
            Work deals on the{" "}
            <Link href={CRM_OPPORTUNITIES_HREF} className="text-m-accent hover:underline">
              Pipeline
            </Link>{" "}
            board — this page is not a second deal list.
          </p>
          <DataTimestamp
            asOf={dash ? dash.asOf : null}
            extra="Open pipeline from the CRM book"
          />
        </div>
        <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
          Pipeline
        </Link>
      </div>
      {error ? (
        <div className="mt-6">
          <CrmUiError error={error} />
        </div>
      ) : dash ? (
        <OpportunityVarianceScope opportunities={dash.openOpportunities}>
          <CrmOwnerFilterChips
            scope={bookScope}
            owner={owner}
            hrefFor={function (chip) {
              return crmOpportunitiesDashHref({ staleDays: staleDays, owner: chip.key });
            }}
          />
          <OpportunitiesKpiStrip dash={dash} />
          <section className="mt-8">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">Quote → order</h2>
                <p className="mt-1 text-sm text-m-text-muted">
                  Warehouse quotes, not opportunity stage conversion. Drill the{" "}
                  <Link href={CRM_QUOTES_HREF} className="text-m-accent hover:underline">
                    Quotes
                  </Link>{" "}
                  list — this page stays a scorecard.
                </p>
              </div>
            </div>
            {quoteConversionError ? (
              <p className="text-sm text-m-text-muted">{quoteConversionError}</p>
            ) : (
              <QuotesConversionPanel conversion={quoteConversion} ready={quoteConversionReady} owner={owner} compact />
            )}
          </section>
          <OpportunitiesSoftnessBar />
          <OpportunitiesManagerPanels dash={dash} staleCount={staleCount} staleDays={staleDays} />
        </OpportunityVarianceScope>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
