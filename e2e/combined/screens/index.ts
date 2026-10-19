import { B14_SCREENS } from "./b14";
import { isSmokeScreen, screenSlug, type ScreenDef } from "./types";

export type { ScreenBehavior, ScreenDef, ScreenExpect, ViewClass } from "./types";
export { isSmokeScreen, screenSlug } from "./types";
export { classifyScreen } from "./classify";
export { PICK_ONE_SEED_PATHS } from "./b14";

/**
 * Mutable catalog. Later batches import this module and call addScreens()
 * (or add a bXX.ts file and concat it here).
 */
export const SCREEN_CATALOG: ScreenDef[] = B14_SCREENS.slice();

export function addScreens(entries: ScreenDef[]): void {
  const list = Array.isArray(entries) ? entries : [];
  for (let i = 0; i < list.length; i++) SCREEN_CATALOG.push(list[i]);
}

export function smokeScreens(): ScreenDef[] {
  const out: ScreenDef[] = [];
  for (let i = 0; i < SCREEN_CATALOG.length; i++) {
    if (isSmokeScreen(SCREEN_CATALOG[i])) out.push(SCREEN_CATALOG[i]);
  }
  return out;
}

export function catalogByPath(): Record<string, ScreenDef> {
  const out: Record<string, ScreenDef> = {};
  for (let i = 0; i < SCREEN_CATALOG.length; i++) {
    const screen = SCREEN_CATALOG[i];
    out[screen.path] = screen;
  }
  return out;
}

export function uniqueSlugs(screens: ScreenDef[]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < screens.length; i++) {
    const slug = screenSlug(screens[i].path, screens[i].slug);
    if (seen[slug]) continue;
    seen[slug] = true;
    out.push(slug);
  }
  return out;
}
