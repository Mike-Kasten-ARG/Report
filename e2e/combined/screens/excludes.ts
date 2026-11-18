/**
 * App page.tsx routes that are not in SCREEN_CATALOG must be listed here
 * with a reason. Unlisted routes fail the coverage test (M9).
 */
export type CatalogExclude = {
  path: string;
  reason: string;
  /** Match this path and every nested route. */
  prefix?: boolean;
};

export const CATALOG_EXCLUDES: CatalogExclude[] = [
  { path: "/", reason: "home chrome, not a combined-coverage screen" },
  { path: "/login", reason: "auth", prefix: true },
  { path: "/forbidden", reason: "auth denial page" },
  { path: "/no-access", reason: "auth denial page" },
  { path: "/privacy", reason: "static legal" },
  { path: "/privacy-policy", reason: "static legal" },
  { path: "/terms", reason: "static legal" },
  { path: "/terms-of-service", reason: "static legal" },
  { path: "/legal", reason: "static legal", prefix: true },
  { path: "/admin", reason: "master-only admin, out of combined coverage", prefix: true },
  { path: "/master-settings", reason: "master-only settings, out of combined coverage", prefix: true },
  { path: "/settings", reason: "tenant settings, out of combined matrix", prefix: true },
  { path: "/briefing", reason: "later batch (Ask Mike brief)" },
  { path: "/crm", reason: "later batch (CRM product)", prefix: true },
  { path: "/cycle-count", reason: "master-only Coming Soon shell", prefix: true },
  { path: "/truck-routing", reason: "master-only Coming Soon shell", prefix: true },
  { path: "/mikes-builder", reason: "later batch (dashboard builder)", prefix: true },
  { path: "/mikes-report-builder", reason: "later batch (report builder)", prefix: true },
  { path: "/warehouse-dash", reason: "later batch (warehouse)" },
  { path: "/invoice-dash/ship-via", reason: "later batch (invoice remainder)" },
  { path: "/invoice-dash/state-breakdown", reason: "later batch (invoice remainder)" },
  { path: "/ar-ap-dash/ap-mom", reason: "later batch (AR/AP MoM)" },
  { path: "/ar-ap-dash/ar-mom", reason: "later batch (AR/AP MoM)" },
  { path: "/gl-dash/budgets/[id]", reason: "later batch (GL budget detail)" },
  { path: "/gl-dash/budgets/import", reason: "later batch (GL budget import)" },
  { path: "/gl-dash/statements", reason: "later batch (GL statements index)" },
  { path: "/gl-dash/statements/bs", reason: "later batch (GL BS)" },
  { path: "/gl-dash/statements/pl", reason: "later batch (GL P&L)" },
  { path: "/gl-dash/statements/builder", reason: "later batch (GL statement builder)" },
  { path: "/inventory-dash", reason: "later batch B6" },
  { path: "/inventory-dash/drilldown", reason: "later batch B6" },
  { path: "/inventory-dash/gmroi", reason: "later batch B6" },
  { path: "/inventory-dash/lacking", reason: "later batch B6" },
  { path: "/inventory-dash/mom", reason: "later batch B6" },
  { path: "/inventory-dash/overview", reason: "later batch B6" },
  { path: "/inventory-dash/shorts", reason: "later batch B6" },
  // /inventory-dash/value is in the B14 seed (combined after #422)
  { path: "/open-order-dash", reason: "later batch B5" },
  { path: "/open-order-dash/backorders", reason: "later batch B5 (listed after #429; orders is in the B14 seed)" },
  { path: "/open-order-dash/customer-breakdown", reason: "later batch B5" },
  { path: "/open-order-dash/drilldown", reason: "later batch B5" },
  { path: "/open-order-dash/executive-scoreboards", reason: "later batch B5" },
  { path: "/open-order-dash/quotes", reason: "later batch B5" },
  { path: "/what-if", reason: "what-if rebuilds of live invoice and open-order dashes", prefix: true },
  { path: "/operations-dash", reason: "later batch (operations)", prefix: true },
  { path: "/purchasing-dash", reason: "later batch (purchasing)", prefix: true },
  { path: "/returns-dash", reason: "later batch (returns)", prefix: true },
  { path: "/executive-overview", reason: "later batch B8", prefix: true },
  { path: "/executive-scorecards", reason: "later batch B8 (index; customer is in the B14 seed)" },
  { path: "/executive-scorecards/sales", reason: "later batch B8" },
  { path: "/executive-scorecards/salesperson", reason: "later batch B8" },
  { path: "/executive-scorecards/vendor", reason: "later batch B8" },
  { path: "/executive-scorecard-sliders", reason: "later batch B8", prefix: true },
  { path: "/mikes-360", reason: "later batch B9 (index; customer is in the B14 seed)" },
  { path: "/mikes-360/product", reason: "later batch B9" },
  { path: "/mikes-360/product-line", reason: "later batch B9" },
  { path: "/mikes-360/salesman", reason: "later batch B9" },
  { path: "/mikes-360/vendor", reason: "later batch B9" },
  { path: "/collections", reason: "later batch (collections index; aging/over-promise are in the B14 seed)" },
  { path: "/collections/collectors", reason: "later batch (collections)" },
  { path: "/collections/homepage", reason: "later batch (collections)" },
  { path: "/collections/letter-types", reason: "later batch (collections)" },
  { path: "/collections/letterhead", reason: "later batch (collections)" },
  { path: "/collections/letters", reason: "later batch (collections)" },
  { path: "/collections/notes", reason: "later batch (collections)" },
  { path: "/collections/task-list", reason: "later batch (collections)" },
];

export function excludeMatchesRoute(entry: CatalogExclude, route: string): boolean {
  if (entry.prefix) {
    return route === entry.path || route.indexOf(entry.path + "/") === 0;
  }
  if (entry.path === route) return true;
  const a = entry.path.split("/");
  const b = route.split("/");
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (a[i].charAt(0) === "[" && a[i].charAt(a[i].length - 1) === "]") continue;
    if (b[i].charAt(0) === "[" && b[i].charAt(b[i].length - 1) === "]") continue;
    return false;
  }
  return true;
}
