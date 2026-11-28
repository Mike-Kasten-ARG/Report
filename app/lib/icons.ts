/**
 * Single lucide-style icon family for Ask Mike chrome.
 * Do not add emoji or a second icon set — Web Designer owns the family.
 */

export const ICON_SIZES = [16, 20, 24] as const;
export type IconSize = (typeof ICON_SIZES)[number];

export const ICON_NAMES = [
  "coffee",
  "file-text",
  "undo-2",
  "bar-chart-3",
  "banknote",
  "clipboard-list",
  "package",
  "factory",
  "shopping-cart",
  "trophy",
  "compass",
  "newspaper",
  "folders",
  "trending-up",
  "settings",
  "shield",
  "home",
  "sparkles",
  "building-2",
  "user",
  "sprout",
  "receipt",
  "map-pin",
  "circle-check",
  "triangle-alert",
  "mail",
  "file-pen",
  "image",
  "notebook",
  "chevron-right",
  "chevron-down",
  "chevron-up",
  "chevron-left",
  "menu",
  "search",
  "download",
  "message-circle",
  "x",
  "sun",
  "moon",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

const ICON_NAME_SET: Record<string, boolean> = {};
for (let i = 0; i < ICON_NAMES.length; i++) {
  ICON_NAME_SET[ICON_NAMES[i]] = true;
}

export function isIconName(value: unknown): value is IconName {
  return typeof value === "string" && !!ICON_NAME_SET[value];
}

/** BI sidebar / launchpad catalog. Keys match NAV_SECTIONS ids plus Home. */
export const BI_NAV_ICONS: Record<string, IconName> = {
  home: "home",
  "executive-overview": "coffee",
  "invoice-dash": "file-text",
  "what-if": "sparkles",
  "what-if-invoice": "file-text",
  "what-if-open-orders": "clipboard-list",
  "what-if-returns": "undo-2",
  "what-if-gl": "bar-chart-3",
  "what-if-ar": "banknote",
  "what-if-ap": "receipt",
  "what-if-inventory": "package",
  "what-if-operations": "factory",
  "what-if-purchasing": "shopping-cart",
  "returns-dash": "undo-2",
  "gl-dash": "bar-chart-3",
  "ar-ap-dash": "banknote",
  "open-order-dash": "clipboard-list",
  "inventory-dash": "package",
  "operations-dash": "factory",
  "purchasing-dash": "shopping-cart",
  "executive-scorecards": "trophy",
  "mikes-360": "compass",
  "mikes-report-builder": "newspaper",
  settings: "folders",
  "executive-scorecard-sliders": "trending-up",
  briefing: "settings",
  "master-settings": "shield",
  "ask-mike": "sparkles",
};

export function biNavIcon(id: string): IconName {
  return BI_NAV_ICONS[id] || "folders";
}
