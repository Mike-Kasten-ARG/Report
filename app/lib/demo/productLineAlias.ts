/**
 * Demo product-line codes.
 *
 * Display LABEL stays Coder 3 `demoAlias('productLine', code)` (one of 12 words).
 * The CODE used in filters, URLs, and params is that word plus a short
 * demoHash suffix (VALE-3F9A) so ~250 real lines do not collapse onto 12
 * aliases. Reverse map (alias → real warehouse code) stays here so
 * parseYearMonth and 360 routes can invert inbound params. Candidate SQL
 * lives in resolveIdentityFilter.ts with the other Demo reverse-maps.
 */

import { demoAlias, demoHash, normalizeAliasKey } from "./aliases";

const PRODUCT_LINE_WORDS: Record<string, true> = {
  ALDER: true,
  BEACON: true,
  CEDAR: true,
  FLINT: true,
  GROVE: true,
  IVORY: true,
  KEEL: true,
  LUMEN: true,
  RIDGE: true,
  VALE: true,
  WILLOW: true,
  UMBER: true,
};

const ALIAS_RE = /^[A-Z]+-[0-9A-F]{4,}$/;

function hex4(h: number): string {
  return (h >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(-4);
}

function productLineWord(code: string): string {
  return demoAlias("productLine", code);
}

/** Standalone CODE: LABEL word + 4-hex demoHash suffix. Collision resolve happens in the bound map. */
export function standaloneProductLineAlias(code: string): string {
  const raw = String(code == null ? "" : code).trim();
  if (!raw) return raw;
  return productLineWord(raw) + "-" + hex4(demoHash("pline-code:" + normalizeAliasKey(raw)));
}

export function isDemoProductLineAlias(value: string): boolean {
  const raw = String(value || "").trim().toUpperCase();
  if (!ALIAS_RE.test(raw)) return false;
  const word = raw.split("-")[0];
  return !!PRODUCT_LINE_WORDS[word];
}

function peekBoundAlias(real: string): string {
  const current = slot();
  if (!current.bound) return "";
  const key = String(real || "").trim();
  if (!key) return "";
  return current.toAlias[key] || current.toAlias[normalizeAliasKey(key)] || "";
}

/** Forward alias CODE for a warehouse product-line / price-group. Bound map wins after collision resolve. */
export function overlayProductLineAlias(code: string): string {
  const raw = String(code == null ? "" : code).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (isDemoProductLineAlias(raw)) return raw;
  const bound = peekBoundAlias(raw);
  if (bound) return bound;
  return standaloneProductLineAlias(raw);
}

/** Picker / chip display: repeated LABEL words stay, unique CODE is appended so options are distinguishable. */
export function overlayProductLinePickerLabel(code: string): string {
  const raw = String(code == null ? "" : code).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (isDemoProductLineAlias(raw)) {
    const word = raw.split("-")[0];
    return word + " · " + raw;
  }
  const word = productLineWord(raw);
  const alias = overlayProductLineAlias(raw);
  if (!word || word === alias) return alias || word;
  return word + " · " + alias;
}

export function overlayProductLineAliases(values: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) out.push(overlayProductLineAlias(values[i]));
  return out;
}

function uniqueProductLineAlias(real: string, used: Record<string, true>): string {
  const word = productLineWord(real);
  const norm = normalizeAliasKey(real);
  let suffix = hex4(demoHash("pline-code:" + norm));
  let alias = word + "-" + suffix;
  let n = 0;
  while (used[alias]) {
    n += 1;
    suffix += hex4(demoHash("pline-code:" + norm + ":x" + n));
    alias = word + "-" + suffix;
  }
  return alias;
}

/** SQL sentinel: Demo real-code / unknown alias filters must match zero warehouse rows. */
export const DEMO_UNKNOWN_PRODUCT_LINE = "__demo_unknown_pline__";

/**
 * Invert a Demo CODE. When `candidates` is provided (Demo invert path), only
 * case-insensitive aliases map to a real warehouse code. Real codes and
 * unknown tokens become DEMO_UNKNOWN_PRODUCT_LINE so SQL returns empty.
 * Without candidates (non-Demo), the token is passed through unchanged.
 */
export function resolveInformProductLine(query: string, candidates?: string[] | null): string {
  const key = String(query || "").trim();
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  if (!Array.isArray(candidates)) return key;
  if (!isDemoProductLineAlias(key)) return DEMO_UNKNOWN_PRODUCT_LINE;
  const map = productLineAliasMapsForCandidates(candidates).toReal;
  return map[key] || map[normalizeAliasKey(key)] || DEMO_UNKNOWN_PRODUCT_LINE;
}

export function decodeProductLineParam(value: string, candidates?: string[] | null): string {
  const raw = String(value || "").trim();
  if (!raw) return raw;
  const parts = raw.split(",");
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    out.push(resolveInformProductLine(part, candidates));
  }
  return out.join(",");
}

export function decodeProductLineList(values: string[], candidates?: string[] | null): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const next = resolveInformProductLine(values[i], candidates);
    if (next && out.indexOf(next) < 0) out.push(next);
  }
  return out;
}

/**
 * alias → real. Unique reals are sorted so collision-extended suffixes stay
 * stable regardless of candidate order (first sorted real keeps the short form).
 */
type AliasMaps = {
  fingerprint: string;
  toReal: Record<string, string>;
  toAlias: Record<string, string>;
};

const aliasMapsByTenant: Record<string, AliasMaps> = {};
let aliasMapBuildCount = 0;

function candidatesFingerprint(candidates: string[]): string {
  const keys: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < candidates.length; i++) {
    const k = normalizeAliasKey(String(candidates[i] || "").trim());
    if (!k || seen[k]) continue;
    seen[k] = true;
    keys.push(k);
  }
  keys.sort();
  return keys.join("\0");
}

