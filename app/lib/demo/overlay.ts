import { isForcedDemoUser } from "./forceFlag";
import { isDemoProductLineAlias, overlayProductLineAlias, overlayProductLinePickerLabel } from "./productLineAlias";
import { overlaySkuAlias, rememberedProductLineCodes, skuBrandPrefix } from "./skuAlias";
import {
  DEMO_UNKNOWN_VENDOR,
  isDemoVendorAlias,
  looksLikeVendorCode,
  overlayVendorAlias,
  overlayVendorPickerLabel,
  peekRememberedVendorCandidates,
  resolveInformVendor,
  setOverlayVendorCompanyTag,
  vendorAliasMapsForCandidates,
} from "./vendorAlias";
import {
  DEMO_UNKNOWN_CUSTOMER,
  customerAliasMapsForCandidates,
  isDemoCustomerFilterAlias,
  overlayCustomerFilterAlias,
  overlayCustomerPickerLabel,
  peekRememberedCustomerCandidates,
  resolveCustomerFilterPair,
  setOverlayCustomerCompanyTag,
} from "./customerFilterAlias";
import {
  applyCustomerAliasMentions,
  collectCustomerAliasBindings,
  demoAlias,
  demoContactParts,
  demoCustomerAlias,
  demoDealTitle,
  demoHash,
  demoSisterCompanyName,
  isAggregateSubjectKind,
  isCustomerIdentityKind,
  isDemoCompanyDisplayName,
  isDemoSalesmanDisplayName,
  isLedgerOrCompanyKey,
  looksLikeCustNum,
  normalizeAliasKey,
  withCustomerAliasBindings,
} from "./aliases";

export {
  applyCustomerAliasMentions,
  canonicalCustomerAliasKey,
  demoAlias,
  demoCustomerAlias,
  demoHash,
  isAggregateSubjectKind,
  isCustomerIdentityKind,
  isDemoCompanyDisplayName,
  isDemoSalesmanDisplayName,
  isLedgerOrCompanyKey,
  normalizeAliasKey,
} from "./aliases";
export { overlayProductLineAlias, overlayProductLinePickerLabel } from "./productLineAlias";
export {
  DEMO_UNKNOWN_VENDOR,
  isDemoVendorAlias,
  overlayVendorAlias,
  overlayVendorPickerLabel,
  resolveInformVendor,
} from "./vendorAlias";
export {
  DEMO_UNKNOWN_CUSTOMER,
  overlayCustomerFilterAlias,
  overlayCustomerPickerLabel,
} from "./customerFilterAlias";

/**
 * Demo Mode overlay (Master toggle or forced customer-demo login).
 *
 * Real Y&B / NTE warehouse rows stay untouched. This mapper rewrites
 * identity/branding strings for display (company, customers, contacts,
 * salesmen, vendors, product lines). Dollars, dates, invoice numbers, account
 * numbers, and book-scope keys (cust_num, slsman used in SQL) stay real.
 *
 * Mapping: stable key (real id / code / original string) → `demoAlias` in
 * `app/lib/demo/aliases.ts`. Same real id always yields the same fictional name.
 */

export const DEMO_COMPANY_NAME = "Mike's Supply House";
export const DEMO_COMPANY_SHORT = "MSH";

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function normKey(value: unknown): string {
  return str(value).toLowerCase();
}

export function demoEnabledFromUser(
  user:
    | {
        isMaster?: boolean;
        is_master?: boolean;
        forceDemo?: boolean;
        force_demo?: boolean;
        username?: string | null;
        name?: string | null;
        demoMode?: boolean;
      }
    | null
    | undefined
): boolean {
  if (!user) return false;
  if (isForcedDemoUser(user)) return true;
  const master = !!(user.isMaster || user.is_master);
  return master && !!user.demoMode;
}

/** Master session flag, or cookie/hint for first paint when JWT has not caught up. */
export function demoEnabledFromUserOrHint(
  user:
    | {
        isMaster?: boolean;
        is_master?: boolean;
        forceDemo?: boolean;
        force_demo?: boolean;
        username?: string | null;
        name?: string | null;
        demoMode?: boolean;
      }
    | null
    | undefined,
  hint?: boolean
): boolean {
  if (!user) return false;
  if (isForcedDemoUser(user)) return true;
  const master = !!(user.isMaster || user.is_master);
  return master && (!!user.demoMode || !!hint);
}

export function overlayTenantLabel(demoMode: boolean, fallback?: string | null): string {
  if (demoMode) return DEMO_COMPANY_NAME;
  return str(fallback);
}

/** `{brand}. ` lead-in for BI home / workspace-chooser welcome copy. */
export function overlayTenantLeadIn(demoMode: boolean, fallback?: string | null): string {
  const brand = overlayTenantLabel(demoMode, fallback);
  return brand ? brand + ". " : "";
}

export function overlaySisterCompany(tenantId: string): string {
  const id = str(tenantId);
  if (!id) return DEMO_COMPANY_NAME;
  return demoSisterCompanyName(id);
}

export function overlayCustomerName(stableId: string): string {
  return demoCustomerAlias(stableId);
}

export type DemoOverlayAccountKeys = {
  nteCustomerId?: string | null;
  informCustomerId?: string | null;
  accountNumber?: string | null;
};

/** Overlay/display names for one account's stable ids. Same mapper as the UI. */
export function overlayCustomerNamesForAccount(account?: DemoOverlayAccountKeys | null): string[] {
  const keys = [
    str(account && account.nteCustomerId),
    str(account && account.informCustomerId),
    str(account && account.accountNumber),
  ];
  const seen: Record<string, true> = {};
  const out: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!key) continue;
    const idNorm = key.toLowerCase();
    if (seen["id:" + idNorm]) continue;
    seen["id:" + idNorm] = true;
    const name = overlayCustomerName(key);
    const nameNorm = name.toLowerCase();
    if (!name || seen["name:" + nameNorm]) continue;
    seen["name:" + nameNorm] = true;
    out.push(name);
  }
  return out;
}

export function accountMatchesDemoOverlayName(
  account: DemoOverlayAccountKeys | null | undefined,
  q?: string | null
): "exact" | "partial" | "" {
  const needle = str(q).toLowerCase();
  if (!needle || !account) return "";
  const names = overlayCustomerNamesForAccount(account);
  for (let i = 0; i < names.length; i++) {
    if (names[i].toLowerCase() === needle) return "exact";
  }
  if (needle.length < 4) return "";
  for (let i = 0; i < names.length; i++) {
    const name = names[i].toLowerCase();
    if (name.length >= 8 && (name.indexOf(needle) >= 0 || needle.indexOf(name) >= 0)) return "partial";
  }
  return "";
}

export function pickAccountByDemoOverlayName<T extends DemoOverlayAccountKeys>(
  accounts: T[] | null | undefined,
  q?: string | null
): T | null {
  const list = Array.isArray(accounts) ? accounts : [];
  let partial: T | null = null;
  for (let i = 0; i < list.length; i++) {
    const hit = accountMatchesDemoOverlayName(list[i], q);
    if (hit === "exact") return list[i];
    if (hit === "partial" && !partial) partial = list[i];
  }
  return partial;
}

export function overlayContactParts(stableId: string): { firstName: string; lastName: string; name: string } {
  return demoContactParts(str(stableId) || "unknown");
}

export function overlayContactName(stableId: string): string {
  return overlayContactParts(stableId).name;
}

export function overlaySalesmanName(codeOrName: string): string {
  const key = str(codeOrName);
  if (!key || key.toLowerCase() === "unknown" || key.toLowerCase() === "all") return key;
  return demoAlias("salesman", key);
}

/**
 * Visible salesman query / label under Demo Mode.
 * Inform names and short codes become Demo names; already-overlaid labels stay put.
 */
export function overlaySalesmanQueryValue(codeOrName: string): string {
  const key = str(codeOrName);
  if (!key || key.toLowerCase() === "unknown" || key.toLowerCase() === "all") return key;
  if (isDemoSalesmanDisplayName(key)) return key;
  if (/^MSH[A-Z]{2}$/.test(key)) return key;
  return overlaySalesmanName(key);
}

/**
 * Map a Demo display name (or already-real Inform value) back to the warehouse
 * salesman string so SQL / sidebar filters stay real.
 */
