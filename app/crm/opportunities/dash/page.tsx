import type { Metadata } from "next";
import Link from "next/link";
import { UiError } from "../../../components/UiStates";
import { crmAccountsTenantId } from "../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../lib/crm/opportunitiesDash";
import { CRM_OPPORTUNITIES_HREF } from "../../../lib/crm/opportunityRoutes";
import ChromeProductLabel from "../../../components/ChromeProductLabel";
import { CRM_PRODUCT_NAME } from "../../../lib/brand";
import CrmOpportunitiesFrame from "../CrmOpportunitiesFrame";
import OpenOpportunitiesTable from "../OpenOpportunitiesTable";
import OpportunitiesKpiStrip from "../OpportunitiesKpiStrip";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open Opportunities Dash · Ask Mike CRM",
  description: "KPI cards and open opportunity list from public.crm_opportunities.",
};

export default async function CrmOpportunitiesDashPage() {
  let error = "";
  let dash = null;
  try {
    const tenantId = await crmAccountsTenantId();
    const data = await listCrmOpportunities({ tenantId: tenantId });
    dash = buildOpenOpportunitiesDash(data.opportunities);
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load open opportunities dash";
  }

  return (
    <CrmOpportunitiesFrame>
      <ChromeProductLabel>{CRM_PRODUCT_NAME}</ChromeProductLabel>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Open Opportunities Dash</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Sales Scorecard pattern: metrics above, open list below. Stages Lead → Quote → Won | Lost.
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
        <>
          <OpportunitiesKpiStrip dash={dash} />
          <h2 className="mt-8 text-lg font-semibold text-white">Open opportunities</h2>
          <p className="mt-1 text-sm text-m-text-muted">
            One-click Won / Lost on each row. Name still opens detail if you need it.
          </p>
          <div className="ui-card mt-4 overflow-hidden">
            <OpenOpportunitiesTable opportunities={dash.openOpportunities} />
          </div>
        </>
      ) : null}
    </CrmOpportunitiesFrame>
  );
}
