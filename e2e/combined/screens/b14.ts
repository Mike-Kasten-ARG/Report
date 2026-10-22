import type { ScreenDef } from "./types";

/**
 * B14 seed list: every §3a screen marked Combined, plus a handful of
 * Pick-one-tenant screens. Later batches append their own files and
 * import them from ./index.ts.
 */
export const B14_SCREENS: ScreenDef[] = [
  { path: "/invoice-dash/overview", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/invoice-dash/detail", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/invoice-dash/drilldown", behavior: "combined", batch: "done", expect: "combine" },
  { path: "/invoice-dash/top-products", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/invoice-dash/bottom-products", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/invoice-dash/freight", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/invoice-dash/margin", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/invoice-dash/margin-leak", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/invoice-dash/variance", behavior: "combined", batch: "done", expect: "combine" },
  { path: "/invoice-dash/seasonal-no-show", behavior: "combined", batch: "done", expect: "combine" },
  { path: "/ar-ap-dash", behavior: "combined", batch: "done", expect: "combine" },
  { path: "/ar-ap-dash/open", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/ar-ap-dash/paid", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/ar-ap-dash/ap-open", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/ar-ap-dash/ap-payments", behavior: "combined", batch: "done", expect: "combine", tenantLabels: true },
  { path: "/ar-ap-dash/drilldown", behavior: "combined", batch: "done", expect: "combine" },
  {
    path: "/gl-dash",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
    notes: "GL lock still blocks salesman-restricted users (#415)",
  },
  {
    path: "/gl-dash/overview",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/cash-flow",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
    notes: "Combined begin/end cash must not collapse to $0 when singles are non-zero",
  },
  {
    path: "/gl-dash/cash-flow/activity",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/statements/activity",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/statements/variance",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/statements/mapping",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/ratios",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/raw",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/financial-reporting",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/gl-dash/budgets",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    skipViews: ["rep"],
  },
  {
    path: "/collections/aging",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    smoke: false,
    requiresProduct: "collections",
    notes: "UC8 tenants have collections=false; enable when a non-prod product branch exists",
  },
  {
    path: "/collections/over-promise",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    smoke: false,
    requiresProduct: "collections",
  },
  {
    path: "/invoice-dash/trends",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    tenantLabels: true,
    notes: "#422 converted; combined-scope views must load, not EXPECTED-NOTICE",
  },
  {
    path: "/inventory-dash/value",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    notes: "#422 converted; combined-scope views must load, not EXPECTED-NOTICE",
  },
  {
    path: "/open-order-dash/orders",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    tenantLabels: true,
    notes: "#419 combined open-order list (tenant labels on ranked rows)",
  },
  {
    path: "/mikes-360/customer",
    behavior: "pick-one",
    batch: "B9",
    expect: "notice-expected",
    notes: "Still shows Mikes360PickOneTenant when no single tenant is selected",
  },
  {
    path: "/executive-scorecards/customer",
    behavior: "combined",
    batch: "done",
    expect: "combine",
    notes: "#422 converted; combined-scope views must load, not EXPECTED-NOTICE",
  },
];

/** Screens that still require one tenant after #419 / #422. */
export const PICK_ONE_SEED_PATHS = ["/mikes-360/customer"];

/** #422 (and #419 open-orders) converted these off the pick-one list. */
export const CONVERTED_COMBINED_PATHS = [
  "/invoice-dash/trends",
  "/inventory-dash/value",
  "/open-order-dash/orders",
  "/executive-scorecards/customer",
];
