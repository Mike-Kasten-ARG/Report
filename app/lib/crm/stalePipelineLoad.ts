/**
 * Server helper: attach CRM #2 last-activity timestamps to listed opportunities.
 * Reads public.crm_activities only. Never CREATE/ALTER at request time.
 * Hard rule: no commission fields or copy.
 */

import { lastActivityAtByOpportunityIds } from "./activitiesMvp";
import { isOpenOpportunityStage } from "./opportunityModel";
import type { CrmOpportunity } from "./opportunityModel";
import { markStaleOpportunities, parseStaleDays, type CrmStaleOpportunity } from "./stalePipeline";

export async function attachStalePipeline(
  opportunities: CrmOpportunity[],
  opts: { tenantId: string; days?: unknown; asOf?: string | null }
): Promise<CrmStaleOpportunity[]> {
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
    });
  } catch {
    lastActivityById = {};
  }
  return markStaleOpportunities(opportunities, {
    lastActivityById: lastActivityById,
    days: parseStaleDays(opts.days),
    asOf: opts.asOf,
  });
}