export function resolveInformSalesman(query: string, candidates?: string[] | null): string {
  const key = str(query);
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  const list = Array.isArray(candidates) ? candidates : [];
  for (let i = 0; i < list.length; i++) {
    if (str(list[i]) === key) return list[i];
  }
  const lower = key.toLowerCase();
  for (let i = 0; i < list.length; i++) {
    if (str(list[i]).toLowerCase() === lower) return list[i];
  }
  for (let i = 0; i < list.length; i++) {
    const raw = str(list[i]);
    if (!raw) continue;
    if (overlaySalesmanQueryValue(raw) === key || overlaySalesmanName(raw) === key) return raw;
  }
  return key;
}

/**
 * Map a Demo display name back to the warehouse string so SQL filters stay real.
 * Exact / case-insensitive hits win first, then overlay(raw) === query.
 */
export function resolveMappedName(
  query: string,
  candidates: string[] | null | undefined,
  overlayFn: (raw: string) => string
): string {
  const key = str(query);
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  const list = Array.isArray(candidates) ? candidates : [];
  for (let i = 0; i < list.length; i++) {
    if (str(list[i]) === key) return list[i];
  }
  const lower = key.toLowerCase();
  for (let i = 0; i < list.length; i++) {
    if (str(list[i]).toLowerCase() === lower) return list[i];
  }
  for (let i = 0; i < list.length; i++) {
    const raw = str(list[i]);
    if (!raw) continue;
    if (overlayFn(raw) === key) return raw;
  }
  return key;
}

export type CustomerCandidate = {
  custNum?: string | null;
  cust_num?: string | null;
  name?: string | null;
  label?: string | null;
  cust_nm?: string | null;
  cname?: string | null;
};

export type ResolvedInformCustomer = {
  name: string;
  custNum: string;
};

function coerceCustomerCandidates(
  candidates?: Array<string | CustomerCandidate> | null
): Array<{ custNum: string; name: string }> {
  const list = Array.isArray(candidates) ? candidates : [];
  const out: Array<{ custNum: string; name: string }> = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item == null) continue;
    if (typeof item === "string") {
      const raw = str(item);
      if (!raw) continue;
      if (looksLikeCustNum(raw)) out.push({ custNum: raw, name: "" });
      else out.push({ custNum: "", name: raw });
      continue;
    }
    if (typeof item === "object") {
      const rec = item as CustomerCandidate;
      const custNum = str(rec.custNum || rec.cust_num);
      const name = str(rec.name || rec.label || rec.cust_nm || rec.cname);
      if (!custNum && !name) continue;
      out.push({ custNum: custNum, name: name });
    }
  }
  return out;
}

function resolvedCustomerPair(pair: { custNum: string; name: string }): ResolvedInformCustomer {
  return { name: pair.name || pair.custNum, custNum: pair.custNum };
}

/**
 * Map a Demo customer filter VALUE back to the warehouse name SQL filters on.
 * Unique codes invert 1:1. Raw cust_num passes through. A pretty
 * demoCustomerAlias maps only when it hits exactly one candidate. A real
 * warehouse NAME becomes DEMO_UNKNOWN_CUSTOMER so SQL returns empty.
 */
export function resolveInformCustomerPair(
  query: string,
  candidates?: Array<string | CustomerCandidate> | null
): ResolvedInformCustomer {
  const key = str(query);
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") {
    return { name: key, custNum: "" };
  }
  if (!Array.isArray(candidates)) {
    return { name: key, custNum: looksLikeCustNum(key) ? key : "" };
  }
  const list = coerceCustomerCandidates(candidates);
  const resolved = resolveCustomerFilterPair(key, list);
  if (resolved.name === DEMO_UNKNOWN_CUSTOMER) {
    return { name: DEMO_UNKNOWN_CUSTOMER, custNum: "" };
  }
  return resolvedCustomerPair(resolved);
}

export function resolveInformCustomer(
  query: string,
  candidates?: Array<string | CustomerCandidate> | null
): string {
  return resolveInformCustomerPair(query, candidates).name;
}

/** Writers and buyers are people names — same First Last mapper as salesmen. */
export function resolveInformWriter(query: string, candidates?: string[] | null): string {
  return resolveMappedName(query, candidates, overlaySalesmanName);
}

export function resolveInformBuyer(query: string, candidates?: string[] | null): string {
  return resolveMappedName(query, candidates, overlaySalesmanName);
}

export function overlaySalesmanCode(code: string): string {
  const key = str(code);
  if (!key || key.toLowerCase() === "unknown" || key.toLowerCase() === "all" || key === "*") return key;
  const h = demoHash("slscode:" + normKey(key));
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const a = letters[h % letters.length];
  const b = letters[Math.floor(h / letters.length) % letters.length];
  return DEMO_COMPANY_SHORT + a + b;
}

export function overlayBookModeLabel(label: string): string {
  const raw = str(label);
  const sep = " · ";
  const at = raw.indexOf(sep);
  if (at < 0) return raw;
  const role = raw.slice(0, at);
  const rest = raw.slice(at + sep.length);
  if (role !== "Salesperson" || !rest || rest.indexOf(" ") >= 0) return raw;
  const codes = rest.split("+");
  const mapped: string[] = [];
  for (let i = 0; i < codes.length; i++) {
    mapped.push(overlaySalesmanCode(codes[i]));
  }
  return role + sep + mapped.join("+");
}

export function overlayVendorName(stableId: string): string {
  const id = str(stableId);
  if (!id || id.toLowerCase() === "all" || id.toLowerCase() === "unknown") return id;
  return demoAlias("vendor", id);
}

export function overlayProductLine(stableId: string): string {
  const id = str(stableId);
  if (!id || id.toLowerCase() === "all" || id.toLowerCase() === "unknown") return id;
  if (isDemoProductLineAlias(id)) return id.split("-")[0];
  return demoAlias("productLine", id);
}

let overlayCompanyTag: string | null = null;

/** Display SKU: disguise the brand prefix via the product-line CODE (invertible). */
export function overlaySku(sku: string): string {
  return overlaySkuAlias(sku, rememberedProductLineCodes(overlayCompanyTag), overlayCompanyTag);
}

export function overlayEmail(stableId: string): string {
  const parts = overlayContactParts(str(stableId) || "contact");
  return parts.firstName.toLowerCase() + "." + parts.lastName.toLowerCase() + "@msh.example";
}

export function overlayPhone(stableId: string): string {
  const h = demoHash("phone:" + normKey(str(stableId) || "phone"));
  const mid = String(100 + (Math.floor(h / 10000) % 900)).padStart(3, "0");
  const line = String(1000 + (h % 9000)).padStart(4, "0");
  return "(555) " + mid + "-" + line;
}

export function overlayDealTitle(stableId: string): string {
  return demoDealTitle(str(stableId) || "deal");
}

/** Filter dropdown labels. Values stay real so SQL / URL params still match. */
export function overlayFilterOption(title: string, value: string): string {
  const raw = str(value);
  if (!raw || raw.toLowerCase() === "all") return raw;
  const t = String(title || "").toLowerCase();
  if (t.indexOf("vendor") >= 0) return overlayVendorPickerLabel(raw);
  if (t.indexOf("product line") >= 0 || t.indexOf("price group") >= 0) return overlayProductLinePickerLabel(raw);
  if (t.indexOf("sku") >= 0 || t.indexOf("prefix") >= 0) return overlaySku(raw);
  if (t.indexOf("customer") >= 0) return overlayCustomerName(raw);
  if (
    t.indexOf("writer") >= 0 ||
    t.indexOf("buyer") >= 0 ||
    t.indexOf("salesman") >= 0 ||
    t.indexOf("salesperson") >= 0
  ) {
    return overlaySalesmanName(raw);
  }
  return raw;
}

const REFERENCE_KEYS: Record<string, true> = {
  poRef: true,
  po_ref: true,
  custPo: true,
  cust_po: true,
  poReference: true,
  po_reference: true,
  reference: true,
};

function isPureNumericRef(value: string): boolean {
  return /^\d+$/.test(value);
}

function isRefToken(value: string): boolean {
  return /^REF-[0-9A-F]{4,}$/i.test(value);
}

function maskReferenceText(value: string): string {
  return "REF-" + demoHash("ref:" + normalizeAliasKey(value)).toString(16).toUpperCase().padStart(8, "0");
}

