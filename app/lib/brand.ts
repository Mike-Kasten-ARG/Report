/**
 * Suite chrome vs product chrome:
 *   SUITE_NAME        — homepage / signed-in suite wordmark (“Ask Mike AI Suite”)
 *   AUTH_SUITE_NAME   — login compact lockup from #261 (“AskMike.AI”)
 *   PRODUCT_NAME etc. — product switcher: BI / CRM / Collections
 * Same BrandMark slots and blue/cyan gate as login. Chat feature stays “Ask Mike”.
 *
 * Logo slots (Web Designer drop-in):
 *   full     — transparent suite mark + wordmark
 *   sidebar  — monochrome / single-ink mark, consistent padding, no plate
 *   favicon  — simplified mark for ≤32px (less glow)
 *   mono     — single-ink fill for print / inverted chrome
 * Raster paths stay as optional WD overrides. Placeholders live in /brand/*.svg.
 */
export const SUITE_NAME = "Ask Mike AI Suite";
export const PRODUCT_NAME = "Ask Mike BI";
export const CRM_PRODUCT_NAME = "Ask Mike CRM";
export const COLLECTIONS_PRODUCT_NAME = "Ask Mike Collections";
export const CYCLE_COUNT_PRODUCT_NAME = "Ask Mike Cycle Count";
export const TRUCK_ROUTING_PRODUCT_NAME = "Ask Mike Truck Routing";
/** Field-service product. Spelled exactly as Mike wrote it (CPO decision), no space. */
export const SERVICE_PRODUCT_NAME = "AskMike Service";
export const AUTH_SUITE_NAME = "AskMike.AI";
export const AUTH_COMPANY_LINE = "an MCubed company";

/** WD drop-in raster for the large full mark. Replace file; keep this path. */
export const PRODUCT_LOGO_SRC = "/ask-mike-bi-logo.png";
/** WD drop-in raster for the square icon. Prefer /brand/favicon.svg at ≤32px. */
export const PRODUCT_ICON_SRC = "/ask-mike-bi-icon.png";

/**
 * @deprecated Do not use on sidebar / favicon / mono. Ice plate + glow is the
 * old banner treatment Web Designer rejected. Kept so existing tests and any
 * leftover callers can be removed in a follow-up.
 */
export const PRODUCT_MARK_PLATE = "#e8f4ff";

export const BRAND_SLOTS = {
  full: "/brand/full.svg",
  fullLight: "/brand/full-light.svg",
  sidebar: "/brand/sidebar.svg",
  favicon: "/brand/favicon.svg",
  mono: "/brand/mono.svg",
  fullRaster: PRODUCT_LOGO_SRC,
  iconRaster: PRODUCT_ICON_SRC,
} as const;

export type BrandSlot = "full" | "sidebar" | "favicon" | "mono";

export const BRAND_SLOT_SRC: Record<BrandSlot, string> = {
  full: BRAND_SLOTS.full,
  sidebar: BRAND_SLOTS.sidebar,
  favicon: BRAND_SLOTS.favicon,
  mono: BRAND_SLOTS.mono,
};

/**
 * Full mark is the fixed SVG on every chrome surface (home, login, CRM,
 * Collections, Themes). The glossy PNG stays on disk as an optional WD
 * drop-in but is not served from BrandMark.
 */
export const BRAND_FULL_USES_RASTER = false;
