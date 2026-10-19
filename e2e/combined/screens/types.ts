import type { E2eViewId } from "../../env";

/** Combined behavior from the 2026-10-19 coverage matrix §3a. */
export type ScreenBehavior = "combined" | "partial" | "pick-one" | "silent" | "na";

/**
 * Per-view classification (CPO §9.3).
 * - combine: page must load; a Pick-one notice is FAIL
 * - notice-expected: record expected-notice (not a pass)
 * - na: static/auth/master — skip tenant assertions
 * - blocked: e.g. GL for a sales rep
 */
export type ViewClass = "combine" | "notice-expected" | "na" | "blocked";

/** @deprecated Use ViewClass. Kept as an alias for catalog `expect`. */
export type ScreenExpect = ViewClass;

export type ScreenDef = {
  path: string;
  /** Override slug; default is path with leading / stripped and / → - */
  slug?: string;
  behavior: ScreenBehavior;
  batch: string;
  /** Combined-view default class. classifyScreen() overrides per view. */
  expect: ViewClass;
  /** Include in the default smoke. Default true. */
  smoke?: boolean;
  /** Views this screen should not treat as combine (e.g. GL lock for salesman-restricted). */
  skipViews?: E2eViewId[];
  /** Product gate; smoke runners skip when the env cannot reach it. */
  requiresProduct?: "bi" | "crm" | "collections";
  /** Combined pages that stamp per-tenant labels (CPG · / BF ·) on ranked rows. */
  tenantLabels?: boolean;
  notes?: string;
};

export function screenSlug(path: string, override?: string): string {
  if (override) return override;
  const trimmed = String(path || "").replace(/\/+$/, "");
  if (!trimmed || trimmed === "/") return "home";
  return trimmed.replace(/^\//, "").replace(/\//g, "-");
}

export function isSmokeScreen(screen: ScreenDef): boolean {
  return screen.smoke !== false;
}