function knownVendorReferenceAlias(value: string): string {
  const remembered = peekRememberedVendorCandidates();
  if (!remembered || !remembered.length) return "";
  const maps = vendorAliasMapsForCandidates(remembered, overlayCompanyTag);
  return maps.toAlias[value] || maps.toAlias[normalizeAliasKey(value)] || "";
}

function knownCustomerReferenceAlias(value: string): string {
  const remembered = peekRememberedCustomerCandidates();
  if (!remembered || !remembered.length) return "";
  const maps = customerAliasMapsForCandidates(remembered, overlayCompanyTag);
  return maps.toAlias[value] || maps.toAlias[normalizeAliasKey(value)] || "";
}

/**
 * Demo-only rewrite of free-text PO / customer-PO / memo-style reference fields.
 * Exact hits on the tenant's full vendor or customer alias maps become those
 * aliases. Remaining non-numeric text is a stable REF- token. Digits pass through.
 */
export function overlayReferenceText(value: string): string {
  const raw = str(value);
  if (!raw) return raw;
  if (isPureNumericRef(raw)) return raw;
  if (isRefToken(raw)) return raw.toUpperCase();
  if (isDemoVendorAlias(raw) || isDemoCustomerFilterAlias(raw)) return raw;
  const vendorHit = knownVendorReferenceAlias(raw);
  if (vendorHit) return vendorHit;
  const customerHit = knownCustomerReferenceAlias(raw);
  if (customerHit) return customerHit;
  return maskReferenceText(raw);
}

/** Hide tenant brand tokens that leak into prose (Ask Mike, titles, notes). */
export function overlayBrandText(value: string): string {
  let out = String(value == null ? "" : value);
  if (!out) return out;
  out = out.replace(/Y&B/g, DEMO_COMPANY_NAME);
  out = out.replace(/\bYB Lighting\b/gi, DEMO_COMPANY_NAME);
  out = out.replace(/\byblighting\.com\b/gi, "msh.example");
  out = out.replace(/\bYoung(?:\s+and\s+|\s*&\s*)B(?:ros\.?)?(?:\s+Electric)?\b/gi, DEMO_COMPANY_NAME);
  out = out.replace(/\bHermes\b/g, DEMO_COMPANY_NAME);
  return out;
}

function overlayCustomerMentions(text: string, custId: string, accountName: string): string {
  return applyCustomerAliasMentions(overlayBrandText(text), {
    custNum: custId,
    accountName: accountName,
  });
}

type IdentityDictEntry = { raw: string; fake: string };

type IdentityDictState = {
  entries: IdentityDictEntry[];
  byRaw: Map<string, number>;
};

type IdentityReplace = {
  re: RegExp;
  fakeByRaw: Map<string, string>;
};

function rememberIdentityName(state: IdentityDictState, raw: unknown, fake: string, minLen = 4) {
  const name = str(raw);
  if (name.length < minLen) return;
  if (/^\d+$/.test(name)) return;
  const lower = name.toLowerCase();
  if (lower === "unknown" || lower === "all" || lower === "open ar") return;
  if (isDemoCompanyDisplayName(name) || isDemoSalesmanDisplayName(name)) return;
  if (isDemoProductLineAlias(name)) return;
  const mapped = str(fake);
  if (!mapped || mapped === name) return;
  const existing = state.byRaw.get(name);
  if (existing != null) {
    const row = state.entries[existing];
    if (row.fake === overlayCustomerName(name) && mapped !== row.fake) row.fake = mapped;
    return;
  }
  state.byRaw.set(name, state.entries.length);
  state.entries.push({ raw: name, fake: mapped });
}

function rememberProductLineCode(state: IdentityDictState, raw: unknown) {
  const name = str(raw);
  if (!name || isDemoProductLineAlias(name)) return;
  rememberIdentityName(state, name, overlayProductLineAlias(name), 2);
}

function rememberSkuPrefixes(state: IdentityDictState, raw: unknown) {
  const sku = str(raw);
  if (!sku) return;
  const prefix = skuBrandPrefix(sku);
  if (prefix) rememberProductLineCode(state, prefix);
}

function rememberCustomerName(state: IdentityDictState, raw: unknown, stableId?: string) {
  const name = str(raw);
  rememberIdentityName(state, name, demoCustomerAlias(str(stableId) || name, { custNum: stableId, name: name }));
}

/**
 * Harvest structured identities (subject, stamp, catalogs, rows) so leftover
 * sibling free-text can use the same mapping. Compatible with Brief items that
 * stamp nteCustomerId + accountName: mentions keep overlayCustomerName(id).
 */
function collectIdentityDictionary(data: unknown, state?: IdentityDictState): IdentityDictEntry[] {
  const created = !state;
  const out = state || { entries: [], byRaw: new Map<string, number>() };
  if (created) {
    const remembered = rememberedProductLineCodes(overlayCompanyTag);
    for (let r = 0; r < remembered.length; r++) rememberProductLineCode(out, remembered[r]);
  }
  if (data == null || isDateValue(data)) return out.entries;
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) collectIdentityDictionary(data[i], out);
    return out.entries;
  }
  if (typeof data !== "object") return out.entries;
  const obj = data as Record<string, unknown>;
  const id = predictionCustomerId(obj) || customerStableId(obj);
  const stamped = str(obj.accountName) || str(obj.customerName) || str(obj.companyName);
  if (stamped) rememberCustomerName(out, stamped, id);
  const subj = predictionSubject(obj);
  if (subj) {
    const kind = str(subj.kind);
    if (!isAggregateSubjectKind(kind)) {
      const nm = predictionAccountName(obj);
      if (nm) {
        if (isCustomerIdentityKind(kind)) {
          rememberCustomerName(out, nm, predictionCustomerId(obj));
        } else {
          rememberIdentityName(out, nm, overlaySubjectIdentityName(kind, str(subj.key), nm));
        }
      }
    }
  }
  if (typeof obj.customer === "string") rememberCustomerName(out, obj.customer, id);
  if (typeof obj.custNm === "string") rememberCustomerName(out, obj.custNm, id || str(obj.custNum) || str(obj.cust_num));
  if (typeof obj.custName === "string") rememberCustomerName(out, obj.custName, id || str(obj.custNum) || str(obj.cust_num));
  if (typeof obj.name === "string" && (isCustomerish(obj) || str(obj.kind) === "customer" || str(obj.kind) === "account")) {
    rememberCustomerName(out, obj.name, id || str(obj.key));
  }
  if (typeof obj.label === "string" && (obj.returnSales != null || str(obj.kind) === "customer")) {
    rememberCustomerName(out, obj.label, id);
  }
  if (typeof obj.writer === "string") rememberIdentityName(out, obj.writer, overlaySalesmanName(obj.writer));
  if (typeof obj.buyer === "string") rememberIdentityName(out, obj.buyer, overlaySalesmanName(obj.buyer));
  if (typeof obj.salesman === "string" && /\s/.test(obj.salesman)) {
    rememberIdentityName(out, obj.salesman, overlaySalesmanName(obj.salesman));
  }
  if (typeof obj.vendorName === "string") {
    rememberIdentityName(out, obj.vendorName, overlayVendorName(str(obj.vendor) || obj.vendorName));
  }
  if (typeof obj.vendor === "string" && !looksLikeCustNum(obj.vendor)) {
    rememberIdentityName(out, obj.vendor, overlayVendorName(obj.vendor), 2);
  }
  if (typeof obj.productLine === "string") rememberProductLineCode(out, obj.productLine);
  if (typeof obj.prodLine === "string") rememberProductLineCode(out, obj.prodLine);
  if (typeof obj.priceGroup === "string") rememberProductLineCode(out, obj.priceGroup);
  if (typeof obj.selectedProductLine === "string") rememberProductLineCode(out, obj.selectedProductLine);
  if (typeof obj.name === "string" && (isProductLineIdentity(obj) || obj.selectedProductLine != null || obj.productLine != null)) {
    rememberProductLineCode(out, obj.name);
  }
  if (typeof obj.prod === "string") rememberSkuPrefixes(out, obj.prod);
  if (typeof obj.product === "string") rememberSkuPrefixes(out, obj.product);
  if (typeof obj.sku === "string") rememberSkuPrefixes(out, obj.sku);
  if (typeof obj.prodDesc === "string") rememberSkuPrefixes(out, obj.prodDesc);
  if (isStringArray(obj.customers)) {
    for (let i = 0; i < obj.customers.length; i++) rememberCustomerName(out, obj.customers[i]);
  }
  if (isStringArray(obj.writers)) {
    for (let i = 0; i < obj.writers.length; i++) {
      rememberIdentityName(out, obj.writers[i], overlaySalesmanName(obj.writers[i]));
    }
  }
  if (isStringArray(obj.buyers)) {
    for (let i = 0; i < obj.buyers.length; i++) {
      rememberIdentityName(out, obj.buyers[i], overlaySalesmanName(obj.buyers[i]));
    }
  }
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) collectIdentityDictionary(obj[keys[i]], out);
  return out.entries;
}

