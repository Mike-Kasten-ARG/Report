/**
 * Server load for the Collections homepage KPI strip.
 * Reuses the LIVE manager-strip loader — no extra NTE reads, no Hermes.
 */

import { PUBLIC_SETUP_MESSAGE } from "../auth/setupHttpCopy";
import { TenantAuthError, getSessionTenant } from "../auth/sessionTenant";
import {
  buildCollectionsHomepageKpis,
  emptyCollectionsHomepageKpis,
  type CollectionsHomepageKpis,
} from "./homepage";
import {
  collectionsSetupHttpStatus,
  isCollectionsMissingRelation,
  isCollectionsPermissionError,
} from "./dbAccess";
import { loadCollectionsManagerStrip } from "./loadManagerStrip";

export function homepageWarningText(reason: unknown, label: string): string {
  const fallback = "Could not load " + label + ".";
  if (reason instanceof TenantAuthError) return reason.message;
  const message = reason && (reason as Error).message ? String((reason as Error).message) : "";
  if (!message) return fallback;
  if (
    collectionsSetupHttpStatus(message) === 503 ||
    isCollectionsMissingRelation(reason) ||
    isCollectionsPermissionError(reason)
  ) {
    return label + ": " + PUBLIC_SETUP_MESSAGE;
  }
  return fallback;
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
      warnings: [homepageWarningText(reason, "Collections KPIs")],
    };
  }
}
