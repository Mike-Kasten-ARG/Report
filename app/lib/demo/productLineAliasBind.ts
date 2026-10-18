/**
 * Server-only Demo product-line invert. Keep SQL / session out of
 * productLineAlias.ts so client overlay.ts can import the forward alias.
 * Candidate DISTINCT reads live in resolveIdentityFilter.ts.
 */
import {
  bindProductLineAliasMap,
  buildProductLineAliasMap,
} from "./productLineAlias";
import { loadProductLineCandidates } from "./resolveIdentityFilter";
import { sessionDemoEnabled } from "./session";

function requestHasProductLineParam(request: Request): boolean {
  try {
    const params = new URL(request.url).searchParams;
    return !!(params.get("productLine") || params.get("line") || params.get("priceGroup"));
  } catch {
    return false;
  }
}

/** Bind alias→real map for this Demo request so parseYearMonth can invert. */
export async function bindDemoProductLineRequest(
  request: Request,
  companyTag?: string | null,
  demoEnabled?: boolean
) {
  if (!requestHasProductLineParam(request)) return;
  const demo = demoEnabled == null ? await sessionDemoEnabled() : !!demoEnabled;
  if (!demo) return;
  const candidates = await loadProductLineCandidates(companyTag == null ? null : companyTag);
  bindProductLineAliasMap(buildProductLineAliasMap(candidates));
}