/** Peer-picker / scored-book arrays are already aliased in walkDemoOverlay.
 *  Skip the free-text replace pass on those catalogs; harvest still walks them. */
const IDENTITY_DICT_CATALOG_KEYS: Record<string, true> = {
  customers: true,
  scored: true,
};
const IDENTITY_DICT_CATALOG_MIN = 64;

function skipIdentityDictCatalog(key: string, value: unknown): boolean {
  return !!(IDENTITY_DICT_CATALOG_KEYS[key] && Array.isArray(value) && value.length > IDENTITY_DICT_CATALOG_MIN);
}

const DICT_SKIP_APPLY: Record<string, true> = {
  selectedSalesman: true,
  selectedCustomer: true,
  selectedVendor: true,
  selectedProductLine: true,
  selectedProductLines: true,
  allowedTabs: true,
  allowedProducts: true,
  productsByTenant: true,
  tabsByTenant: true,
  productsAt: true,
  allowedTenantIds: true,
  tenants: true,
  username: true,
  updatedBy: true,
  updated_by: true,
  assignedBy: true,
  actorUsername: true,
  nteCustomerId: true,
  nte_customer_id: true,
  customerId: true,
  customer_id: true,
  customerKey: true,
  customer_key: true,
  informCustomerId: true,
  inform_customer_id: true,
  cust: true,
  cust_num: true,
  custNum: true,
  accountCustNum: true,
  account_cust_num: true,
  accountId: true,
  accountNumber: true,
  account_number: true,
  slsman: true,
  salesmanCode: true,
  salesman_code: true,
  href: true,
  id: true,
  key: true,
  code: true,
  sku: true,
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileIdentityReplace(dict: IdentityDictEntry[]): IdentityReplace | null {
  if (!dict.length) return null;
  const sorted = dict.slice().sort(function (a, b) {
    return b.raw.length - a.raw.length;
  });
  const fakeByRaw = new Map<string, string>();
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const raw = sorted[i].raw;
    fakeByRaw.set(raw, sorted[i].fake);
    const escaped = escapeRegExp(raw);
    parts.push(raw.length < 4 ? "(?<![A-Za-z0-9$])" + escaped + "(?![A-Za-z0-9])" : escaped);
  }
  return { re: new RegExp(parts.join("|"), "g"), fakeByRaw: fakeByRaw };
}

function replaceIdentityNames(text: string, compiled: IdentityReplace): string {
  return text.replace(compiled.re, function (m) {
    return compiled.fakeByRaw.get(m) || m;
  });
}

function applyIdentityDictionary(data: unknown, compiled: IdentityReplace | null): unknown {
  if (!compiled || data == null || isDateValue(data)) return data;
  if (typeof data === "string") return replaceIdentityNames(data, compiled);
  if (Array.isArray(data)) {
    const out: unknown[] = [];
    for (let i = 0; i < data.length; i++) out.push(applyIdentityDictionary(data[i], compiled));
    return out;
  }
  if (typeof data !== "object") return data;
  const obj = data as Record<string, unknown>;
  const keys = Object.keys(obj);
  const out: Record<string, unknown> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = obj[key];
    if (DICT_SKIP_APPLY[key] || SKIP_KEYS[key] || skipIdentityDictCatalog(key, value)) {
      out[key] = value;
      continue;
    }
    if ((key === "customers" || key === "salesmen" || key === "vendors") && isStringArray(value)) {
      out[key] = value;
      continue;
    }
    out[key] = applyIdentityDictionary(value, compiled);
  }
  return out;
}

function customerStableId(obj: Record<string, unknown>): string {
  const kind = str(obj.kind);
  const nested =
    obj.subject && typeof obj.subject === "object" && !Array.isArray(obj.subject)
      ? str((obj.subject as Record<string, unknown>).kind)
      : "";
  // Nested subject wins: a kind:"prediction" item with a customer subject still
  // yields that cust_num. Ledger/vendor/etc. subjects stay non-identity.
  if (nested) {
    if (!isCustomerIdentityKind(nested)) return "";
  } else if (kind && !isCustomerIdentityKind(kind)) {
    return "";
  }
  const explicit =
    str(obj.nteCustomerId) ||
    str(obj.nte_customer_id) ||
    str(obj.customerId) ||
    str(obj.customer_id) ||
    str(obj.customerKey) ||
    str(obj.customer_key) ||
    str(obj.informCustomerId) ||
    str(obj.inform_customer_id) ||
    str(obj.cust) ||
    str(obj.cust_num) ||
    str(obj.custNum) ||
    (looksLikeCustNum(obj.selectedCustomer) ? str(obj.selectedCustomer) : "") ||
    (looksLikeCustNum(obj.customer) ? str(obj.customer) : "") ||
    str(obj.accountCustNum) ||
    str(obj.account_cust_num) ||
    str(obj.accountId) ||
    str(obj.accountNumber) ||
    str(obj.account_number);
  if (explicit) return isLedgerOrCompanyKey(explicit) ? "" : explicit;
  const id = str(obj.id);
  if (!id || isLedgerOrCompanyKey(id)) return "";
  if (id.indexOf("customer-") === 0 || id.indexOf("product-") === 0) return "";
  return looksLikeCustNum(id) ? id : "";
}

function isCustomerish(obj: Record<string, unknown>): boolean {
  if (
    obj.nteCustomerId != null ||
    obj.nte_customer_id != null ||
    obj.customerId != null ||
    obj.customer_id != null ||
    obj.customerKey != null ||
    obj.customer_key != null ||
    obj.informCustomerId != null ||
    obj.inform_customer_id != null ||
    obj.cust != null ||
    obj.cust_num != null ||
    obj.custNum != null
  ) {
    return true;
  }
  if (obj.accountNumber != null && (obj.creditHold != null || obj.phone != null || obj.status != null)) {
    return true;
  }
  if (Array.isArray(obj.invoices) && (obj.balance != null || obj.invoiceCount != null || obj.invoice_count != null)) {
    return true;
  }
  return false;
}

/** Deal / quote titles live in `name` next to an account — do not treat as the customer. */
function isOpportunityOrQuote(obj: Record<string, unknown>): boolean {
  return (
    obj.stage != null ||
    obj.quoteNumber != null ||
    obj.quote_number != null ||
    obj.opportunityId != null ||
    obj.opportunity_id != null
  );
}

function isContactish(obj: Record<string, unknown>): boolean {
  return obj.firstName != null || obj.lastName != null || obj.contactName != null || obj.contact_name != null;
}

function isSalesmanIdentity(obj: Record<string, unknown>): boolean {
  if (isCustomerish(obj) || isContactish(obj) || isOpportunityOrQuote(obj) || isVendorish(obj)) return false;
  if (str(obj.kind) === "salesman") return true;
  if (obj.code != null && (obj.letter != null || obj.letterLabel != null || obj.letter_label != null || obj.salesman != null)) {
    return true;
  }
  return obj.salesman != null && obj.name != null;
}

function isVendorish(obj: Record<string, unknown>): boolean {
  if (isCustomerish(obj) || isContactish(obj) || isOpportunityOrQuote(obj)) return false;
  return obj.vendor != null && (obj.name != null || obj.letter != null || obj.vendor_num != null);
}

