/**
 * Display-only Demo overlay for Returns Overview payloads.
 * Gated by the caller (session Demo flag). Never ALTERs NTE_*.
 */

import { applyDemoOverlay } from "./demo/overlay";
import { sessionDemoCompanyTag, sessionDemoEnabled, warmDemoIdentityCandidates } from "./demo/session";

export function presentReturnsOverview<T>(data: T, demoOn: boolean): T {
  if (!demoOn || data == null) return data;
  return applyDemoOverlay(data);
}

export async function presentReturnsOverviewForSession<T>(data: T): Promise<T> {
  const demoOn = await sessionDemoEnabled();
  if (!demoOn || data == null) return data;
  const tag = await sessionDemoCompanyTag();
  await warmDemoIdentityCandidates(tag);
  return applyDemoOverlay(data, undefined, undefined, tag);
}
