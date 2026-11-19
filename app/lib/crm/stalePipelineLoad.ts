/**
 * Server helper: attach CRM #2 last-activity timestamps to listed opportunities.
 * Reads public.crm_activities only. Never CREATE/ALTER at request time.
 * Hard rule: no commission fields or copy.
 */

import type { CrmBookScope } from "../auth/crmRoles";
import { clientError, isClientError } from "../http/clientError";
import { lastActivityAtByOpportunityIds } from "./activitiesMvp";
import { isOpenOpportunityStage } from "./opportunityModel";
import type { CrmOpportunity } from "./opportunityModel";
import { markStaleOpportunities, parseStaleDays, type CrmStaleOpportunity } from "./stalePipeline";

export async function attachStalePipeline(
  opportunities: CrmOpportunity[],
  opts: { tenantId: string; scope: CrmBookScope; days?: unknown; asOf?: string | null }
): Promise<CrmStaleOpportunity[]> {
  if (!opts.scope) throw clientError(400, "scope is required");
  const ids: string[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    if (opportunities[i].id && isOpenOpportunityStage(opportunities[i].stage)) {
      ids.push(opportunities[i].id);
    }
  }
  let lastActivityById: Record<string, string> = {};
  try {
    lastActivityById = await lastActivityAtByOpportunityIds({
      tenantId: opts.tenantId,
      opportunityIds: ids,
      scope: opts.scope,
    });
  } catch (err) {
    if (isClientError(err) && err.status === 400) throw err;
    lastActivityById = {};
  }
  return markStaleOpportunities(opportunities, {
    lastActivityById: lastActivityById,
    days: parseStaleDays(opts.days),
    asOf: opts.asOf,
  });
}
