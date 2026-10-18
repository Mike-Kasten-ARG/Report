/**
 * Incoming request labels for Demo display strings.
 *
 * Invert (alias → warehouse) stays SQL-only. Subtitles, titles, briefs,
 * follow-ups, and export filenames must use the inbound alias/label so an
 * empty result set cannot leak a decoded real name.
 */

import { parseDimensionFilters } from "../dimensionFilters";

export function incomingFilterLabel(searchParams: URLSearchParams, key: string): string | null {
  const raw = String(searchParams.get(key) || "").trim();
  return raw && raw.toLowerCase() !== "all" ? raw : null;
}

export function incomingFilterLabels(searchParams: URLSearchParams, keys: string[]): string | null {
  const seen: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const raw = String(searchParams.get(keys[i]) || "").trim();
    if (!raw || raw.toLowerCase() === "all") continue;
    const parts = raw.split(",");
    for (let p = 0; p < parts.length; p++) {
      const part = parts[p].trim();
      if (part && part.toLowerCase() !== "all" && seen.indexOf(part) < 0) seen.push(part);
    }
  }
  return seen.length ? seen.join(",") : null;
}

/** Prefer the inbound request label; decoded warehouse keys stay SQL-only. */
export function displayFilterLabel(
  incoming: string | null | undefined,
  decoded: string | null | undefined
): string | null {
  const shown = String(incoming == null ? "" : incoming).trim();
  if (shown && shown.toLowerCase() !== "all") return shown;
  const fallback = String(decoded == null ? "" : decoded).trim();
  return fallback && fallback.toLowerCase() !== "all" ? fallback : null;
}

export function incomingDimensionLabels(searchParams: URLSearchParams): {
  productLine: string | null;
  priceGroup: string | null;
} {
  const dims = parseDimensionFilters(searchParams);
  return { productLine: dims.productLine, priceGroup: dims.priceGroup };
}

export function incomingRequestLabel(request: Request, key: string): string | null {
  return incomingFilterLabel(new URL(request.url).searchParams, key);
}

export function incomingRequestLabels(request: Request, keys: string[]): string | null {
  return incomingFilterLabels(new URL(request.url).searchParams, keys);
}
