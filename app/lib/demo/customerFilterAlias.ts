/**
 * Demo customer filter codes.
 *
 * Display LABEL stays Coder 3 `demoCustomerAlias` (Beacon Industrial Co, …).
 * The VALUE used in customers[] / catalogs.customers / selectedCustomer (when
 * not a raw cust_num) is that label's first word plus a demoHash suffix
 * (BEACON-A1B2). The hash key prefers cust_num via canonicalCustomerAliasKey.
 * Reverse map is built from the invoice + SO + AR + quotes union.
 */

import {
  canonicalCustomerAliasKey,
  demoCustomerAlias,
  demoHash,
  looksLikeCustNum,
  normalizeAliasKey,
  type CustomerAliasBindings,
  type DemoAliasOpts,
} from "./aliases";

export type CustomerFilterCandidate = {
  custNum: string;
  name: string;
};

const CUSTOMER_WORDS: Record<string, true> = {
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

function customerWord(key: string, opts?: DemoAliasOpts): string {
  const label = demoCustomerAlias(key, opts);
  const word = String(label || "").trim().split(/\s+/)[0] || "BEACON";
  return word.toUpperCase();
}

function identityKey(pair: CustomerFilterCandidate): string {
  if (pair.custNum && looksLikeCustNum(pair.custNum)) return normalizeAliasKey(pair.custNum);
  return normalizeAliasKey(pair.name) || "unknown";
}

export function standaloneCustomerFilterAlias(
  key: string,
  opts?: DemoAliasOpts | null
): string {
  const raw = String(key == null ? "" : key).trim();
  if (!raw) return raw;
  const canonical = canonicalCustomerAliasKey(raw, opts || undefined);
  const word = customerWord(raw, opts || undefined);
  return word + "-" + hex4(demoHash("cust-code:" + canonical));
}

export function isDemoCustomerFilterAlias(value: string): boolean {
  const raw = String(value || "").trim().toUpperCase();
  if (!ALIAS_RE.test(raw)) return false;
  return !!CUSTOMER_WORDS[raw.split("-")[0]];
}

function uniqueCustomerAlias(pair: CustomerFilterCandidate, used: Record<string, true>): string {
  const ident = identityKey(pair);
  const opts = { custNum: pair.custNum || undefined, name: pair.name || undefined };
  const word = customerWord(pair.custNum || pair.name, opts);
  let suffix = hex4(demoHash("cust-code:" + ident));
  let alias = word + "-" + suffix;
  let n = 0;
  while (used[alias]) {
    n += 1;
    suffix += hex4(demoHash("cust-code:" + ident + ":x" + n));
    alias = word + "-" + suffix;
  }
  return alias;
}

export const DEMO_UNKNOWN_CUSTOMER = "__demo_unknown_customer__";

type AliasMaps = {
  fingerprint: string;
  toReal: Record<string, CustomerFilterCandidate>;
  toAlias: Record<string, string>;
};

const aliasMapsByTenant: Record<string, AliasMaps> = {};

function pairFingerprint(candidates: CustomerFilterCandidate[]): string {
  const keys: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < candidates.length; i++) {
    const ident = identityKey(candidates[i]);
    const name = normalizeAliasKey(candidates[i].name);
    const k = ident + "\0" + name;
    if (!ident && !name) continue;
    if (seen[k]) continue;
    seen[k] = true;
    keys.push(k);
  }
  keys.sort();
  return keys.join("\0");
}

export function tenantRememberKey(companyTag?: string | null): string {
  return companyTag == null ? "" : String(companyTag);
}

export function customerAliasMapsForCandidates(
  candidates: CustomerFilterCandidate[],
  companyTag?: string | null
): AliasMaps {
  const tenant = tenantRememberKey(companyTag);
  const fingerprint = pairFingerprint(candidates);
  const hit = aliasMapsByTenant[tenant];
  if (hit && hit.fingerprint === fingerprint) return hit;
  const built = buildCustomerAliasMaps(candidates);
  const next: AliasMaps = {
    fingerprint: fingerprint,
    toReal: built.toReal,
    toAlias: built.toAlias,
  };
  aliasMapsByTenant[tenant] = next;
  return next;
}

