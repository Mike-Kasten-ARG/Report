/**
 * Demo vendor filter codes.
 *
 * Display LABEL stays Coder 3 `demoAlias('vendor', name)` (Alder Metals, …).
 * The VALUE used in vendors[], selectedVendor, and query params is that label's
 * first word plus a short demoHash suffix (ALDER-3F9A) so ~800 real vendor
 * names do not collapse onto ~136 labels. Reverse map is built from the
 * invoice + AP open + AP paid union (resolveIdentityFilter.ts).
 */

import { demoAlias, demoHash, normalizeAliasKey } from "./aliases";

const VENDOR_WORDS: Record<string, true> = {
  ALDER: true,
  BEACON: true,
  CEDAR: true,
  DOVER: true,
  ELM: true,
  FLINT: true,
  GROVE: true,
  HARBOR: true,
  IVORY: true,
  JUNIPER: true,
  KEEL: true,
  LUMEN: true,
  MAPLE: true,
  OAK: true,
  PINE: true,
  QUARRY: true,
  RIDGE: true,
  STONE: true,
  TIMBER: true,
  UMBER: true,
  VALE: true,
  WILLOW: true,
  YORK: true,
};

const ALIAS_RE = /^[A-Z]+-[0-9A-F]{4,}$/;

function hex4(h: number): string {
  return (h >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(-4);
}

function vendorWord(name: string): string {
  const label = demoAlias("vendor", name);
  const word = String(label || "").trim().split(/\s+/)[0] || "ALDER";
  return word.toUpperCase();
}

export function standaloneVendorAlias(name: string): string {
  const raw = String(name == null ? "" : name).trim();
  if (!raw) return raw;
  return vendorWord(raw) + "-" + hex4(demoHash("vendor-code:" + normalizeAliasKey(raw)));
}

export function isDemoVendorAlias(value: string): boolean {
  const raw = String(value || "").trim().toUpperCase();
  if (!ALIAS_RE.test(raw)) return false;
  return !!VENDOR_WORDS[raw.split("-")[0]];
}

export function looksLikeVendorCode(value: string): boolean {
  return /^\d+$/.test(String(value || "").trim());
}

function usedAliasesFromMap(toReal: Record<string, string>): Record<string, true> {
  const used: Record<string, true> = {};
  const keys = Object.keys(toReal);
  for (let i = 0; i < keys.length; i++) {
    const alias = keys[i];
    if (!alias || alias !== alias.toUpperCase()) continue;
    used[alias] = true;
  }
  return used;
}

function peekBoundMaps(): AliasMaps | null {
  const remembered = peekRememberedVendorCandidates();
  if (remembered && remembered.length) {
    return vendorAliasMapsForCandidates(remembered, overlayVendorCompanyTag);
  }
  const current = slot();
  if (!current.bound) return null;
  return { fingerprint: "", toReal: current.map, toAlias: current.toAlias };
}

function peekBoundAlias(real: string): string {
  const maps = peekBoundMaps();
  if (!maps) return "";
  const key = String(real || "").trim();
  if (!key) return "";
  return maps.toAlias[key] || maps.toAlias[normalizeAliasKey(key)] || "";
}

/** Unique filter VALUE. Bound / remembered candidate map wins after collision resolve. */
export function overlayVendorAlias(name: string): string {
  const raw = String(name == null ? "" : name).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (looksLikeVendorCode(raw)) return raw;
  if (isDemoVendorAlias(raw)) return raw;
  const maps = peekBoundMaps();
  if (maps) {
    const bound = maps.toAlias[raw] || maps.toAlias[normalizeAliasKey(raw)];
    if (bound) return bound;
    return uniqueVendorAlias(raw, usedAliasesFromMap(maps.toReal));
  }
  return standaloneVendorAlias(raw);
}

/** Picker / chip display: repeated LABEL words stay, unique CODE is appended. */
export function overlayVendorPickerLabel(name: string): string {
  const raw = String(name == null ? "" : name).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (looksLikeVendorCode(raw)) return raw;
  if (isDemoVendorAlias(raw)) {
    const word = raw.split("-")[0];
    return word + " · " + raw;
  }
  const word = vendorWord(raw);
  const alias = overlayVendorAlias(raw);
  const label = demoAlias("vendor", raw);
  if (!word || word === alias) return alias || word;
  return (label || word) + " · " + alias;
}

function uniqueVendorAlias(real: string, used: Record<string, true>): string {
  const word = vendorWord(real);
  const norm = normalizeAliasKey(real);
  let suffix = hex4(demoHash("vendor-code:" + norm));
  let alias = word + "-" + suffix;
  let n = 0;
  while (used[alias]) {
    n += 1;
    suffix += hex4(demoHash("vendor-code:" + norm + ":x" + n));
    alias = word + "-" + suffix;
  }
  return alias;
}

export const DEMO_UNKNOWN_VENDOR = "__demo_unknown_vendor__";

type AliasMaps = {
  fingerprint: string;
  toReal: Record<string, string>;
  toAlias: Record<string, string>;
};

const aliasMapsByTenant: Record<string, AliasMaps> = {};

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
}

