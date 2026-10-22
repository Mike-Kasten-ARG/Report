import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { REPO_ROOT } from "../../paths";
import { SCREEN_CATALOG } from "./index";
import { CATALOG_EXCLUDES, excludeMatchesRoute } from "./excludes";
import { screenSlug, type ScreenDef } from "./types";

function walkPageFiles(dir: string, out: string[]): void {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (let i = 0; i < entries.length; i++) {
    const name = entries[i];
    if (name === "node_modules" || name === ".next") continue;
    const full = join(dir, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkPageFiles(full, out);
      continue;
    }
    if (st.isFile() && name === "page.tsx") out.push(full);
  }
}

/** app/invoice-dash/overview/page.tsx → /invoice-dash/overview */
export function pageFileToRoute(file: string): string {
  const rel = relative(join(REPO_ROOT, "app"), file).split("\\").join("/");
  const without = rel.replace(/\/page\.tsx$/, "").replace(/^page\.tsx$/, "");
  if (!without) return "/";
  const parts = without.split("/").filter(function (p) {
    return p && p.charAt(0) !== "(" && p.charAt(0) !== "@";
  });
  return "/" + parts.join("/");
}

export function discoverAppPageRoutes(): string[] {
  const files: string[] = [];
  walkPageFiles(join(REPO_ROOT, "app"), files);
  const routes: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < files.length; i++) {
    const route = pageFileToRoute(files[i]);
    if (seen[route]) continue;
    seen[route] = true;
    routes.push(route);
  }
  routes.sort();
  return routes;
}

function catalogMatchesRoute(catalogPath: string, route: string): boolean {
  if (catalogPath === route) return true;
  const catParts = catalogPath.split("/");
  const routeParts = route.split("/");
  if (catParts.length !== routeParts.length) return false;
  for (let i = 0; i < catParts.length; i++) {
    const a = catParts[i];
    const b = routeParts[i];
    if (a === b) continue;
    if (b.charAt(0) === "[" && b.charAt(b.length - 1) === "]") continue;
    if (a.charAt(0) === "[" && a.charAt(a.length - 1) === "]") continue;
    return false;
  }
  return true;
}

function isExcluded(route: string): boolean {
  for (let i = 0; i < CATALOG_EXCLUDES.length; i++) {
    if (excludeMatchesRoute(CATALOG_EXCLUDES[i], route)) return true;
  }
  return false;
}

export type CatalogCoverage = {
  catalogued: string[];
  missing: string[];
  extra: string[];
  uncovered: string[];
};

export function compareCatalogToAppPages(catalogPaths?: string[]): CatalogCoverage {
  const routes = discoverAppPageRoutes();
  const catalog = catalogPaths || SCREEN_CATALOG.map(function (s) {
    return s.path;
  });
  const missing: string[] = [];
  const extra: string[] = [];
  const uncovered: string[] = [];
  const catalogued: string[] = [];
  const seenCat: Record<string, boolean> = {};

  for (let c = 0; c < catalog.length; c++) {
    const path = catalog[c];
    if (seenCat[path]) continue;
    seenCat[path] = true;
    catalogued.push(path);
    let found = false;
    for (let r = 0; r < routes.length; r++) {
      if (catalogMatchesRoute(path, routes[r])) {
        found = true;
        break;
      }
    }
    if (!found) extra.push(path);
  }

  for (let r = 0; r < routes.length; r++) {
    const route = routes[r];
    let found = false;
    for (let c = 0; c < catalog.length; c++) {
      if (catalogMatchesRoute(catalog[c], route)) {
        found = true;
        break;
      }
    }
    if (!found) {
      missing.push(route);
      if (!isExcluded(route)) uncovered.push(route);
    }
  }

  return { catalogued: catalogued, missing: missing, extra: extra, uncovered: uncovered };
}

export function coverageSlug(path: string): string {
  return screenSlug(path);
}

export function formatMissingScreens(missing: string[]): string {
  if (!missing.length) return "catalog covers every app/**/page.tsx route";
  return "app pages missing from catalog and not excluded (" + missing.length + "):\n" + missing.join("\n");
}

/** Later-batch default so a new app page does not fail npm test. */
export function defaultUnlistedScreen(path: string): ScreenDef {
  return {
    path: path,
    behavior: "pick-one",
    batch: "later",
    expect: "notice-expected",
    smoke: false,
    notes: "auto-listed until a batch seed or CATALOG_EXCLUDES claims it",
  };
}

export function isListedRoute(route: string, catalogPaths?: string[]): boolean {
  const catalog = catalogPaths || SCREEN_CATALOG.map(function (s) {
    return s.path;
  });
  for (let c = 0; c < catalog.length; c++) {
    if (catalogMatchesRoute(catalog[c], route)) return true;
  }
  return isExcluded(route);
}

export function formatUnlistedWarning(uncovered: string[]): string {
  if (!uncovered.length) return "";
  return (
    "unlisted app pages defaulted in (not a fail; add to catalog or CATALOG_EXCLUDES):\n" +
    uncovered.join("\n")
  );
}
