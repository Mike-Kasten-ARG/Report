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

/** Bind the full warehouse map on every Demo request so outbound codes stay unique. */
export async function bindDemoProductLineRequest(
  _request: Request,
  companyTag?: string | null,
  demoEnabled?: boolean
) {
  const demo = demoEnabled == null ? await sessionDemoEnabled() : !!demoEnabled;
  if (!demo) return;
  const candidates = await loadProductLineCandidates(companyTag == null ? null : companyTag);
  bindProductLineAliasMap(buildProductLineAliasMap(candidates));
}