function resetAliasMapsByTenant() {
  const keys = Object.keys(aliasMapsByTenant);
  for (let i = 0; i < keys.length; i++) delete aliasMapsByTenant[keys[i]];
  aliasMapBuildCount = 0;
}

/** Build (or reuse) the collision-resolved alias maps for one tenant + candidate set. */
export function productLineAliasMapsForCandidates(
  candidates: string[],
  companyTag?: string | null
): AliasMaps {
  const tenant = tenantRememberKey(companyTag);
  const fingerprint = candidatesFingerprint(candidates);
  const hit = aliasMapsByTenant[tenant];
  if (hit && hit.fingerprint === fingerprint) return hit;
  const toReal = buildProductLineAliasMap(candidates);
  const next: AliasMaps = {
    fingerprint: fingerprint,
    toReal: toReal,
    toAlias: invertAliasMap(toReal),
  };
  aliasMapsByTenant[tenant] = next;
  aliasMapBuildCount += 1;
  return next;
}

export function warmProductLineAliasMapsForCandidates(
  candidates: string[],
  companyTag?: string | null
): void {
  if (!Array.isArray(candidates) || !candidates.length) return;
  productLineAliasMapsForCandidates(candidates, companyTag);
}

export function peekProductLineAliasMapBuildCountForTests(): number {
  return aliasMapBuildCount;
}

export function buildProductLineAliasMap(candidates: string[]): Record<string, string> {
  const unique: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < candidates.length; i++) {
    const real = String(candidates[i] || "").trim();
    if (!real) continue;
    const k = normalizeAliasKey(real);
    if (!k || seen[k]) continue;
    seen[k] = true;
    unique.push(real);
  }
  unique.sort(function (a, b) {
    const na = normalizeAliasKey(a);
    const nb = normalizeAliasKey(b);
    if (na < nb) return -1;
    if (na > nb) return 1;
    return 0;
  });

  const used: Record<string, true> = {};
  const map: Record<string, string> = {};
  for (let i = 0; i < unique.length; i++) {
    const real = unique[i];
    const alias = uniqueProductLineAlias(real, used);
    used[alias] = true;
    map[alias] = real;
    map[normalizeAliasKey(alias)] = real;
  }
  return map;
}

function invertAliasMap(toReal: Record<string, string>): Record<string, string> {
  const toAlias: Record<string, string> = {};
  const keys = Object.keys(toReal);
  for (let i = 0; i < keys.length; i++) {
    const alias = keys[i];
    if (!alias || alias !== alias.toUpperCase()) continue;
    const real = toReal[alias];
    if (!real) continue;
    toAlias[real] = alias;
    toAlias[normalizeAliasKey(real)] = alias;
  }
  return toAlias;
}

type ProductLineAliasSlot = {
  bound: boolean;
  map: Record<string, string>;
  toAlias: Record<string, string>;
};

function emptySlot(): ProductLineAliasSlot {
  return { bound: false, map: {}, toAlias: {} };
}

let fallbackSlot = emptySlot();

function slot(): ProductLineAliasSlot {
  return fallbackSlot;
}

export function bindProductLineAliasMap(map: Record<string, string> | null | undefined) {
  const current = slot();
  current.bound = true;
  current.map = map && typeof map === "object" ? map : {};
  current.toAlias = invertAliasMap(current.map);
}

export function resetProductLineAliasMapForTests() {
  const current = slot();
  current.bound = false;
  current.map = {};
  current.toAlias = {};
  fallbackSlot = emptySlot();
  resetRememberedProductLineCandidatesForTests();
  resetAliasMapsByTenant();
}

/** Per-tenant warehouse candidate / SKU-prefix list. Overlay and invert only. */
const rememberedByTenant: Record<string, string[]> = {};

export function tenantRememberKey(companyTag?: string | null): string {
  return companyTag == null ? "" : String(companyTag);
}

export function rememberProductLineCandidates(companyTag: string | null | undefined, rows?: string[] | null) {
  const key = tenantRememberKey(companyTag);
  if (!Array.isArray(rows)) {
    delete rememberedByTenant[key];
    delete aliasMapsByTenant[key];
    return;
  }
  rememberedByTenant[key] = rows.slice();
  delete aliasMapsByTenant[key];
}

export function peekRememberedProductLineCandidates(companyTag?: string | null): string[] | null {
  const rows = rememberedByTenant[tenantRememberKey(companyTag)];
  return rows ? rows.slice() : null;
}

export function resetRememberedProductLineCandidatesForTests() {
  const keys = Object.keys(rememberedByTenant);
  for (let i = 0; i < keys.length; i++) delete rememberedByTenant[keys[i]];
}

/** Forward CODE for a warehouse token using the same collision-resolved map invert will use. */
export function overlayProductLineAliasForCandidates(
  code: string,
  candidates?: string[] | null,
  companyTag?: string | null
): string {
  const raw = String(code == null ? "" : code).trim();
  if (!raw) return raw;
  if (!Array.isArray(candidates) || !candidates.length) return overlayProductLineAlias(raw);
  const maps = productLineAliasMapsForCandidates(candidates, companyTag);
  const want = normalizeAliasKey(raw);
  return maps.toAlias[raw] || maps.toAlias[want] || overlayProductLineAlias(raw);
}

export function peekDecodedProductLine(alias: string): string {
  const current = slot();
  if (!current.bound) return "";
  const key = String(alias || "").trim();
  if (!key) return "";
  return current.map[key] || current.map[normalizeAliasKey(key)] || "";
}
