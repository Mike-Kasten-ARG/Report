/**
 * Server load for the Collections homepage KPI strip.
 * Reuses the LIVE manager-strip loader — no extra NTE reads, no Hermes.
 */

import { TenantAuthError, getSessionTenant } from "../auth/sessionTenant";
import {
  buildCollectionsHomepageKpis,
  emptyCollectionsHomepageKpis,
  type CollectionsHomepageKpis,
} from "./homepage";
import { loadCollectionsManagerStrip } from "./loadManagerStrip";

function warningText(reason: unknown, label: string): string {
  const message = reason && (reason as Error).message ? String((reason as Error).message) : "";
  return message ? label + ": " + message : "Could not load " + label + ".";
}

export async function loadCollectionsHomepage(): Promise<{
  kpis: CollectionsHomepageKpis;
  warnings: string[];
}> {
  try {
    const tenant = await getSessionTenant();
    const strip = await loadCollectionsManagerStrip({
      companyTag: tenant.tenantCompanyTag,
      tenantId: tenant.tenantId,
    });
    const warnings: string[] = [];
    if (strip.aging && !strip.aging.available && strip.aging.note) {
      warnings.push(strip.aging.note);
    }
    return {
      kpis: buildCollectionsHomepageKpis(strip),
      warnings: warnings,
    };
  } catch (reason) {
    if (reason instanceof TenantAuthError) {
      return { kpis: emptyCollectionsHomepageKpis(), warnings: [reason.message] };
    }
    return {
      kpis: emptyCollectionsHomepageKpis(),
      warnings: [warningText(reason, "Collections KPIs")],
    };
  }
}
