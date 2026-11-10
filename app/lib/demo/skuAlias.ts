/**
 * Demo SKU / prod disguise.
 *
 * Brand prefixes (3M, KRALOY, MCAL) become the unique product-line-style CODE
 * (VALE-3F9A) plus the remainder of the SKU. The reverse map is built from
 * the full set of prefixes we disguise — product lines and non-line brand
 * tokens — so invert is deterministic (module-level, per tenant).
 */

import { normalizeAliasKey } from "./aliases";
import {
  DEMO_UNKNOWN_PRODUCT_LINE,
  isDemoProductLineAlias,
  overlayProductLineAliasForCandidates,
  peekRememberedProductLineCandidates,
  resolveInformProductLine,
} from "./productLineAlias";
import { splitTenantQualifiedFilter } from "../tenantQualifiedFilter";

/** SQL sentinel: Demo real-SKU / unknown alias filters match zero warehouse rows. */
export const DEMO_UNKNOWN_SKU = "__demo_unknown_sku__";

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function rememberedProductLineCodes(companyTag?: string | null): string[] {
  const rows = peekRememberedProductLineCandidates(companyTag);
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

function prefixList(candidates?: string[] | null, companyTag?: string | null): string[] {
  if (Array.isArray(candidates) && candidates.length) return candidates;
  return rememberedProductLineCodes(companyTag);
}

function overlaySkuCode(code: string, candidates?: string[] | null, companyTag?: string | null): string {
  const raw = str(code);
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (isDemoSkuAlias(raw)) return raw;
  const list = prefixList(candidates, companyTag);
  const hit = list.length ? findLongestPrefix(raw, list) : null;
  const prefix = hit ? hit.prefix : splitSkuBrandPrefix(raw).prefix;
  const rest = hit ? hit.rest : splitSkuBrandPrefix(raw).rest;
  if (!prefix) return overlayProductLineAliasForCandidates(raw, list, companyTag);
  return overlayProductLineAliasForCandidates(prefix, list, companyTag) + rest;
}

/** Forward SKU for Demo display / hrefs. Prefix uses the same map invert will use. */
export function overlaySkuAlias(sku: string, candidates?: string[] | null, companyTag?: string | null): string {
  const raw = str(sku);
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  const parts = splitTenantQualifiedFilter(raw);
  const code = parts.value || raw;
  const overlaid = overlaySkuCode(code, candidates, companyTag);
  if (!parts.tenant || !overlaid) return overlaid;
  if (overlaid.indexOf(":") >= 0 || overlaid.indexOf("|") >= 0) return overlaid;
  return parts.tenant + ":" + overlaid;
}

/**
 * Invert a Demo SKU. With candidates (Demo path), only alias-shaped values
 * map back through the prefix reverse map; real warehouse SKUs become
 * DEMO_UNKNOWN_SKU. Without candidates (non-Demo) the token is passed through.
 */
function resolveInformSkuCode(code: string, candidates?: string[] | null): string {
  const key = str(code);
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  if (!Array.isArray(candidates)) return key;
  const split = splitDemoSku(key);
  if (!split) return DEMO_UNKNOWN_SKU;
  const real = resolveInformProductLine(split.alias, candidates);
  if (!real || real === DEMO_UNKNOWN_PRODUCT_LINE) return DEMO_UNKNOWN_SKU;
  return real + split.rest;
}

export function resolveInformSku(query: string, candidates?: string[] | null): string {
  const key = str(query);
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  const parts = splitTenantQualifiedFilter(key);
  const decoded = resolveInformSkuCode(parts.value || key, candidates);
  if (!parts.tenant || !decoded) return decoded;
  if (decoded === DEMO_UNKNOWN_SKU) return decoded;
  if (decoded.indexOf(":") >= 0 || decoded.indexOf("|") >= 0) return decoded;
  return parts.tenant + ":" + decoded;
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

/** Unique prefixes disguised from warehouse product codes + explicit line codes. */
export function collectSkuPrefixes(productCodes: string[], extraLines?: string[] | null): string[] {
  const out: string[] = [];
  const seen: Record<string, true> = {};
  function add(raw: string) {
    const prefix = str(raw);
    if (!prefix) return;
    const k = normalizeAliasKey(prefix);
    if (!k || seen[k]) return;
    seen[k] = true;
    out.push(prefix);
  }
  const extras = Array.isArray(extraLines) ? extraLines : [];
  for (let i = 0; i < extras.length; i++) add(extras[i]);
  for (let i = 0; i < productCodes.length; i++) {
    const code = str(productCodes[i]);
    if (!code) continue;
    add(splitSkuBrandPrefix(code).prefix);
  }
  return out;
}
