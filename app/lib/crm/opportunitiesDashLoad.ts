/**
 * Shared Manager Dashboard load — same query + rollup as
 * GET /api/crm/opportunities/dash and Ask Mike pipeline answers.
 * Reuses listCrmOpportunities + buildOpenOpportunitiesDash. No new SQL.
 */

import type { CrmBookScope } from "../auth/crmRoles";
import { listCrmOpportunities } from "./opportunities";
import { buildOpenOpportunitiesDash, type OpenOpportunitiesDash } from "./opportunitiesDash";
import type { CrmOpportunity } from "./opportunityModel";

export { mergeOpenOpportunityRows } from "./opportunitiesDash";

export const CRM_OPEN_OPPS_DASH_LIMIT = 500;

export type OpenOpportunitiesDashLoad = {
  dash: OpenOpportunitiesDash;
  opportunities: CrmOpportunity[];
  source: Awaited<ReturnType<typeof listCrmOpportunities>>["source"];
};

export async function loadOpenOpportunitiesDash(opts: {
  tenantId: string;
  scope?: CrmBookScope | null;
  limit?: number;
  now?: Date;
}): Promise<OpenOpportunitiesDashLoad> {
  const listed = await listCrmOpportunities({
    tenantId: opts.tenantId,
    limit: opts.limit != null ? opts.limit : CRM_OPEN_OPPS_DASH_LIMIT,
    scope: opts.scope,
  });
  return {
    dash: buildOpenOpportunitiesDash(listed.opportunities, opts.now),
    opportunities: listed.opportunities,
    source: listed.source,
  };
}
