/**
 * Server load for the CRM homepage KPI strip.
 * Cheap sources only: opportunities dash, prospects, quotes.
 * Skip nte_customer / nte_contacts COUNT — those stay lite on their own pages.
 */

import { type CrmBookScope } from "../auth/crmRoles";
import { crmAccountsTenantId, resolveSessionCrmScope } from "./accountsAuth";
import {
  buildCrmHomepageKpis,
  emptyCrmHomepageKpis,
  type CrmHomepageKpis,
} from "./homepage";
import { listCrmActivity } from "./activity";
import type { CrmActivityNote } from "./activityModel";
import { listCrmOpportunities } from "./opportunities";
import { buildOpenOpportunitiesDash } from "./opportunitiesDash";
import type { CrmOpportunity } from "./opportunityModel";
import { listCrmProspects } from "./prospects";
import type { CrmProspect } from "./prospectModel";
import { summarizeWarehouseQuotes } from "./quoteTruth";
import { CRM_GENERIC_SETUP, crmPageError, isCrmSetupMessage } from "./schemaErrors";

export function homepageWarningText(reason: unknown, label: string): string {
  const fallback = "Could not load " + label + ".";
  const message = reason && (reason as Error).message ? String((reason as Error).message) : "";
  if (isCrmSetupMessage(message)) return label + ": " + CRM_GENERIC_SETUP;
  return crmPageError(reason, fallback);
}

export async function loadCrmHomepage(opts?: {
  tenantId?: string;
  companyTag?: string | null;
  scope?: CrmBookScope | null;
}): Promise<{
  kpis: CrmHomepageKpis;
  warnings: string[];
  opportunities: CrmOpportunity[];
  prospects: CrmProspect[] | null;
  prospectsTruncated: boolean;
  notes: CrmActivityNote[] | null;
}> {
  const tenantId = opts && opts.tenantId ? String(opts.tenantId) : await crmAccountsTenantId();
  const companyTag = String((opts && opts.companyTag) || "").trim();
  const scope = opts && "scope" in opts ? opts.scope : await resolveSessionCrmScope({ tenantId: tenantId, companyTag: companyTag });
  const warnings: string[] = [];
  const settled = await Promise.allSettled([
    listCrmOpportunities({ tenantId: tenantId, companyTag: companyTag, limit: 400, scope: scope }),
    listCrmProspects({ tenantId: tenantId, limit: 200 }),
    summarizeWarehouseQuotes({
      tenantId: tenantId,
      companyTag: companyTag,
      scope: scope,
      conversion: false,
    }),
    listCrmActivity({ tenantId: tenantId, companyTag: companyTag, scope: scope, limit: 8 }),
  ]);

  let dash = null;
  let opportunities: CrmOpportunity[] = [];
  let prospects: CrmProspect[] | null = null;
  let notes: CrmActivityNote[] | null = null;
  let quotesCount: number | null = null;
  let quotesConverted: number | null = null;

  if (settled[0].status === "fulfilled") {
    opportunities = settled[0].value.opportunities;
    dash = buildOpenOpportunitiesDash(opportunities);
  } else {
    warnings.push(homepageWarningText(settled[0].reason, "Open opportunities"));
  }

  if (settled[1].status === "fulfilled") {
    prospects = settled[1].value.prospects;
  } else {
    warnings.push(homepageWarningText(settled[1].reason, "Prospects"));
  }

  if (settled[2].status === "fulfilled") {
    quotesCount = settled[2].value.total;
    quotesConverted = settled[2].value.converted;
  } else {
    warnings.push(homepageWarningText(settled[2].reason, "Quotes"));
  }

  if (settled[3].status === "fulfilled") {
    notes = settled[3].value;
  } else {
    notes = null;
    console.warn("[crm/homepage] Failed to load latest activity notes");
  }

  const book = {
    opportunities: opportunities,
    prospects: prospects,
    prospectsTruncated: !!(prospects && prospects.length >= 200),
    notes: notes,
  };

  if (!dash && !prospects && quotesCount == null) {
    return { kpis: emptyCrmHomepageKpis(), warnings: warnings, ...book };
  }

  return {
    kpis: buildCrmHomepageKpis({
      dash: dash,
      prospects: prospects,
      quotesCount: quotesCount,
      quotesConverted: quotesConverted,
    }),
    warnings: warnings,
    ...book,
  };
}