export function vendorAliasMapsForCandidates(
  candidates: string[],
  companyTag?: string | null
): AliasMaps {
  const tenant = tenantRememberKey(companyTag);
  const fingerprint = candidatesFingerprint(candidates);
  const hit = aliasMapsByTenant[tenant];
  if (hit && hit.fingerprint === fingerprint) return hit;
  const toReal = buildVendorAliasMap(candidates);
  const next: AliasMaps = {
    fingerprint: fingerprint,
    toReal: toReal,
    toAlias: invertAliasMap(toReal),
  };
  aliasMapsByTenant[tenant] = next;
  return next;
}

export function buildVendorAliasMap(candidates: string[]): Record<string, string> {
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
    const alias = uniqueVendorAlias(real, used);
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

type VendorAliasSlot = {
  bound: boolean;
  map: Record<string, string>;
  toAlias: Record<string, string>;
};

function emptySlot(): VendorAliasSlot {
  return { bound: false, map: {}, toAlias: {} };
}

let fallbackSlot = emptySlot();
let overlayVendorCompanyTag: string | null = null;

function slot(): VendorAliasSlot {
  return fallbackSlot;
}

export function bindVendorAliasMap(map: Record<string, string> | null | undefined) {
  const current = slot();
  current.bound = true;
  current.map = map && typeof map === "object" ? map : {};
  current.toAlias = invertAliasMap(current.map);
}

export function setOverlayVendorCompanyTag(companyTag?: string | null) {
  overlayVendorCompanyTag = companyTag == null ? null : String(companyTag);
}

/**
 * Invert a Demo vendor VALUE. When `candidates` is provided (Demo invert path),
 * only unique codes map to a real warehouse name. Real names and unknown
 * tokens become DEMO_UNKNOWN_VENDOR. Numeric vendor codes pass through.
 * Without candidates (non-Demo), the token is passed through unchanged.
 */
export function resolveInformVendor(query: string, candidates?: string[] | null): string {
  const key = String(query || "").trim();
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  if (looksLikeVendorCode(key)) return key;
  if (!Array.isArray(candidates)) return key;
  if (key === DEMO_UNKNOWN_VENDOR) return DEMO_UNKNOWN_VENDOR;
  const map = vendorAliasMapsForCandidates(candidates).toReal;
  if (isDemoVendorAlias(key)) {
    return map[key] || map[normalizeAliasKey(key)] || DEMO_UNKNOWN_VENDOR;
  }
  const prettyHits: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < candidates.length; i++) {
    const raw = String(candidates[i] || "").trim();
    if (!raw || seen[normalizeAliasKey(raw)]) continue;
    seen[normalizeAliasKey(raw)] = true;
    if (demoAlias("vendor", raw) === key) prettyHits.push(raw);
  }
  if (prettyHits.length === 1) return prettyHits[0];
  return DEMO_UNKNOWN_VENDOR;
}

const rememberedByTenant: Record<string, string[]> = {};

export function tenantRememberKey(companyTag?: string | null): string {
  return companyTag == null ? "" : String(companyTag);
}

export function rememberVendorCandidates(companyTag: string | null | undefined, rows?: string[] | null) {
  const key = tenantRememberKey(companyTag);
  if (!Array.isArray(rows)) {
    delete rememberedByTenant[key];
    delete aliasMapsByTenant[key];
    return;
  }
  rememberedByTenant[key] = rows.slice();
  delete aliasMapsByTenant[key];
  const maps = vendorAliasMapsForCandidates(rows, companyTag);
  bindVendorAliasMap(maps.toReal);
}

export function peekRememberedVendorCandidates(companyTag?: string | null): string[] | null {
  const tag = companyTag == null ? overlayVendorCompanyTag : companyTag;
  const rows = rememberedByTenant[tenantRememberKey(tag)];
  return rows ? rows.slice() : null;
}

export function resetVendorAliasMapForTests() {
  const current = slot();
  current.bound = false;
  current.map = {};
  current.toAlias = {};
  fallbackSlot = emptySlot();
  overlayVendorCompanyTag = null;
  resetAliasMapsByTenant();
  const keys = Object.keys(rememberedByTenant);
  for (let i = 0; i < keys.length; i++) delete rememberedByTenant[keys[i]];
}

export function overlayVendorAliasForCandidates(
  name: string,
  candidates?: string[] | null,
  companyTag?: string | null
): string {
  const raw = String(name == null ? "" : name).trim();
  if (!raw) return raw;
  if (!Array.isArray(candidates) || !candidates.length) return overlayVendorAlias(raw);
  const maps = vendorAliasMapsForCandidates(candidates, companyTag);
  const want = normalizeAliasKey(raw);
  return maps.toAlias[raw] || maps.toAlias[want] || overlayVendorAlias(raw);
}
