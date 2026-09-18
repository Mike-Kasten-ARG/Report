import type { Metadata } from "next";
import Link from "next/link";
import { UiError } from "../../components/UiStates";
import { listCrmAccounts } from "../../lib/crm/accounts";
import { listCrmOpportunities } from "../../lib/crm/opportunities";
import { crmAccountsTenantId } from "../../lib/crm/accountsAuth";
import { formatCrmMoney, opportunityMatchesQuery, buildOpportunityPipeline } from "../../lib/crm/opportunityModel";
import { buildOpenOpportunitiesDash } from "../../lib/crm/opportunitiesDash";
import { CRM_OPPORTUNITIES_DASH_HREF, CRM_QUOTES_HREF, searchQueryFromParams } from "../../lib/crm/opportunityRoutes";
import ChromeProductLabel from "../../components/ChromeProductLabel";
import { CRM_PRODUCT_NAME } from "../../lib/brand";
import CrmOpportunitiesFrame from "./CrmOpportunitiesFrame";
import OpenOpportunitiesTable from "./OpenOpportunitiesTable";
import OpportunitiesKpiStrip from "./OpportunitiesKpiStrip";
import OpportunityEditor, { type AccountOption } from "./OpportunityEditor";
import OpportunityPipeline from "./OpportunityPipeline";
import OpportunitySearchForm from "./OpportunitySearchForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Opportunities · Ask Mike CRM",
  description: "Open opportunities dash and pipeline from public.crm_opportunities.",
};

export default async function CrmOpportunitiesPage({
  searchParams,
}: {
  searchParams: { q?: string | string[]; stage?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  let error = "";
  let dash = null;
  let pipeline = null;
  let accounts: AccountOption[] = [];
  try {
    const tenantId = await crmAccountsTenantId();
    const data = await listCrmOpportunities({ tenantId: tenantId });
    dash = buildOpenOpportunitiesDash(data.opportunities);
    const filtered = q
      ? data.opportunities.filter(function (row) {
          return opportunityMatchesQuery(row, q);
        })
      : data.opportunities;
    pipeline = buildOpportunityPipeline(filtered);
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

  const openRows = q && dash
    ? dash.openOpportunities.filter(function (row) {
        return opportunityMatchesQuery(row, q);
      })
    : dash
      ? dash.openOpportunities
      : [];

  return (
    <CrmOpportunitiesFrame>
      <ChromeProductLabel>{CRM_PRODUCT_NAME}</ChromeProductLabel>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Opportunities</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Open Opportunities Dash: KPI cards on top, open list below. Stages are Lead → Quote → Won | Lost from{" "}
            <code className="text-white/80">public.crm_opportunities</code>.{" "}
            <Link href={CRM_OPPORTUNITIES_DASH_HREF} className="text-m-accent hover:underline">
              Dash view
            </Link>
            {" · "}
            <Link href={CRM_QUOTES_HREF} className="text-m-accent hover:underline">
              Quotes
            </Link>
            .
          </p>
        </div>
      </div>
      {error ? (
        <div className="mt-6">
          <UiError error={error} />
        </div>
      ) : (
        <>
          {dash ? <OpportunitiesKpiStrip dash={dash} /> : null}
          <h2 className="mt-8 text-lg font-semibold text-white">Open opportunities</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            Name, account, stage, amount, owner, close date. Won / Lost marks the row in one click.
          </p>
          <div className="ui-card mt-4 overflow-hidden">
            <OpenOpportunitiesTable opportunities={openRows} />
          </div>
          <OpportunitySearchForm q={q} />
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
            <p className="mt-1 mb-4 text-sm text-m-text-muted">Kanban board for Lead, Quote, Won, and Lost.</p>
            {pipeline ? <OpportunityPipeline opportunities={pipeline.opportunities} byStage={pipeline.byStage} /> : null}
          </div>
        </>
      )}
    </CrmOpportunitiesFrame>
  );
}
