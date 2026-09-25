import { getDashboard } from "../dashboards";
import {
  decidePostLoginLanding,
  type HomeLandingDecision,
  type HomeLandingDeps,
  type HomeLandingSession,
} from "./landing";
import { clearHomeDashboardSafe, getHomeDashboardIdSafe } from "./store";

export type { HomeLandingDeps, HomeLandingSession };

function defaultDeps(): HomeLandingDeps {
  return {
    loadHomeDashboardId: getHomeDashboardIdSafe,
    loadDashboard: async function (tenantId, id, userId) {
      try {
        const saved = await getDashboard(tenantId, id, userId);
        if (!saved) return null;
        return { id: saved.id, archived: saved.layout.archived === true };
      } catch {
        return null;
      }
    },
    clearStale: clearHomeDashboardSafe,
  };
}

/**
 * Post-login landing only. Returns overview when unset, stale, or unreadable.
 * Clears a deleted / inaccessible setting so the next login stays on overview.
 */
export async function resolvePostLoginHref(
  session: HomeLandingSession,
  deps?: HomeLandingDeps
): Promise<HomeLandingDecision> {
  return decidePostLoginLanding(session, deps || defaultDeps());
}

export async function resolvePostLoginPath(session: HomeLandingSession, deps?: HomeLandingDeps): Promise<string> {
  const decided = await resolvePostLoginHref(session, deps);
  return decided.href;
}
