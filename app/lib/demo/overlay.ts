import { isForcedDemoUser } from "./forceFlag";
import { overlayProductLineAlias } from "./productLineAlias";

/**
 * Demo Mode overlay (Master toggle or forced customer-demo login).
 *
 * Real Y&B / NTE warehouse rows stay untouched. This mapper rewrites
 * identity/branding strings for display (company, customers, contacts,
 * salesmen, vendors, product lines). Dollars, dates, invoice numbers, account
 * numbers, and book-scope keys (cust_num, slsman used in SQL) stay real.
 *
 * Mapping: stable key (real id / code / original string) → FNV-1a → word banks.
 * Same real id always yields the same fictional name. No second database.
 */

export const DEMO_COMPANY_NAME = "Mike's Supply House";
export const DEMO_COMPANY_SHORT = "MSH";

const COMPANY_LEFT = [
  "Alder",
  "Beacon",
  "Cedar",
  "Dover",
  "Elm",
  "Flint",
  "Grove",
  "Harbor",
  "Ivory",
  "Juniper",
  "Keel",
  "Lumen",
  "Maple",
  "Oak",
  "Pine",
  "Quarry",
  "Ridge",
  "Stone",
  "Timber",
  "Umber",
  "Vale",
  "Willow",
  "York",
];

const COMPANY_RIGHT = [
  "Electric",
  "Supply",
  "Lighting",
  "Hardware",
  "Wholesale",
  "Parts",
  "Tools",
  "Fixtures",
  "Metals",
  "Industrial",
  "Trade",
  "Works",
];

const COMPANY_SUFFIX = ["Co", "LLC", "Group", "Inc", "Partners", ""];

const FIRST_NAMES = [
  "Avery",
  "Blake",
  "Cameron",
  "Drew",
  "Eden",
  "Finley",
  "Gray",
  "Harper",
  "Indigo",
  "Jordan",
  "Kai",
  "Logan",
  "Morgan",
  "Noah",
  "Parker",
  "Quinn",
  "Reese",
  "Sage",
  "Taylor",
  "Winter",
];

const LAST_NAMES = [
  "Alden",
  "Brooks",
  "Carter",
  "Dalton",
  "Ellis",
  "Foster",
  "Hayes",
  "Iverson",
  "Lang",
  "Mercer",
  "Nolan",
  "Porter",
  "Reed",
  "Sloane",
  "Trent",
  "Walsh",
];

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function normKey(value: unknown): string {
  return str(value).toLowerCase();
}

/** FNV-1a 32-bit — stable across runtimes, no crypto dependency. */
export function demoHash(key: string): number {
  let h = 2166136261;
  const raw = String(key || "");
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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
  const h = demoHash("tenant:" + normKey(id));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  return left + " " + right;
}