/** Product-line chooser / 360 identity. Not customers, vendors, or variance accounts. */
function isProductLineIdentity(obj: Record<string, unknown>): boolean {
  if (isCustomerish(obj) || isContactish(obj) || isVendorish(obj) || isOpportunityOrQuote(obj) || isSalesmanIdentity(obj)) {
    return false;
  }
  if (obj.productLine != null && obj.name != null && obj.cust == null && obj.salesman == null) return true;
  if (obj.skus != null && obj.customers != null && obj.letter != null && obj.name != null && obj.salesman == null) {
    return true;
  }
  if (obj.id != null && obj.name != null && obj.vendor == null && obj.salesman == null && obj.cust == null) {
    const keys = Object.keys(obj);
    return keys.length <= 3;
  }
  return false;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && typeof value[0] === "string";
}

function overlayStringList(value: unknown, overlayFn: (raw: string) => string): unknown {
  if (!isStringArray(value)) return value;
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const raw = str(value[i]);
    if (!raw || raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") out.push(raw);
    else out.push(overlayFn(raw));
  }
  return out;
}

function isTenantFilterCatalog(value: unknown): boolean {
  if (!Array.isArray(value) || !value.length) return false;
  const first = value[0];
  if (!first || typeof first !== "object") return false;
  const rec = first as Record<string, unknown>;
  return rec.value != null && rec.tenant != null && rec.label != null;
}

function overlayFilterCatalog(value: unknown, overlayFn: (raw: string) => string): unknown {
  if (isStringArray(value)) return overlayStringList(value, overlayFn);
  if (!isTenantFilterCatalog(value)) return value;
  if (!Array.isArray(value) || !value.length) return value;
  const first = value[0];
  if (!first || typeof first !== "object") return value;
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (!item || typeof item !== "object") {
      out.push(item);
      continue;
    }
    const rec = { ...(item as Record<string, unknown>) };
    const rawValue = str(rec.value);
    const sep = rawValue.indexOf(":") >= 0 ? rawValue.indexOf(":") : rawValue.indexOf("|");
    const code = sep > 0 ? rawValue.slice(sep + 1) : rawValue || str(rec.label);
    const overlaid = overlayFn(code);
    const tag = str(rec.tenant);
    if (typeof rec.label === "string" && rec.label.trim()) {
      rec.label = tag ? tag.toUpperCase() + " · " + overlaid : overlaid;
    }
    out.push(rec);
  }
  return out;
}

function overlayUniqueStringList(value: unknown, overlayFn: (raw: string) => string): unknown {
  if (!isStringArray(value)) return value;
  const out: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < value.length; i++) {
    const raw = str(value[i]);
    if (!raw || raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") {
      out.push(raw);
      continue;
    }
    const mapped = overlayFn(raw);
    const k = mapped.toLowerCase();
    if (seen[k]) continue;
    seen[k] = true;
    out.push(mapped);
  }
  return out;
}

function overlayLabeledIdentityList(value: unknown[], overlayFn: (raw: string) => string): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (item && typeof item === "object") {
      const rec = walkDemoOverlay(item) as Record<string, unknown>;
      const prior = item as Record<string, unknown>;
      if (typeof rec.label === "string" && rec.label.trim()) {
        rec.label = overlayFn(str(prior.id) || str(prior.vendor) || rec.label);
      }
      if (typeof rec.name === "string" && rec.name.trim()) {
        rec.name = overlayFn(str(prior.id) || str(prior.cust) || str(prior.vendor) || rec.name);
      }
      out.push(rec);
      continue;
    }
    if (typeof item === "string") {
      out.push(overlayFn(item));
      continue;
    }
    out.push(item);
  }
  return out;
}

/** Account / cust_num keys stay real in URLs (360, Invoice drill, Collections). */
function isAccountishQueryValue(value: string): boolean {
  const v = str(value);
  if (!v) return true;
  if (/^\d+$/.test(v)) return true;
  if (/^[A-Za-z]?\d+[A-Za-z]?$/.test(v)) return true;
  if (v.length <= 6 && !/\s/.test(v)) return true;
  return false;
}

function looksLikeQueryHref(value: string): boolean {
  const raw = str(value);
  if (!raw || raw.indexOf("?") < 0) return false;
  return raw.charAt(0) === "/" || raw.indexOf("http") === 0;
}

function overlayHrefIdentity(value: string): string {
  const raw = str(value);
  if (!raw) return raw;
  const qAt = raw.indexOf("?");
  if (qAt < 0) return raw;
  const path = raw.slice(0, qAt);
  const params = new URLSearchParams(raw.slice(qAt + 1));
  let changed = false;
  const customer = params.get("customer");
  if (customer && !isAccountishQueryValue(customer)) {
    params.set("customer", overlayCustomerFilterAlias(customer));
    changed = true;
  }
  const writer = params.get("writer");
  if (writer) {
    params.set("writer", overlaySalesmanName(writer));
    changed = true;
  }
  const buyer = params.get("buyer");
  if (buyer) {
    params.set("buyer", overlaySalesmanName(buyer));
    changed = true;
  }
  const productLine = params.get("productLine");
  if (productLine) {
    params.set(
      "productLine",
      productLine
        .split(",")
        .map(function (part) {
          return overlayProductLineAlias(part);
        })
        .filter(Boolean)
        .join(",")
    );
    changed = true;
  }
  const line = params.get("line");
  if (line) {
    params.set(
      "line",
      line
        .split(",")
        .map(function (part) {
          return overlayProductLineAlias(part);
        })
        .filter(Boolean)
        .join(",")
    );
    changed = true;
  }
  const priceGroup = params.get("priceGroup");
  if (priceGroup) {
    params.set(
      "priceGroup",
      priceGroup
        .split(",")
        .map(function (part) {
          return overlayProductLineAlias(part);
        })
        .filter(Boolean)
        .join(",")
    );
    changed = true;
  }
  const skuKeys = ["product", "prod", "sku"];
  for (let s = 0; s < skuKeys.length; s++) {
    const skuVal = params.get(skuKeys[s]);
    if (!skuVal) continue;
    params.set(
      skuKeys[s],
      skuVal
        .split(",")
        .map(function (part) {
          return overlaySku(part);
        })
        .filter(Boolean)
        .join(",")
    );
    changed = true;
  }
  const vendor = params.get("vendor");
  if (vendor && !looksLikeVendorCode(vendor)) {
    params.set("vendor", overlayVendorAlias(vendor));
    changed = true;
  }
  if (!changed) return raw;
  const qs = params.toString();
  return qs ? path + "?" + qs : path;
}

function overlayCatalogIdentityLists(rec: Record<string, unknown>): Record<string, unknown> {
  if (isStringArray(rec.customers) || isTenantFilterCatalog(rec.customers)) {
    rec.customers = overlayFilterCatalog(rec.customers, overlayCustomerFilterAlias) as typeof rec.customers;
  }
  if (isStringArray(rec.products)) rec.products = overlayStringList(rec.products, overlaySku) as string[];
  if (isStringArray(rec.skus)) rec.skus = overlayStringList(rec.skus, overlaySku) as string[];
  if (isStringArray(rec.writers) || isTenantFilterCatalog(rec.writers)) {
    rec.writers = overlayFilterCatalog(rec.writers, overlaySalesmanName) as typeof rec.writers;
  }
  if (isStringArray(rec.buyers)) rec.buyers = overlayStringList(rec.buyers, overlaySalesmanName) as string[];
  return rec;
}

function overlayVendorChartList(value: unknown[]): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (item && typeof item === "object") {
      const rec = walkDemoOverlay(item) as Record<string, unknown>;
      if (typeof rec.label === "string" && rec.label.trim()) {
        rec.label = overlayVendorName(str(rec.vendor) || rec.label);
      }
      if (typeof rec.name === "string" && rec.name.trim() && !isVendorish(item as Record<string, unknown>)) {
        rec.name = overlayVendorName(str(rec.vendor) || rec.name);
      }
      out.push(rec);
      continue;
    }
    if (typeof item === "string") {
      out.push(overlayVendorAlias(item));
      continue;
    }
    out.push(item);
  }
  return out;
}

function overlaySalesmanDriverList(value: unknown[]): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (item && typeof item === "object") {
      const prior = item as Record<string, unknown>;
      const rec = walkDemoOverlay(item) as Record<string, unknown>;
      const key = str(prior.code) || str(prior.salesman) || str(prior.id) || str(prior.name);
      if (typeof rec.name === "string" && rec.name.trim()) {
        rec.name = overlaySalesmanName(key || rec.name);
      }
      if (typeof rec.salesman === "string" && rec.salesman.trim()) {
        rec.salesman = overlaySalesmanName(str(prior.salesman) || key);
      }
      out.push(rec);
      continue;
    }
    if (typeof item === "string") {
      out.push(item);
      continue;
    }
    out.push(item);
  }
  return out;
}