function preferNamedPair(members: CustomerFilterCandidate[]): CustomerFilterCandidate {
  for (let i = 0; i < members.length; i++) {
    const name = String(members[i].name || "").trim();
    if (name && name !== members[i].custNum && !looksLikeCustNum(name)) return members[i];
  }
  return members[0];
}

export function namesForCustNum(candidates: CustomerFilterCandidate[], custNum: string): string[] {
  const want = normalizeAliasKey(custNum);
  const out: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < candidates.length; i++) {
    if (normalizeAliasKey(candidates[i].custNum) !== want) continue;
    const name = String(candidates[i].name || "").trim();
    const k = normalizeAliasKey(name);
    if (!name || seen[k]) continue;
    seen[k] = true;
    out.push(name);
  }
  return out;
}

export function buildCustomerAliasMaps(candidates: CustomerFilterCandidate[]): {
  toReal: Record<string, CustomerFilterCandidate>;
  toAlias: Record<string, string>;
} {
  const groups: Record<string, CustomerFilterCandidate[]> = {};
  const order: string[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const pair = candidates[i];
    if (!pair) continue;
    const ident = identityKey(pair);
    if (!ident) continue;
    if (!groups[ident]) {
      groups[ident] = [];
      order.push(ident);
    }
    groups[ident].push({ custNum: pair.custNum || "", name: pair.name || "" });
  }
  order.sort();

  const used: Record<string, true> = {};
  const toReal: Record<string, CustomerFilterCandidate> = {};
  const toAlias: Record<string, string> = {};
  for (let i = 0; i < order.length; i++) {
    const members = groups[order[i]];
    const pair = preferNamedPair(members);
    const alias = uniqueCustomerAlias(pair, used);
    used[alias] = true;
    toReal[alias] = pair;
    toReal[normalizeAliasKey(alias)] = pair;
    for (let m = 0; m < members.length; m++) {
      const member = members[m];
      if (member.custNum) {
        toAlias[member.custNum] = alias;
        toAlias[normalizeAliasKey(member.custNum)] = alias;
      }
      if (member.name) {
        toAlias[member.name] = alias;
        toAlias[normalizeAliasKey(member.name)] = alias;
      }
    }
    toAlias[order[i]] = alias;
  }
  return { toReal: toReal, toAlias: toAlias };
}

function peekBoundAlias(raw: string, opts?: DemoAliasOpts | null): string {
  const remembered = peekRememberedCustomerCandidates();
  if (remembered && remembered.length) {
    const maps = customerAliasMapsForCandidates(remembered, overlayCustomerCompanyTag);
    const canonical = canonicalCustomerAliasKey(raw, opts || undefined);
    return (
      maps.toAlias[raw] ||
      maps.toAlias[normalizeAliasKey(raw)] ||
      maps.toAlias[canonical] ||
      ""
    );
  }
  return "";
}

/** Unique filter VALUE. Remembered candidate map and cust_num bindings win. */
export function overlayCustomerFilterAlias(key: string, opts?: DemoAliasOpts | null): string {
  const raw = String(key == null ? "" : key).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (isDemoCustomerFilterAlias(raw)) return raw;
  const bound = peekBoundAlias(raw, opts);
  if (bound) return bound;
  return standaloneCustomerFilterAlias(raw, opts);
}

export function overlayCustomerPickerLabel(key: string, opts?: DemoAliasOpts | null): string {
  const raw = String(key == null ? "" : key).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (isDemoCustomerFilterAlias(raw)) {
    return raw.split("-")[0] + " · " + raw;
  }
  const label = demoCustomerAlias(raw, opts || undefined);
  const alias = overlayCustomerFilterAlias(raw, opts);
  if (!label || label === alias) return alias || label;
  return label + " · " + alias;
}

/**
 * Invert a Demo customer VALUE. When `candidates` is provided:
 * unique codes map 1:1; raw cust_num passes through; a pretty
 * demoCustomerAlias maps only when it hits exactly one candidate;
 * a real warehouse NAME becomes DEMO_UNKNOWN_CUSTOMER.
 * Without candidates (non-Demo), the token is passed through.
 */
