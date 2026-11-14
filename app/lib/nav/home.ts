import type { IconName } from "../icons";
import {
  ASK_MIKE_TAB_ID,
  MIKES_360_TAB_ID,
  NAV_SECTIONS,
  canAccessTab,
  type TabAccess,
} from "./tabs";

export type HomeTile = {
  id: string;
  name: string;
  icon: IconName;
  href: string;
  blurb: string;
};

const HOME_BLURBS: Record<string, string> = {
  "executive-overview": "Start the day with the CEO decision cockpit.",
  settings: "Themes, Import Health, the workspace audit trail, and Help.",
  "mikes-360": "Customer 360 plus vendor, salesman, product, and product-line views.",
  "mikes-report-builder": "Report Builder and Dashboard Builder in one studio.",
  "invoice-dash": "Revenue, margin, freight, leaks, trends, variance, and customer mix.",
  "what-if": "Ask what would change, then see invoice and open-order dashboards rebuilt.",
  "returns-dash": "Returns by customer, product, and line.",
  "gl-dash": "P&L, balance sheet, financial reports, mapping, cash flow, budgets, and ratios.",
  "ar-ap-dash": "Open and paid AR/AP, plus month-over-month.",
  "inventory-dash": "On-hand value, shorts, and inventory month-over-month.",
  "operations-dash": "Backorders, writers, cycle times, and warehouse.",
  "purchasing-dash": "Open POs, receipts, vendors, and late inbound.",
  "open-order-dash": "Open orders, live backorders, quotes, and customer backlog.",
  "executive-scorecards": "Customer, vendor, and sales scorecards.",
  "executive-scorecard-sliders": "Tune scorecard sliders and weights.",
  briefing: "Morning Brief delivery and Briefing Settings.",
  "master-settings": "Tenants, User Master, CRM User Master, CRM Salesman, tab grants, master audit, and Ask Mike Admin.",
  "ask-mike": "Ask a question across the business in plain English.",
};

function blurbFor(id: string): string {
  return HOME_BLURBS[id] || "Open this workspace.";
}

/** Home-only heading overrides. NAV_SECTIONS.name still feeds grants and expandedSectionName(). */
const HOME_TILE_NAMES: Record<string, string> = {
  "executive-overview": "Morning Brief",
  [MIKES_360_TAB_ID]: "Mike's 360",
  "what-if": "What If",
};

/** Homepage shows What If immediately after Purchasing. Sidebar group order stays put. */
function placeWhatIfAfterPurchasing(tiles: HomeTile[]): HomeTile[] {
  let whatIf = -1;
  let purchasing = -1;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].id === "what-if") whatIf = i;
    if (tiles[i].id === "purchasing-dash") purchasing = i;
  }
  if (whatIf < 0 || purchasing < 0 || whatIf === purchasing + 1) return tiles;
  const next = tiles.slice();
  const tile = next.splice(whatIf, 1)[0];
  const insertAt = whatIf < purchasing ? purchasing : purchasing + 1;
  next.splice(insertAt, 0, tile);
  return next;
}

/**
 * Homepage command-center tiles. Visibility matches Sidebar — skip any section
 * canAccessTab would hide. What If is placed after Purchasing Dashboard.
 */
export function homeTiles(opts: TabAccess): HomeTile[] {
  const tiles: HomeTile[] = [];
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    const section = NAV_SECTIONS[i];
    if (section.disabled) continue;
    if (section.grantOf) continue;
    if (!canAccessTab(opts, section.id)) continue;
    tiles.push({
      id: section.id,
      name: HOME_TILE_NAMES[section.id] || section.name,
      icon: section.icon,
      href: section.href,
      blurb: blurbFor(section.id),
    });
  }
  return placeWhatIfAfterPurchasing(tiles);
}

export function canShowAskMike(opts: TabAccess): boolean {
  return canAccessTab(opts, ASK_MIKE_TAB_ID);
}