function overlayProductLineList(value: unknown[]): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (typeof item === "string") {
      const raw = str(item);
      out.push(raw ? { value: overlayProductLineAlias(raw), label: overlayProductLinePickerLabel(raw) } : item);
      continue;
    }
    if (item && typeof item === "object") {
      const rec = walkDemoOverlay(item) as Record<string, unknown>;
      const prior = item as Record<string, unknown>;
      if (typeof rec.name === "string" && rec.name.trim()) {
        rec.name = overlayProductLinePickerLabel(str(prior.id) || str(prior.value) || str(prior.name));
      }
      if (typeof rec.label === "string" && rec.label.trim()) {
        rec.label = overlayProductLinePickerLabel(str(prior.value) || str(prior.id) || str(prior.label));
      }
      if (typeof rec.id === "string" && rec.id.trim()) {
        rec.id = overlayProductLineAlias(str(prior.id) || rec.id);
      }
      if (typeof rec.value === "string" && rec.value.trim()) {
        rec.value = overlayProductLineAlias(str(prior.value) || rec.value);
      }
      out.push(rec);
      continue;
    }
    out.push(item);
  }
  return out;
}

const CUSTOMER_NAME_KEYS: Record<string, true> = {
  customerName: true,
  customer_name: true,
  custName: true,
  cust_name: true,
  custNm: true,
  cust_nm: true,
  accountName: true,
  account_name: true,
  companyName: true,
  company_name: true,
  entityName: true,
};

const CONTACT_NAME_KEYS: Record<string, true> = {
  contactName: true,
  contact_name: true,
};

const SALESMAN_NAME_KEYS: Record<string, true> = {
  salesman: true,
  salesmanName: true,
  slmnName: true,
  slmn_name: true,
  slmnNameFull: true,
  slmn_name_full: true,
  slsmanName: true,
};

const PERSON_NAME_KEYS: Record<string, true> = {
  writer: true,
  writerName: true,
  writer_name: true,
  ord_entby: true,
  buyer: true,
  buyerName: true,
  buyer_name: true,
};

const SALESMAN_CODE_KEYS: Record<string, true> = {
  slsman: true,
  salesmanCode: true,
  salesman_code: true,
};

const SENDER_KEYS: Record<string, true> = {
  senderName: true,
  sender_name: true,
};

const TENANT_DISPLAY_KEYS: Record<string, true> = {
  displayLabel: true,
  tenantName: true,
  tenant_name: true,
  tenantLabel: true,
};

const PROSE_KEYS: Record<string, true> = {
  answer: true,
  summary: true,
  title: true,
  body: true,
  note: true,
  text: true,
  message: true,
  headline: true,
  opener: true,
  forecast: true,
  action: true,
  detail: true,
  why: true,
  subtitle: true,
  description: true,
  prodDesc: true,
  prod_desc: true,
  question: true,
  metric: true,
  prompt: true,
};

const EMAIL_KEYS: Record<string, true> = {
  email: true,
  email_address: true,
  emailAddress: true,
};

const PHONE_KEYS: Record<string, true> = {
  phone: true,
  phone_number: true,
  phone_no: true,
  phoneNumber: true,
  mobile: true,
};

const PRODUCT_LINE_KEYS: Record<string, true> = {
  productLine: true,
  product_line: true,
  prodLine: true,
  prod_line: true,
  priceGroup: true,
  price_group: true,
};

/** Filter / selection keys that must stay real (SQL / book-scope).
 *  Product-line codes are aliased separately; inbound invert maps them back.
 *  `salesmen` string arrays stay real; object arrays (Why-down drivers) overlay. */
const SKIP_KEYS: Record<string, true> = {
  selectedSalesman: true,
  allowedTabs: true,
  allowedProducts: true,
  productsByTenant: true,
  tabsByTenant: true,
  productsAt: true,
  allowedTenantIds: true,
  tenants: true,
  username: true,
  updatedBy: true,
  updated_by: true,
  assignedBy: true,
  actorUsername: true,
  emailSource: true,
  phoneSource: true,
  titleSource: true,
};

function predictionSubject(obj: Record<string, unknown>): Record<string, unknown> | null {
  const nested =
    obj.subject && typeof obj.subject === "object" && !Array.isArray(obj.subject)
      ? (obj.subject as Record<string, unknown>)
      : null;
  if (nested) return nested;
  const kind = str(obj.kind);
  if (kind === "customer" || kind === "account" || kind === "customer-line") return obj;
  return null;
}

function predictionCustomerId(obj: Record<string, unknown>): string {
  const subject = predictionSubject(obj);
  if (!subject) return "";
  const kind = str(subject.kind);
  const key = str(subject.key);
  if (kind === "customer-line") {
    const pipe = key.indexOf("|");
    return pipe >= 0 ? key.slice(0, pipe) : key;
  }
  if (kind === "customer" || kind === "account") return key;
  return "";
}

function isDateValue(value: unknown): boolean {
  if (value instanceof Date) return true;
  return Object.prototype.toString.call(value) === "[object Date]";
}

function isScorecardDriverRecord(obj: Record<string, unknown>): boolean {
  const kind = str(obj.kind);
  if (kind === "help" || kind === "hurt") return true;
  return obj.scoreLabel != null && (obj.detail != null || obj.contribution != null);
}

function overlaySubjectIdentityName(kind: string, key: string, name: string): string {
  const k = str(kind);
  const rawKey = str(key);
  const rawName = str(name);
  if (isAggregateSubjectKind(k) || isLedgerOrCompanyKey(rawName) || isLedgerOrCompanyKey(rawKey)) {
    return rawName || rawKey;
  }
  if (k === "help" || k === "hurt" || k === "metric" || k === "driver") return rawName || rawKey;
  if (k === "vendor") return overlayVendorName(rawKey || rawName);
  if (k === "contact") return overlayContactName(rawKey || rawName);
  if (k === "opportunity" || k === "quote") return overlayDealTitle(rawKey || rawName);
  if (k === "salesman") return overlaySalesmanName(rawKey || rawName);
  if (k === "customer-line") {
    const id = rawKey.split("|")[0];
    const disguised = overlayCustomerName(id || rawName);
    const sep = " · ";
    const at = rawName.indexOf(sep);
    return at >= 0 ? disguised + rawName.slice(at) : disguised;
  }
  if (k === "customer" || k === "account" || k === "prospect") {
    return overlayCustomerName(rawKey || rawName);
  }
  if (k) return demoAlias(k, rawKey || rawName);
  return overlayCustomerName(rawName);
}

function predictionAccountName(obj: Record<string, unknown>): string {
  const subject = predictionSubject(obj);
  if (!subject) return "";
  const kind = str(subject.kind);
  if (isAggregateSubjectKind(kind) || isLedgerOrCompanyKey(subject.name) || isLedgerOrCompanyKey(subject.key)) {
    return "";
  }
  const raw = str(subject.name);
  if (kind === "customer-line") {
    const sep = " · ";
    const at = raw.indexOf(sep);
    return at >= 0 ? raw.slice(0, at) : raw;
  }
  return raw;
}

function nestedIdentityName(obj: Record<string, unknown>): string {
  const identity = obj.identity;
  if (!identity || typeof identity !== "object" || Array.isArray(identity)) return "";
  const rec = identity as Record<string, unknown>;
  if (!isCustomerish(rec)) return "";
  const n = str(rec.accountName) || str(rec.customerName) || str(rec.name);
  if (n && n.length >= 3 && !looksLikeCustNum(n)) return n;
  return "";
}

