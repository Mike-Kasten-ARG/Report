import {
  ASK_MIKE_TAB_ID,
  NAV_SECTIONS,
  canAccessTab,
  type TabAccess,
} from "./tabs";

export type HomeTile = {
  id: string;
  name: string;
  icon: string;
  href: string;
  blurb: string;
};

const HOME_BLURBS: Record<string, string> = {
  "executive-overview": "Start the day with the CEO decision cockpit.",
  settings: "Themes, Inform NTE data freshness, the workspace audit trail, and Help.",
  "mikes-360": "Customer, vendor, and salesman 360 views.",
  "mikes-report-builder": "Report Builder and Dashboard Builder in one studio.",
  "invoice-dash": "Revenue, margin, freight eaters, margin leaks, trends, variance, and customer mix.",
  "returns-dash": "Returns by customer, product, and line.",
  "gl-dash": "P&L, cash flow, budgets, and ratios.",
  "ar-ap-dash": "Open and paid AR/AP, plus month-over-month.",
  "inventory-dash": "On-hand value, shorts, and inventory MoM.",
  "operations-dash": "Backorders, writers, cycle times, warehouse.",
  "purchasing-dash": "Open POs, receipts, vendors, late inbound.",
  "open-order-dash": "Open orders, quotes, and customer backlog.",
  "executive-scorecards": "Customer, vendor, and sales scorecards.",
  "executive-scorecard-sliders": "Tune scorecard sliders and weights.",
  briefing: "Morning brief delivery and briefing settings.",
  "master-settings": "Tenants, User Master, CRM salesman, tab grants, and master audit.",
  "ask-mike": "Ask a question across the business in plain English.",
};

function blurbFor(id: string): string {
  return HOME_BLURBS[id] || "Open this workspace.";
}

/**
 * Homepage command-center tiles: same catalog and order as the left sidebar.
 * Visibility matches Sidebar — skip any section canAccessTab would hide.
 */
export function homeTiles(opts: TabAccess): HomeTile[] {
  const tiles: HomeTile[] = [];
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    const section = NAV_SECTIONS[i];
    if (section.disabled) continue;
    if (!canAccessTab(opts, section.id)) continue;
    tiles.push({
      id: section.id,
      name: section.name,
      icon: section.icon,
      href: section.href,
      blurb: blurbFor(section.id),
    });
  }
  return tiles;
}

export function canShowAskMike(opts: TabAccess): boolean {
  return canAccessTab(opts, ASK_MIKE_TAB_ID);
}
