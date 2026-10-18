import { loadVendors } from "./purchasingLib";
import { resolveDemoPurchasingFields } from "./demo/resolveIdentityFilter";
import { sessionDemoEnabled } from "./demo/session";

export async function resolveDemoPurchasingQuery(q: {
  vendor?: string | null;
  buyer?: string | null;
  companyTag?: string | null;
  [key: string]: unknown;
}) {
  if (!q.vendor && !q.buyer) return q;
  if (!(await sessionDemoEnabled())) return q;
  const catalogs = (
    await loadVendors(
      Object.assign({}, q, {
        vendor: null,
        buyer: null,
        q: null,
        po: null,
      })
    )
  ).catalogs;
  return resolveDemoPurchasingFields(q, catalogs);
}