/** True when the string is already a Demo Left+Right[+Suffix] company label. */
export function isDemoCompanyDisplayName(value: string): boolean {
  const parts = str(value).split(/\s+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return false;
  if (COMPANY_LEFT.indexOf(parts[0]) < 0) return false;
  if (COMPANY_RIGHT.indexOf(parts[1]) < 0) return false;
  if (parts.length === 3 && COMPANY_SUFFIX.indexOf(parts[2]) < 0) return false;
  return true;
}

export function overlayCustomerName(stableId: string): string {
  const id = str(stableId);
  if (isDemoCompanyDisplayName(id)) return id;
  const h = demoHash("cust:" + normKey(id || "unknown"));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  const suffix = COMPANY_SUFFIX[Math.floor(h / (COMPANY_LEFT.length * COMPANY_RIGHT.length)) % COMPANY_SUFFIX.length];
  return suffix ? left + " " + right + " " + suffix : left + " " + right;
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
  const h = demoHash("contact:" + normKey(str(stableId) || "unknown"));
  const firstName = FIRST_NAMES[h % FIRST_NAMES.length];
  const lastName = LAST_NAMES[Math.floor(h / FIRST_NAMES.length) % LAST_NAMES.length];
  return { firstName: firstName, lastName: lastName, name: firstName + " " + lastName };
}

export function overlayContactName(stableId: string): string {
  return overlayContactParts(stableId).name;
}

export function overlaySalesmanName(codeOrName: string): string {
  const key = str(codeOrName);
  if (!key || key.toLowerCase() === "unknown" || key.toLowerCase() === "all") return key;
  if (isDemoSalesmanDisplayName(key)) return key;
  const h = demoHash("sls:" + normKey(key));
  const first = FIRST_NAMES[h % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(h / FIRST_NAMES.length) % LAST_NAMES.length];
  return first + " " + last;
}

/** True when the string is already a Demo First+Last salesman label. */
export function isDemoSalesmanDisplayName(value: string): boolean {
  const parts = str(value).split(/\s+/).filter(Boolean);
  if (parts.length !== 2) return false;
  return FIRST_NAMES.indexOf(parts[0]) >= 0 && LAST_NAMES.indexOf(parts[1]) >= 0;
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

export function resolveInformCustomer(query: string, candidates?: string[] | null): string {
  return resolveMappedName(query, candidates, overlayCustomerName);
}

/** Writers and buyers are people names — same First Last mapper as salesmen. */
export function resolveInformWriter(query: string, candidates?: string[] | null): string {
  return resolveMappedName(query, candidates, overlaySalesmanName);
}

export function resolveInformBuyer(query: string, candidates?: string[] | null): string {
  return resolveMappedName(query, candidates, overlaySalesmanName);
}

export function resolveInformVendor(query: string, candidates?: string[] | null): string {
  return resolveMappedName(query, candidates, overlayVendorName);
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

const PRODUCT_LINES = [
  "ALDER",
  "BEACON",
  "CEDAR",
  "FLINT",
  "GROVE",
  "IVORY",
  "KEEL",
  "LUMEN",
  "RIDGE",
  "VALE",
  "WILLOW",
  "UMBER",
];

const DEAL_KINDS = ["refresh", "upgrade", "stocking", "project", "rollout", "package"];

export function overlayVendorName(stableId: string): string {
  const id = str(stableId);
  if (!id || id.toLowerCase() === "all" || id.toLowerCase() === "unknown") return id;
  if (isDemoCompanyDisplayName(id)) return id;
  const h = demoHash("vendor:" + normKey(id));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  return left + " " + right;
}

export function overlayProductLine(stableId: string): string {
  const id = str(stableId);
  if (!id || id.toLowerCase() === "all" || id.toLowerCase() === "unknown") return id;
  const h = demoHash("pline:" + normKey(id));
  return PRODUCT_LINES[h % PRODUCT_LINES.length];
}

/** Display-only SKU. Filter/href keys stay real at the call site. */
export function overlaySku(sku: string): string {
  const raw = str(sku);
  if (!raw) return raw;
  const h = demoHash("sku:" + normKey(raw));
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const prefix =
    letters[h % letters.length] +
    letters[Math.floor(h / letters.length) % letters.length] +
    letters[Math.floor(h / (letters.length * letters.length)) % letters.length];
  const digits = raw.match(/(\d{2,})[A-Za-z0-9]*$/);
  return prefix + "-" + (digits ? digits[1] : String(100 + (h % 900)));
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
  const h = demoHash("deal:" + normKey(str(stableId) || "deal"));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const kind = DEAL_KINDS[Math.floor(h / COMPANY_LEFT.length) % DEAL_KINDS.length];
  return left + " " + kind;
}

/** Filter dropdown labels. Values stay real so SQL / URL params still match. */
export function overlayFilterOption(title: string, value: string): string {
  const raw = str(value);
  if (!raw || raw.toLowerCase() === "all") return raw;
  const t = String(title || "").toLowerCase();
  if (t.indexOf("vendor") >= 0) return overlayVendorName(raw);
  if (t.indexOf("product line") >= 0 || t.indexOf("price group") >= 0) return overlayProductLine(raw);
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
  let next = overlayBrandText(text);
  const account = str(accountName);
  if (account && account.length >= 3 && next.indexOf(account) >= 0) {
    next = next.split(account).join(overlayCustomerName(custId || account));
  }
  return next;
}

type IdentityDictEntry = { raw: string; fake: string };

function rememberIdentityName(out: IdentityDictEntry[], raw: unknown, fake: string) {
  const name = str(raw);
  if (name.length < 4) return;
  if (/^\d+$/.test(name)) return;
  const lower = name.toLowerCase();
  if (lower === "unknown" || lower === "all" || lower === "open ar") return;
  if (isDemoCompanyDisplayName(name) || isDemoSalesmanDisplayName(name)) return;
  const mapped = str(fake);
  if (!mapped || mapped === name) return;
  for (let i = 0; i < out.length; i++) {
    if (out[i].raw === name) {
      if (out[i].fake === overlayCustomerName(name) && mapped !== out[i].fake) out[i].fake = mapped;
      return;
    }
  }
  out.push({ raw: name, fake: mapped });
}

function rememberCustomerName(out: IdentityDictEntry[], raw: unknown, stableId?: string) {
  const name = str(raw);
  rememberIdentityName(out, name, overlayCustomerName(str(stableId) || name));
}

/**
 * Harvest structured identities (subject, stamp, catalogs, rows) so leftover
 * sibling free-text can use the same mapping. Compatible with Brief items that
 * stamp nteCustomerId + accountName: mentions keep overlayCustomerName(id).
 */
function collectIdentityDictionary(data: unknown, out: IdentityDictEntry[] = []): IdentityDictEntry[] {
  if (data == null) return out;
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) collectIdentityDictionary(data[i], out);
    return out;
  }
  if (typeof data !== "object") return out;
  const obj = data as Record<string, unknown>;
  const id = predictionCustomerId(obj) || customerStableId(obj);
  const stamped = str(obj.accountName) || str(obj.customerName) || str(obj.companyName);
  if (stamped) rememberCustomerName(out, stamped, id);
  const subj = predictionSubject(obj);
  if (subj) {
    const kind = str(subj.kind);
    if (kind === "customer" || kind === "account" || kind === "customer-line") {
      rememberCustomerName(out, predictionAccountName(obj), predictionCustomerId(obj));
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
  return out;
}

const DICT_SKIP_APPLY: Record<string, true> = {
  selectedSalesman: true,
  selectedCustomer: true,
  selectedVendor: true,
  selectedProductLine: true,
  selectedProductLines: true,
  allowedTabs: true,
  allowedProducts: true,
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

function replaceIdentityNames(text: string, dict: IdentityDictEntry[]): string {
  let next = text;
  for (let i = 0; i < dict.length; i++) {
    if (next.indexOf(dict[i].raw) >= 0) next = next.split(dict[i].raw).join(dict[i].fake);
  }
  return next;
}

function applyIdentityDictionary(data: unknown, dict: IdentityDictEntry[]): unknown {
  if (!dict.length || data == null) return data;
  if (typeof data === "string") return replaceIdentityNames(data, dict);
  if (Array.isArray(data)) {
    const out: unknown[] = [];
    for (let i = 0; i < data.length; i++) out.push(applyIdentityDictionary(data[i], dict));
    return out;
  }
  if (typeof data !== "object") return data;
  const obj = data as Record<string, unknown>;
  const keys = Object.keys(obj);
  const out: Record<string, unknown> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = obj[key];
    if (DICT_SKIP_APPLY[key] || SKIP_KEYS[key]) {
      out[key] = value;
      continue;
    }
    if ((key === "customers" || key === "salesmen" || key === "vendors") && isStringArray(value)) {
      out[key] = value;
      continue;
    }
    out[key] = applyIdentityDictionary(value, dict);
  }
  return out;
}

function customerStableId(obj: Record<string, unknown>): string {
  return (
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
    str(obj.accountCustNum) ||
    str(obj.account_cust_num) ||
    str(obj.accountId) ||
    str(obj.accountNumber) ||
    str(obj.account_number) ||
    (str(obj.id).indexOf("customer-") === 0 || str(obj.id).indexOf("product-") === 0 ? "" : str(obj.id))
  );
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
    params.set("customer", overlayCustomerName(customer));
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
  if (!changed) return raw;
  const qs = params.toString();
  return qs ? path + "?" + qs : path;
}

function overlayCatalogIdentityLists(rec: Record<string, unknown>): Record<string, unknown> {
  if (isStringArray(rec.customers)) rec.customers = overlayStringList(rec.customers, overlayCustomerName) as string[];
  if (isStringArray(rec.writers)) rec.writers = overlayStringList(rec.writers, overlaySalesmanName) as string[];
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
      out.push(overlayVendorName(item));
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
      out.push(raw ? { value: overlayProductLineAlias(raw), label: overlayProductLine(raw) } : item);
      continue;
    }
    if (item && typeof item === "object") {
      const rec = walkDemoOverlay(item) as Record<string, unknown>;
      const prior = item as Record<string, unknown>;
      if (typeof rec.name === "string" && rec.name.trim() && rec.name === str(prior.name)) {
        rec.name = overlayProductLine(str(prior.id) || rec.name);
      }
      if (typeof rec.label === "string" && rec.label.trim() && rec.value != null && rec.label === str(prior.label)) {
        rec.label = overlayProductLine(str(prior.value) || rec.label);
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
  selectedCustomer: true,
  selectedVendor: true,
  allowedTabs: true,
  allowedProducts: true,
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

function predictionAccountName(obj: Record<string, unknown>): string {
  const subject = predictionSubject(obj);
  if (!subject) return "";
  const raw = str(subject.name);
  if (str(subject.kind) === "customer-line") {
    const sep = " · ";
    const at = raw.indexOf(sep);
    return at >= 0 ? raw.slice(0, at) : raw;
  }
  return raw;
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
    if (key === "selectedProductLine" && typeof value === "string" && value.trim()) {
      out[key] = overlayProductLineAlias(value);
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
    if (key === "writers" && isStringArray(value)) {
      out[key] = overlayStringList(value, overlaySalesmanName);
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
    if (key === "vendors" && isStringArray(value)) {
      out[key] = value;
      continue;
    }
    if (key === "customers" && isStringArray(value)) {
      if (obj.writers != null || obj.warehouses != null || obj.shipvias != null || obj.products != null) {
        out[key] = overlayStringList(value, overlayCustomerName);
        continue;
      }
      out[key] = value;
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
        out[key] = overlayVendorName(value);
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
      out[key] = overlayCustomerName(value);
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
      out[key] = overlayCustomerName(custId || value);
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
      if (isContactish(obj) && contactParts) {
        out[key] = contactParts.name;
        continue;
      }
      if (isOpportunityOrQuote(obj)) {
        out[key] = overlayDealTitle(str(obj.id) || str(obj.opportunityId) || value);
        continue;
      }
      if (isVendorish(obj)) {
        out[key] = overlayVendorName(str(obj.vendor) || value);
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
    if (key === "sku" && typeof value === "string" && value.trim()) {
      if (str(obj.product) || (str(obj.key) && str(obj.key) !== value)) {
        out[key] = overlaySku(value);
        continue;
      }
    }
    out[key] = walkDemoOverlay(value, custId, accountName);
  }
  return out;
}

function walkDemoOverlay<T>(data: T, parentCustId?: string, parentAccountName?: string): T {
  if (data == null) return data;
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
export function applyDemoOverlay<T>(data: T, parentCustId?: string, parentAccountName?: string): T {
  const overlaid = walkDemoOverlay(data, parentCustId, parentAccountName);
  const dict = collectIdentityDictionary(data);
  dict.sort(function (a, b) {
    return b.raw.length - a.raw.length;
  });
  return applyIdentityDictionary(overlaid, dict) as T;
}
