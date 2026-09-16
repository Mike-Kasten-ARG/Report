import { loadPromiseSummaries } from "../collections/store";
import {
  crmCollectionsCustomerId,
  parseCrmCollectionsPtpCounts,
  type CrmCollectionsPtpCounts,
} from "./collectionsBridge";

/**
 * Live PTP counts for Account detail. Same payload as
 * GET /api/collections/promises/summary?customerId=
 * Fail-soft: missing schema / tenant / DB must not break CRM detail.
 */
export async function loadCrmCollectionsPtpCounts(opts: {
  tenantId: string;
  customerId?: string | null;
}): Promise<CrmCollectionsPtpCounts | null> {
  const customerId = crmCollectionsCustomerId(opts.customerId);
  if (!customerId) return null;
  try {
    const data = await loadPromiseSummaries(opts.tenantId, { customerId: customerId });
    return parseCrmCollectionsPtpCounts(
      { customers: data.customers, byCustomerId: data.byCustomerId },
      customerId
    );
  } catch {
    return null;
  }
}
