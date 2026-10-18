/**
 * Demo SKU / prod disguise.
 *
 * Brand prefixes (3M, KRALOY, MCAL) become the same unique product-line CODE
 * used in filters (VALE-3F9A) plus the remainder of the SKU. Invert is
 * deterministic from product-line candidates (module-level, not request bind).
 */

import { normalizeAliasKey } from "./aliases";
import {
  DEMO_UNKNOWN_PRODUCT_LINE,
  isDemoProductLineAlias,
  overlayProductLineAlias,
  peekRememberedProductLineCandidates,
  resolveInformProductLine,
} from "./productLineAlias";

/** SQL sentinel: Demo real-SKU / unknown alias filters match zero warehouse rows. */
export const DEMO_UNKNOWN_SKU = "__demo_unknown_sku__";

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function rememberedProductLineCodes(): string[] {
  const rows = peekRememberedProductLineCandidates();
  return Array.isArray(rows) ? rows : [];
}

function startsWithSeparatedPrefix(haystack: string, prefix: string): string | null {
  const raw = str(haystack);
  const pre = str(prefix);
  if (!raw || !pre) return null;
  if (raw.length < pre.length) return null;
  if (raw.slice(0, pre.length).toUpperCase() !== pre.toUpperCase()) return null;
  const rest = raw.slice(pre.length);
  if (rest && /^[A-Za-z0-9]/.test(rest)) return null;
  return rest;
}

function findLongestPrefix(sku: string, prefixes: string[]): { prefix: string; rest: string } | null {
  let best: { prefix: string; rest: string } | null = null;
  for (let i = 0; i < prefixes.length; i++) {
    const prefix = str(prefixes[i]);
    if (!prefix) continue;
    const rest = startsWithSeparatedPrefix(sku, prefix);
    if (rest == null) continue;
    if (!best || prefix.length > best.prefix.length) best = { prefix: prefix, rest: rest };
  }
  return best;
}

/** First brand-like token: `3M-1700-3/4X60FT` → 3M + remainder. Whole token when no separator. */
export function splitSkuBrandPrefix(sku: string): { prefix: string; rest: string } {
  const raw = str(sku);
  if (!raw) return { prefix: "", rest: "" };
  const cut = raw.search(/[-/]/);
  if (cut <= 0) return { prefix: raw, rest: "" };
  return { prefix: raw.slice(0, cut).trim(), rest: raw.slice(cut) };
}

const DEMO_SKU_HEAD = /^([A-Z]+-[0-9A-F]{4,})(.*)$/i;

/** Split a Demo SKU into product-line CODE + remainder (`VALE-3F9A-1700` → VALE-3F9A + -1700). */
export function splitDemoSku(sku: string): { alias: string; rest: string } | null {
  const raw = str(sku);
  if (!raw) return null;
  const m = raw.match(DEMO_SKU_HEAD);
  if (!m) return null;
  const alias = m[1].toUpperCase();
  const rest = m[2] || "";
  if (rest && !/^[-/\s]/.test(rest)) return null;
  if (!isDemoProductLineAlias(alias)) return null;
  return { alias: alias, rest: rest };
}

export function isDemoSkuAlias(value: string): boolean {
  return !!splitDemoSku(value);
}

/** Forward SKU for Demo display / hrefs. Prefix uses overlayProductLineAlias. */
export function overlaySkuAlias(sku: string, candidates?: string[] | null): string {
  const raw = str(sku);
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (isDemoSkuAlias(raw)) return raw;
  const list = Array.isArray(candidates) && candidates.length ? candidates : rememberedProductLineCodes();
  const hit = list.length ? findLongestPrefix(raw, list) : null;
  if (hit) return overlayProductLineAlias(hit.prefix) + hit.rest;
  const seg = splitSkuBrandPrefix(raw);
  if (seg.prefix) return overlayProductLineAlias(seg.prefix) + seg.rest;
  return overlayProductLineAlias(raw);
}

/**
 * Invert a Demo SKU. With candidates (Demo path), only alias-shaped values
 * map back; real warehouse SKUs become DEMO_UNKNOWN_SKU. Without candidates
 * (non-Demo) the token is passed through.
 */
export function resolveInformSku(query: string, candidates?: string[] | null): string {
  const key = str(query);
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  if (!Array.isArray(candidates)) return key;
  const split = splitDemoSku(key);
  if (!split) return DEMO_UNKNOWN_SKU;
  const real = resolveInformProductLine(split.alias, candidates);
  if (!real || real === DEMO_UNKNOWN_PRODUCT_LINE) return DEMO_UNKNOWN_SKU;
  return real + split.rest;
}

export function decodeSkuParam(value: string, candidates?: string[] | null): string {
  const raw = str(value);
  if (!raw) return raw;
  const parts = raw.split(",");
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    out.push(resolveInformSku(part, candidates));
  }
  return out.join(",");
}

export function decodeSkuList(values: string[], candidates?: string[] | null): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const next = resolveInformSku(values[i], candidates);
    if (next && out.indexOf(next) < 0) out.push(next);
  }
  return out;
}

export function skuBrandPrefix(sku: string): string {
  return splitSkuBrandPrefix(sku).prefix;
}

export function normalizeSkuKey(value: string): string {
  return normalizeAliasKey(value);
}
