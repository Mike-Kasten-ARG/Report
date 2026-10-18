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
  return presentReturnsOverview(data, await sessionDemoEnabled());
}