function overlayRecord(
  obj: Record<string, unknown>,
  parentCustId?: string,
  parentAccountName?: string
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = Object.keys(obj);
  const predCustId = predictionCustomerId(obj);
  const predAccountName = predictionAccountName(obj);
  const custId = predCustId || customerStableId(obj) || str(parentCustId);
  const accountName =
    str(obj.accountName) ||
    str(obj.customerName) ||
    str(obj.companyName) ||
    predAccountName ||
    (isCustomerish(obj) && str(obj.name) && !looksLikeCustNum(obj.name) ? str(obj.name) : "") ||
    nestedIdentityName(obj) ||
    str(parentAccountName);
  const contactId = str(obj.id) || str(obj.contactId) || custId;
  const contactParts = isContactish(obj) ? overlayContactParts(contactId || "contact") : null;

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = obj[key];
    if (SKIP_KEYS[key]) {
      out[key] = value;
      continue;
    }
    if (isDateValue(value)) {
      out[key] = value;
      continue;
    }
    if (key === "selectedProductLine" && typeof value === "string" && value.trim()) {
      out[key] = overlayProductLineAlias(value);
      continue;
    }
    if (key === "selectedVendor" && typeof value === "string" && value.trim()) {
      out[key] = looksLikeVendorCode(value) ? value : overlayVendorAlias(value);
      continue;
    }
    if (key === "selectedCustomer" && typeof value === "string" && value.trim()) {
      out[key] = overlayCustomerFilterAlias(value);
      continue;
    }
    if (key === "selectedCustomerName" && typeof value === "string" && value.trim()) {
      out[key] = overlayCustomerName(str(obj.selectedCustomer) || str(obj.cust) || value);
      continue;
    }
    if (key === "selectedProductLines" && Array.isArray(value)) {
      const next: unknown[] = [];
      for (let s = 0; s < value.length; s++) {
        const item = value[s];
        next.push(typeof item === "string" ? overlayProductLineAlias(item) : item);
      }
      out[key] = next;
      continue;
    }
    if (key === "salesmen") {
      if (isStringArray(value)) {
        out[key] = value;
        continue;
      }
      if (Array.isArray(value)) {
        out[key] = overlaySalesmanDriverList(value);
        continue;
      }
    }
    if (key === "salesmanOptions" && Array.isArray(value)) {
      const opts: unknown[] = [];
      for (let s = 0; s < value.length; s++) {
        const item = value[s];
        if (item && typeof item === "object") {
          const rec = { ...(item as Record<string, unknown>) };
          const code = str(rec.value) || str(rec.id) || str(rec.code);
          if (typeof rec.label === "string" && rec.label.trim()) {
            rec.label = overlaySalesmanName(code || rec.label);
          }
          if (typeof rec.name === "string" && rec.name.trim()) {
            rec.name = overlaySalesmanName(code || rec.name);
          }
          opts.push(rec);
          continue;
        }
        opts.push(item);
      }
      out[key] = opts;
      continue;
    }
    if (key === "writers" && (isStringArray(value) || isTenantFilterCatalog(value))) {
      out[key] = overlayFilterCatalog(value, overlaySalesmanName);
      continue;
    }
    if (key === "buyers" && isStringArray(value)) {
      out[key] = overlayStringList(value, overlaySalesmanName);
      continue;
    }
    if (key === "catalogs" && value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = overlayCatalogIdentityLists(walkDemoOverlay(value, custId, accountName) as Record<string, unknown>);
      continue;
    }
    if ((key === "topCustomers" || key === "bottomCustomers") && Array.isArray(value)) {
      out[key] = overlayLabeledIdentityList(value, overlayCustomerName);
      continue;
    }
    if ((key === "ordersByWriter" || key === "linesByWriter") && Array.isArray(value)) {
      out[key] = overlayLabeledIdentityList(value, overlaySalesmanName);
      continue;
    }
    if (key === "rows" && Array.isArray(value) && str(obj.by) === "salesman") {
      out[key] = overlaySalesmanDriverList(value);
      continue;
    }
    if (key === "rows" && Array.isArray(value) && str(obj.by) === "customer") {
      const rows: unknown[] = [];
      for (let r = 0; r < value.length; r++) {
        const item = value[r];
        if (item && typeof item === "object") {
          const rec = walkDemoOverlay(item) as Record<string, unknown>;
          const prior = item as Record<string, unknown>;
          if (typeof rec.name === "string" && rec.name.trim()) {
            rec.name = overlayCustomerName(str(prior.id) || rec.name);
          }
          rows.push(rec);
          continue;
        }
        rows.push(item);
      }
      out[key] = rows;
      continue;
    }
    if ((key === "vendors" || key === "vendorOptions") && isStringArray(value)) {
      out[key] = overlayUniqueStringList(value, overlayVendorAlias);
      continue;
    }
    if (key === "customers" && isStringArray(value)) {
      out[key] = overlayUniqueStringList(value, overlayCustomerFilterAlias);
      continue;
    }
    if (key === "customers" && isTenantFilterCatalog(value)) {
      out[key] = overlayFilterCatalog(value, overlayCustomerFilterAlias);
      continue;
    }
    if ((key === "productLines" || key === "priceGroups") && Array.isArray(value)) {
      out[key] = overlayProductLineList(value);
      continue;
    }
    if (key === "topVendors" && Array.isArray(value)) {
      out[key] = overlayVendorChartList(value);
      continue;
    }
    if (EMAIL_KEYS[key] && typeof value === "string" && value.trim()) {
      if (str(obj.emailSource) === "override") {
        out[key] = value;
        continue;
      }
      out[key] = overlayEmail(contactId || custId || value);
      continue;
    }
    if (PHONE_KEYS[key] && typeof value === "string" && /\d/.test(value)) {
      if (str(obj.phoneSource) === "override") {
        out[key] = value;
        continue;
      }
      out[key] = overlayPhone(contactId || custId || value);
      continue;
    }
    if (PRODUCT_LINE_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = overlayProductLineAlias(value);
      continue;
    }
    if (
      (key === "vendorName" || key === "vendor_name" || key === "vendorNm") &&
      typeof value === "string" &&
      value.trim()
    ) {
      out[key] = overlayVendorName(str(obj.vendor) || str(obj.vendor_num) || value);
      continue;
    }
    if ((key === "shipToName" || key === "ship_to_name" || key === "shiptoName") && typeof value === "string" && value.trim()) {
      out[key] = overlayCustomerName(custId || value);
      continue;
    }
    if (key === "vendor" && typeof value === "string" && value.trim() && !isVendorish(obj)) {
      if (
        obj.openValue != null ||
        obj.total != null ||
        obj.totalValue != null ||
        obj.openCount != null ||
        obj.buyer != null ||
        obj.poNum != null ||
        obj.prod != null ||
        obj.lineExt != null ||
        obj.invoiceNum != null ||
        obj.oh != null ||
        obj.value != null ||
        obj.sales != null
      ) {
        out[key] = looksLikeVendorCode(value) ? value : overlayVendorAlias(value);
        continue;
      }
    }
    if (PERSON_NAME_KEYS[key] && typeof value === "string" && value.trim()) {
      const raw = str(value);
      if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") {
        out[key] = value;
        continue;
      }
      out[key] = overlaySalesmanName(raw);
      continue;
    }
    if (typeof value === "string" && looksLikeQueryHref(value)) {
      out[key] = overlayHrefIdentity(value);
      continue;
    }
    if (key === "id" && typeof value === "string" && value.indexOf("customer-") === 0) {
      out[key] = "customer-" + overlayCustomerName(value.slice("customer-".length));
      continue;
    }
    if (key === "id" && isProductLineIdentity(obj) && typeof value === "string" && value.trim()) {
      out[key] = overlayProductLineAlias(value);
      continue;
    }
    if (key === "title" && typeof value === "string" && value.trim() && str(obj.href).indexOf("customer=") >= 0) {
      const mentioned = overlayCustomerMentions(value, custId, accountName);
      if (mentioned !== value) {
        out[key] = mentioned;
      } else {
        out[key] = demoCustomerAlias(custId || value, { custNum: custId, name: value });
      }
      continue;
    }
    if (key === "reason" && typeof value === "string" && value.trim()) {
      const line =
        obj.topDownLine && typeof obj.topDownLine === "object"
          ? (obj.topDownLine as Record<string, unknown>)
          : null;
      const label = line ? str(line.label) : "";
      let next = overlayBrandText(value);
      if (label && next.indexOf(label) >= 0) {
        next = next.split(label).join(overlayProductLine(label));
      }
      out[key] = next;
      continue;
    }
    if (SENDER_KEYS[key] && typeof value === "string") {
      out[key] = value.trim() ? DEMO_COMPANY_NAME : value;
      continue;
    }
    if (TENANT_DISPLAY_KEYS[key] && typeof value === "string" && value.trim()) {
      const id = str(obj.id) || str(obj.tenantId) || str(obj.tenant_id);
      const active = obj.activeTenant === true || obj.isActive === true;
      out[key] = active || !id ? DEMO_COMPANY_NAME : overlaySisterCompany(id);
      continue;
    }
    if (CUSTOMER_NAME_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = demoCustomerAlias(custId || value, { custNum: custId, name: value });
      continue;
    }
    if ((key === "customer" || key === "company") && typeof value === "string" && value.trim()) {
      if (custId && custId !== value) {
        out[key] = overlayCustomerName(custId);
        continue;
      }
      if (
        isCustomerish(obj) ||
        obj.balance != null ||
        obj.invoiceNum != null ||
        obj.invoice_num != null ||
        obj.returnSales != null ||
        obj.openAmt != null ||
        obj.orderNum != null ||
        obj.writer != null ||
        obj.salesman != null ||
        obj.product != null
      ) {
        out[key] = overlayCustomerName(custId || value);
        continue;
      }
    }
    if (key === "drivers" && Array.isArray(value)) {
      const drivers: unknown[] = [];
      for (let d = 0; d < value.length; d++) {
        const item = value[d];
        if (typeof item === "string") {
          drivers.push(overlayCustomerMentions(item, custId, accountName));
          continue;
        }
        drivers.push(walkDemoOverlay(item, custId, accountName));
      }
      out[key] = drivers;
      continue;
    }
    if (REFERENCE_KEYS[key] && typeof value === "string") {
      out[key] = overlayReferenceText(value);
      continue;
    }
    if (PROSE_KEYS[key] && typeof value === "string" && value.trim()) {
      if (key === "title" && str(obj.titleSource) === "override") {
        out[key] = value;
        continue;
      }
      out[key] = overlayCustomerMentions(value, custId, accountName);
      continue;
    }
    if (CONTACT_NAME_KEYS[key] && typeof value === "string") {
      out[key] = contactParts ? contactParts.name : overlayContactName(contactId || value);
      continue;
    }
    if (key === "firstName" && contactParts) {
      out[key] = contactParts.firstName;
      continue;
    }
    if (key === "lastName" && contactParts) {
      out[key] = contactParts.lastName;
      continue;
    }
    if ((key === "slsmanCodes" || key === "slsman_codes") && Array.isArray(value)) {
      const mapped: unknown[] = [];
      for (let i = 0; i < value.length; i++) {
        mapped.push(typeof value[i] === "string" ? overlaySalesmanCode(value[i]) : walkDemoOverlay(value[i], custId, accountName));
      }
      out[key] = mapped;
      continue;
    }
    if ((key === "slsmanCodes" || key === "slsman_codes") && typeof value === "string" && value.trim()) {
      const parts = value.split(",");
      const mapped: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        const code = parts[i].trim();
        if (code) mapped.push(overlaySalesmanCode(code));
      }
      out[key] = mapped.join(",");
      continue;
    }
    if (SALESMAN_CODE_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = overlaySalesmanCode(value);
      continue;
    }
    if (SALESMAN_NAME_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = overlaySalesmanName(value);
      continue;
    }
    if (key === "code" && isSalesmanIdentity(obj) && typeof value === "string" && value.trim()) {
      out[key] = overlaySalesmanCode(value);
      continue;
    }
    if (key === "name" && typeof value === "string" && value.trim()) {
      const kind = str(obj.kind);
      if (isScorecardDriverRecord(obj)) {
        out[key] = value;
        continue;
      }
      if (isAggregateSubjectKind(kind) || isLedgerOrCompanyKey(value) || isLedgerOrCompanyKey(obj.key)) {
        out[key] = value;
        continue;
      }
      if (kind === "customer" || kind === "account") {
        out[key] = overlayCustomerName(str(obj.key) || custId || value);
        continue;
      }
      if (kind === "customer-line") {
        const id = str(obj.key).split("|")[0] || custId || value;
        const disguised = overlayCustomerName(id);
        const sep = " · ";
        const at = value.indexOf(sep);
        out[key] = at >= 0 ? disguised + value.slice(at) : disguised;
        continue;
      }
      if (kind && kind !== "prediction") {
        out[key] = overlaySubjectIdentityName(kind, str(obj.key) || custId, value);
        continue;
      }
      if (isContactish(obj) && contactParts) {
        out[key] = contactParts.name;
        continue;
      }
      if (isOpportunityOrQuote(obj)) {
        out[key] = overlayDealTitle(str(obj.id) || str(obj.opportunityId) || value);
        continue;
      }
      if (isVendorish(obj)) {
        const vendorKey = str(obj.vendor);
        out[key] = overlayVendorName(looksLikeVendorCode(vendorKey) ? value : vendorKey || value);
        continue;
      }
      if (isCustomerish(obj)) {
        out[key] = overlayCustomerName(custId || value);
        continue;
      }
      if (isSalesmanIdentity(obj)) {
        out[key] = overlaySalesmanName(str(obj.code) || value);
        continue;
      }
      if (isProductLineIdentity(obj)) {
        out[key] = overlayProductLine(str(obj.id) || str(obj.productLine) || value);
        continue;
      }
      if (obj.total != null && (obj.count != null || obj.invoiceCount != null || obj.invoice_count != null)) {
        out[key] = overlayCustomerName(custId || value);
        continue;
      }
    }
    if (key === "label" && typeof value === "string" && value.trim()) {
      if (obj.productLine != null || obj.sku != null || (obj.delta != null && (obj.ytd != null || obj.lytd != null))) {
        out[key] = overlayProductLine(value);
        continue;
      }
    }
    if ((key === "sku" || key === "prod") && typeof value === "string" && value.trim()) {
      out[key] = overlaySku(value);
      continue;
    }
    if (key === "product" && typeof value === "string" && value.trim()) {
      const rawProduct = str(value);
      if (rawProduct && rawProduct !== "bi" && rawProduct !== "crm" && rawProduct !== "collections") {
        out[key] = overlaySku(rawProduct);
        continue;
      }
    }
    out[key] = walkDemoOverlay(value, custId, accountName);
  }
  return out;
}