export function resolveCustomerFilterPair(
  query: string,
  candidates?: CustomerFilterCandidate[] | null
): CustomerFilterCandidate {
  const key = String(query || "").trim();
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") {
    return { name: key, custNum: "" };
  }
  if (!Array.isArray(candidates)) return { name: key, custNum: looksLikeCustNum(key) ? key : "" };
  if (key === DEMO_UNKNOWN_CUSTOMER) return { name: DEMO_UNKNOWN_CUSTOMER, custNum: "" };
  if (looksLikeCustNum(key)) {
    for (let i = 0; i < candidates.length; i++) {
      if (normalizeAliasKey(candidates[i].custNum) === normalizeAliasKey(key)) {
        return { name: candidates[i].name || key, custNum: candidates[i].custNum || key };
      }
    }
    return { name: key, custNum: key };
  }

  const maps = customerAliasMapsForCandidates(candidates);
  if (isDemoCustomerFilterAlias(key)) {
    const hit = maps.toReal[key] || maps.toReal[normalizeAliasKey(key)];
    if (hit) return { name: hit.name || hit.custNum, custNum: hit.custNum };
    return { name: DEMO_UNKNOWN_CUSTOMER, custNum: "" };
  }

  const prettyHits: CustomerFilterCandidate[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < candidates.length; i++) {
    const pair = candidates[i];
    const ident = identityKey(pair);
    if (!ident || seen[ident]) continue;
    seen[ident] = true;
    const alias = demoCustomerAlias(pair.name || pair.custNum, {
      custNum: pair.custNum || undefined,
      name: pair.name || undefined,
    });
    if (alias === key) prettyHits.push(pair);
  }
  if (prettyHits.length === 1) {
    return { name: prettyHits[0].name || prettyHits[0].custNum, custNum: prettyHits[0].custNum };
  }
  return { name: DEMO_UNKNOWN_CUSTOMER, custNum: "" };
}

const rememberedByTenant: Record<string, CustomerFilterCandidate[]> = {};
let overlayCustomerCompanyTag: string | null = null;

export function setOverlayCustomerCompanyTag(companyTag?: string | null) {
  overlayCustomerCompanyTag = companyTag == null ? null : String(companyTag);
}

export function rememberCustomerCandidates(
  companyTag: string | null | undefined,
  rows?: CustomerFilterCandidate[] | null
) {
  const key = tenantRememberKey(companyTag);
  if (!Array.isArray(rows)) {
    delete rememberedByTenant[key];
    delete aliasMapsByTenant[key];
    return;
  }
  rememberedByTenant[key] = rows.slice();
  delete aliasMapsByTenant[key];
}

export function peekRememberedCustomerCandidates(
  companyTag?: string | null
): CustomerFilterCandidate[] | null {
  const tag = companyTag == null ? overlayCustomerCompanyTag : companyTag;
  const rows = rememberedByTenant[tenantRememberKey(tag)];
  return rows ? rows.slice() : null;
}

export function resetCustomerFilterAliasForTests() {
  overlayCustomerCompanyTag = null;
  const mapKeys = Object.keys(aliasMapsByTenant);
  for (let i = 0; i < mapKeys.length; i++) delete aliasMapsByTenant[mapKeys[i]];
  const keys = Object.keys(rememberedByTenant);
  for (let i = 0; i < keys.length; i++) delete rememberedByTenant[keys[i]];
}

/** Bindings harvested from the current overlay pass, used when no remembered map. */
export function overlayCustomerFilterAliasWithBindings(
  key: string,
  bindings?: CustomerAliasBindings | null,
  extra?: { custNum?: string | null; name?: string | null }
): string {
  const raw = String(key == null ? "" : key).trim();
  const opts: DemoAliasOpts = {
    custNum: extra && extra.custNum ? extra.custNum : undefined,
    name: extra && extra.name ? extra.name : raw,
    bindings: bindings || undefined,
  };
  return overlayCustomerFilterAlias(raw, opts);
}
