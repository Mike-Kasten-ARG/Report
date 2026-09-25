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

export function landingHrefFromHomeScreenPayload(data: unknown): string {
  if (!data || typeof data !== "object") return OVERVIEW_HREF;
  const href = String((data as { href?: unknown }).href || "").trim();
  if (href === OVERVIEW_HREF) return OVERVIEW_HREF;
  if (href.indexOf(HOME_DASHBOARD_PATH_PREFIX) !== 0) return OVERVIEW_HREF;
  const id = href.slice(HOME_DASHBOARD_PATH_PREFIX.length);
  if (!isUuid(id) || id.indexOf("/") >= 0 || id.indexOf("?") >= 0) return OVERVIEW_HREF;
  return homeDashboardHref(id);
}
