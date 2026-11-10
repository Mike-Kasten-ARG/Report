import { isCombinedScopeView, isSingleOrMasterView, type E2eViewId } from "../../env";
import type { ScreenDef, ViewClass } from "./types";

export type { ViewClass } from "./types";

/**
 * Classify a catalog screen for one view.
 * Pick-one is notice-expected only on combined-scope views. In single/master
 * (and st-cpg) those screens must load; a notice there is FAIL.
 */
export function classifyScreen(screen: ScreenDef, view: E2eViewId): ViewClass {
  if (screen.skipViews && screen.skipViews.indexOf(view) >= 0) return "blocked";
  if (screen.expect === "blocked") return "blocked";
  if (screen.behavior === "na" || screen.expect === "na") return "na";

  const pickOne =
    screen.behavior === "pick-one" || screen.expect === "notice-expected";

  if (pickOne) {
    if (isCombinedScopeView(view)) return "notice-expected";
    if (isSingleOrMasterView(view)) return "combine";
    return "notice-expected";
  }

  return "combine";
}