function walkDemoOverlay<T>(data: T, parentCustId?: string, parentAccountName?: string): T {
  if (data == null) return data;
  if (isDateValue(data)) return data;
  if (typeof data === "string") return overlayBrandText(data) as T;
  if (Array.isArray(data)) {
    const out: unknown[] = [];
    for (let i = 0; i < data.length; i++) out.push(walkDemoOverlay(data[i], parentCustId, parentAccountName));
    return out as T;
  }
  if (typeof data !== "object") return data;
  return overlayRecord(data as Record<string, unknown>, parentCustId, parentAccountName) as T;
}

/**
 * Walk a JSON payload and rewrite identity fields. Safe to call only when
 * Demo Mode is on. Filter option string arrays (`salesmen`) are left intact;
 * Why-down / variance salesman driver objects are overlaid.
 * Nested Brief / citation objects inherit the parent account id + raw name
 * so opener/text replace Inform names even when the child has no accountName.
 *
 * After the structured walk, a name-dictionary pass rewrites leftover sibling
 * free-text (Brief drivers/text, detail, why) using identities harvested from
 * subject/stamp/catalogs. Mentions of a stamped account keep overlayCustomerName(id).
 */
export function applyDemoOverlay<T>(
  data: T,
  parentCustId?: string,
  parentAccountName?: string,
  companyTag?: string | null
): T {
  const prevTag = overlayCompanyTag;
  overlayCompanyTag = companyTag == null ? null : String(companyTag);
  setOverlayVendorCompanyTag(overlayCompanyTag);
  setOverlayCustomerCompanyTag(overlayCompanyTag);
  try {
    const bindings = collectCustomerAliasBindings(data);
    if (parentCustId && parentAccountName) {
      collectCustomerAliasBindings({ cust: parentCustId, name: parentAccountName }, bindings);
    }
    return withCustomerAliasBindings(bindings, function () {
      const overlaid = walkDemoOverlay(data, parentCustId, parentAccountName);
      const compiled = compileIdentityReplace(collectIdentityDictionary(data));
      return applyIdentityDictionary(overlaid, compiled) as T;
    });
  } finally {
    overlayCompanyTag = prevTag;
  }
}
