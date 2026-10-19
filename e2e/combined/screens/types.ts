import type { E2eViewId } from "../../env";

/** Combined behavior from the 2026-10-19 coverage matrix §3a. */
export type ScreenBehavior = "combined" | "partial" | "pick-one" | "silent" | "na";

/**
 * Expected page outcome in combined view.
 * - combined: page loads; no raw error box; /api/* < 400
 * - notice: PickOneTenantNotice (or equivalent); /api/* may be 400
 * - na: static/auth/master — skip tenant assertions
 */
export type ScreenExpect = "combined" | "notice" | "na";

export type ScreenDef = {
  path: string;
  /** Override slug; default is path with leading / stripped and / → - */
  slug?: string;
  behavior: ScreenBehavior;
  batch: string;
  expect: ScreenExpect;
  /** Include in the default smoke. Default true. */
  smoke?: boolean;
  /** Views this screen should not run (e.g. GL lock for salesman-restricted). */
  skipViews?: E2eViewId[];
  /** Product gate; smoke runners skip when the env cannot reach it. */
  requiresProduct?: "bi" | "crm" | "collections";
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
