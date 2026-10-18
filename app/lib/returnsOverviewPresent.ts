/**
 * Display-only Demo overlay for Returns Overview payloads.
 * Gated by the caller (session Demo flag). Never ALTERs NTE_*.
 */

import { applyDemoOverlay } from "./demo/overlay";
import { sessionDemoEnabled } from "./demo/session";

export function presentReturnsOverview<T>(data: T, demoOn: boolean): T {
  if (!demoOn || data == null) return data;
  return applyDemoOverlay(data);
}

export async function presentReturnsOverviewForSession<T>(data: T): Promise<T> {
  const demoOn = await sessionDemoEnabled();
  if (!demoOn || data == null) return data;
  try {
    const { loadVendorCandidates, loadCustomerCandidates } = await import("./demo/resolveIdentityFilter");
    await Promise.all([loadVendorCandidates(null), loadCustomerCandidates(null)]);
  } catch {
    // Candidate warm is best-effort; standalone unique codes still invert.
  }
  return presentReturnsOverview(data, true);
}
