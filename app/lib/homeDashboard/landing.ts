import { isUuid } from "../dashboards/ids";
import { canAccessTab, MIKES_BUILDER_TAB_ID, type TabAccess } from "../nav/tabs";

export const OVERVIEW_HREF = "/";
export const HOME_DASHBOARD_PATH_PREFIX = "/mikes-builder/dashboards/";
export const HOME_SCREEN_API_PATH = "/api/dashboard-builder/home-screen";

export type HomeDashboardCandidate = {
  id: string;
  archived?: boolean;
};

export type HomeLandingDecision = {
  href: string;
  dashboardId: string | null;
  stale: boolean;
};

export function homeDashboardHref(dashboardId: string): string {
  return HOME_DASHBOARD_PATH_PREFIX + dashboardId;
}

export function canOpenHomeBuilder(access: TabAccess): boolean {
  return canAccessTab(access, MIKES_BUILDER_TAB_ID);
}

/**
 * Pure post-login landing decision. Home nav and deep links never call this.
 * Missing / archived / inaccessible dashboards fall back to overview.
 */
export function resolveHomeLanding(opts: {
  dashboardId: string | null;
  dashboard: HomeDashboardCandidate | null;
  canOpenBuilder: boolean;
}): HomeLandingDecision {
  const stored = opts.dashboardId && isUuid(opts.dashboardId) ? opts.dashboardId : null;
  if (!stored) {
    return { href: OVERVIEW_HREF, dashboardId: null, stale: false };
  }
  if (!opts.canOpenBuilder) {
    return { href: OVERVIEW_HREF, dashboardId: stored, stale: false };
  }
  const dash = opts.dashboard;
  if (!dash || !dash.id || dash.id !== stored || dash.archived === true) {
    return { href: OVERVIEW_HREF, dashboardId: null, stale: true };
  }
  return { href: homeDashboardHref(dash.id), dashboardId: dash.id, stale: false };
}

/**
 * Post-login /login/continue gate. Middleware must not bounce this path to /.
 * No tenant → /login/select-tenant (no loop). Home resolve runs only after that.
 */
export function loginContinueGate(
  user: { userId?: unknown; tenantId?: unknown; tenantSelection?: unknown } | null | undefined
): string | null {
  if (!user || !String(user.userId || "").trim()) return "/login";
  const selection = String(user.tenantSelection || "")
    .trim()
    .toLowerCase();
  if (selection === "all") return null;
  if (!String(user.tenantId || "").trim()) return "/login/select-tenant";
  return null;
}

export function landingHrefFromHomeScreenPayload(data: unknown): string {
  if (!data || typeof data !== "object") return OVERVIEW_HREF;
  const href = String((data as { href?: unknown }).href || "").trim();
  if (href === OVERVIEW_HREF) return OVERVIEW_HREF;
  if (href.indexOf(HOME_DASHBOARD_PATH_PREFIX) !== 0) return OVERVIEW_HREF;
  const id = href.slice(HOME_DASHBOARD_PATH_PREFIX.length);
  if (!isUuid(id) || id.indexOf("/") >= 0 || id.indexOf("?") >= 0) return OVERVIEW_HREF;
  return homeDashboardHref(id);
}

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

export async function decidePostLoginLanding(
  session: HomeLandingSession,
  deps: HomeLandingDeps
): Promise<HomeLandingDecision> {
  const tenantId = String(session.tenantId || "").trim();
  const userId = String(session.userId || "").trim();
  const access: TabAccess = {
    isMaster: !!session.isMaster,
    allowedTabs: Array.isArray(session.allowedTabs) ? session.allowedTabs : null,
  };
  if (!isUuid(tenantId) || !userId) {
    return { href: OVERVIEW_HREF, dashboardId: null, stale: false };
  }
  let stored: string | null = null;
  try {
    stored = await deps.loadHomeDashboardId(tenantId, userId);
  } catch {
    return { href: OVERVIEW_HREF, dashboardId: null, stale: false };
  }
  let dashboard: HomeDashboardCandidate | null = null;
  if (stored && isUuid(stored)) {
    try {
      dashboard = await deps.loadDashboard(tenantId, stored, userId);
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
    await deps.clearStale(tenantId, userId);
  }
  return decided;
}
