/**
 * Master-only Coming Soon product shells.
 * Logo switcher entries + bare placeholder pages. Not tenant entitlements —
 * do not add these ids to PRODUCT_ACCESS_IDS / tenant_product_access.
 */

import { CYCLE_COUNT_PRODUCT_NAME, TRUCK_ROUTING_PRODUCT_NAME } from "./brand";

export const CYCLE_COUNT_HREF = "/cycle-count";
export const TRUCK_ROUTING_HREF = "/truck-routing";
export const COMING_SOON_HEADING = "Coming soon";
export const CYCLE_COUNT_HEADING = "BRB";

export { CYCLE_COUNT_PRODUCT_NAME, TRUCK_ROUTING_PRODUCT_NAME };

/** Copy tone matches the original CRM Coming Soon shell. */
export function comingSoonBody(shortName: string): string {
  return (
    "A dedicated " +
    shortName +
    " product is on the way. It will have its own sign-in — this page is a placeholder."
  );
}

export const CYCLE_COUNT_BODY = "Be right back.";
export const TRUCK_ROUTING_BODY = comingSoonBody("Truck Routing");
