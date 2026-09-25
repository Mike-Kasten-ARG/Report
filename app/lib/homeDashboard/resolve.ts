import { getDashboard } from "../dashboards";
import { isUuid } from "../dashboards/ids";
import type { TabAccess } from "../nav/tabs";
import {
  OVERVIEW_HREF,
  canOpenHomeBuilder,
  resolveHomeLanding,
  type HomeDashboardCandidate,
  type HomeLandingDecision,
} from "./landing";
import { clearHomeDashboardSafe, getHomeDashboardIdSafe } from "./store";

export type HomeLandingSession = {
  tenantId: string;
  userId: string;
  isMaster?: boolean;
  allowedTabs?: string[] | null;
};

export type HomeLandingDeps = {
  loadHomeDashboardId: (tenantId: string, userId: string) => Promise<string | null>;
  loadDashboard: (
    tenantId: string,
    id: string,
    userId: string
  ) => Promise<HomeDashboardCandidate | null>;
  clearStale: (tenantId: string, userId: string) => Promise<void>;
};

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
  const tenantId = String(session.tenantId || "").trim();
  const userId = String(session.userId || "").trim();
  const access: TabAccess = {
    isMaster: !!session.isMaster,
    allowedTabs: Array.isArray(session.allowedTabs) ? session.allowedTabs : null,
  };
  const impl = deps || defaultDeps();
  if (!isUuid(tenantId) || !userId) {
    return { href: OVERVIEW_HREF, dashboardId: null, stale: false };
  }
  let stored: string | null = null;
  try {
    stored = await impl.loadHomeDashboardId(tenantId, userId);
  } catch {
    return { href: OVERVIEW_HREF, dashboardId: null, stale: false };
  }
  let dashboard: HomeDashboardCandidate | null = null;
  if (stored && isUuid(stored)) {
    try {
      dashboard = await impl.loadDashboard(tenantId, stored, userId);
    } catch {
      dashboard = null;
    }
  }
  const decided = resolveHomeLanding({
    dashboardId: stored,
    dashboard: dashboard,
    canOpenBuilder: canOpenHomeBuilder(access),
  });
  if (decided.stale) {
    await impl.clearStale(tenantId, userId);
  }
  return decided;
}

export async function resolvePostLoginPath(session: HomeLandingSession, deps?: HomeLandingDeps): Promise<string> {
  const decided = await resolvePostLoginHref(session, deps);
  return decided.href;
}
