/**
 * Server load for the CRM homepage KPI strip.
 * Cheap sources only: opportunities dash, prospects, quotes.
 * Skip nte_customer / nte_contacts COUNT — those stay lite on their own pages.
 */

import { crmAccountsTenantId } from "./accountsAuth";
import {
  buildCrmHomepageKpis,
  emptyCrmHomepageKpis,
  type CrmHomepageKpis,
} from "./homepage";
import { listCrmOpportunities, listCrmQuotes } from "./opportunities";
import { buildOpenOpportunitiesDash } from "./opportunitiesDash";
import { listCrmProspects } from "./prospects";

function warningText(reason: unknown, label: string): string {
  const message = reason && (reason as Error).message ? String((reason as Error).message) : "";
  return message ? label + ": " + message : "Could not load " + label + ".";
}

export async function loadCrmHomepage(opts?: { tenantId?: string }): Promise<{
  kpis: CrmHomepageKpis;
  warnings: string[];
}> {
  const tenantId = opts && opts.tenantId ? String(opts.tenantId) : await crmAccountsTenantId();
  const warnings: string[] = [];
  const settled = await Promise.allSettled([
    listCrmOpportunities({ tenantId: tenantId, limit: 400 }),
    listCrmProspects({ tenantId: tenantId, limit: 200 }),
    listCrmQuotes({ tenantId: tenantId, limit: 400 }),
  ]);

  let dash = null;
  let prospects = null;
  let quotes = null;

  if (settled[0].status === "fulfilled") {
    dash = buildOpenOpportunitiesDash(settled[0].value.opportunities);
  } else {
    warnings.push(warningText(settled[0].reason, "Open opportunities"));
  }

  if (settled[1].status === "fulfilled") {
    prospects = settled[1].value.prospects;
  } else {
    warnings.push(warningText(settled[1].reason, "Prospects"));
  }

  if (settled[2].status === "fulfilled") {
    quotes = settled[2].value.quotes;
  } else {
    warnings.push(warningText(settled[2].reason, "Quotes"));
  }

  if (!dash && !prospects && !quotes) {
    return { kpis: emptyCrmHomepageKpis(), warnings: warnings };
  }

  return {
    kpis: buildCrmHomepageKpis({ dash: dash, prospects: prospects, quotes: quotes }),
    warnings: warnings,
  };
}
