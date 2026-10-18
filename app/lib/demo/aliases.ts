/**
 * Canonical Demo alias API.
 *
 * Stable fictional labels from FNV-1a over a normalized kind + key.
 * Overlay (`app/lib/demo/overlay.ts`) must call into this file rather than
 * re-implementing the hash or word banks. Coder 2 can add product-line codes
 * through the same generic `demoAlias` without forking customer/salesman/vendor.
 *
 * Exported API:
 * - `normalizeAliasKey(value)` — trim, lower-case, collapse whitespace
 * - `demoHash(key)` — FNV-1a 32-bit
 * - `demoAlias(kind, key, opts?)` — stable fake label for a kind/key
 * - `demoCustomerAlias(key, opts?)` — customer helper: cust_num and the real
 *   name map to the same alias when both are known
 * - `canonicalCustomerAliasKey(key, opts?)` — normalized identity used as the
 *   customer hash key (tenant + cust_num when available)
 * - `collectCustomerAliasBindings(data)` / `withCustomerAliasBindings(bindings, fn)`
 *   — harvest (cust_num, name) pairs from a payload so free-text uses the same alias
 * - `applyCustomerAliasMentions(text, opts?)` — replace bound real names in prose
 * - `isCustomerIdentityKind(kind)` — customer / account / customer-line only
 *   (cust_num binding; not the disguise gate)
 * - `isAggregateSubjectKind(kind)` — ledger, rollup, or /-set$/ : no identity disguise
 * - `isLedgerOrCompanyKey(value)` — skip ledger/company ids such as collections:open-ar
 * - `isDemoCompanyDisplayName` / `isDemoSalesmanDisplayName` — already-overlaid guards
 *
 * Tenant is optional. Default customer hashes stay `cust:` + cust_num so existing
 * Demo names (e.g. 0000189) do not churn. Pass `opts.tenant` to isolate when needed.
 * Bindings are stack-local to one overlay pass — never shared across tenants.
 */

export type DemoAliasKind = "customer" | "salesman" | "vendor" | "productLine" | string;

export type DemoAliasOpts = {
  tenant?: string | null;
  custNum?: string | null;
  name?: string | null;
  bindings?: CustomerAliasBindings | null;
};

export type CustomerAliasBindings = {
  nameToCust: Record<string, string>;
  /** Original-case names for prose replacement (same order as first seen). */
  rawNames: string[];
};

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

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** Trim, lower-case, collapse internal whitespace. Empty string when missing. */
export function normalizeAliasKey(value: unknown): string {
  return str(value).toLowerCase().replace(/\s+/g, " ");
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

/** True when the string is already a Demo Left+Right[+Suffix] company label. */
export function isDemoCompanyDisplayName(value: string): boolean {
  const parts = str(value).split(/\s+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return false;
  if (COMPANY_LEFT.indexOf(parts[0]) < 0) return false;
  if (COMPANY_RIGHT.indexOf(parts[1]) < 0) return false;
  if (parts.length === 3 && COMPANY_SUFFIX.indexOf(parts[2]) < 0) return false;
  return true;
}

/** True when the string is already a Demo First+Last salesman label. */
export function isDemoSalesmanDisplayName(value: string): boolean {
  const parts = str(value).split(/\s+/).filter(Boolean);
  if (parts.length !== 2) return false;
  return FIRST_NAMES.indexOf(parts[0]) >= 0 && LAST_NAMES.indexOf(parts[1]) >= 0;
}

export function looksLikeCustNum(value: unknown): boolean {
  const v = str(value);
  if (!v) return false;
  if (/^\d+$/.test(v)) return true;
  if (/^[A-Za-z]?\d+[A-Za-z]?$/.test(v)) return true;
  return false;
}

const CUSTOMER_IDENTITY_KINDS: Record<string, true> = {
  customer: true,
  account: true,
  "customer-line": true,
};

/** Only these prediction/subject kinds bind as customer identities (cust_num). Ledger/company are not. */
export function isCustomerIdentityKind(kind: unknown): boolean {
  return !!CUSTOMER_IDENTITY_KINDS[str(kind)];
}

/**
 * Aggregate / book subjects — never disguise. Everything else still gets an alias.
 * `vendor-set`, `po-set`, ledger Open AR, rollups.
 */
export function isAggregateSubjectKind(kind: unknown): boolean {
  const k = str(kind);
  if (!k) return false;
  return k === "ledger" || k === "rollup" || /-set$/.test(k);
}

/** Book/ledger ids such as `collections:open-ar` or `open-ar` — never hash as a customer. */
export function isLedgerOrCompanyKey(value: unknown): boolean {
  const v = str(value);
  if (!v) return false;
  if (/^(collections|ledger|company)[:/]/i.test(v)) return true;
  const n = normalizeAliasKey(v);
  return n === "open-ar" || n === "open ar";
}

function kindPrefix(kind: string): string {
  const k = normalizeAliasKey(kind) || "unknown";
  if (k === "customer") return "cust:";
  if (k === "salesman") return "sls:";
  if (k === "vendor") return "vendor:";
  if (k === "productline" || k === "product_line") return "pline:";
  return k + ":";
}

function renderCompanyLabel(h: number): string {
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  const suffix =
    COMPANY_SUFFIX[Math.floor(h / (COMPANY_LEFT.length * COMPANY_RIGHT.length)) % COMPANY_SUFFIX.length];
  return suffix ? left + " " + right + " " + suffix : left + " " + right;
}

function renderPersonLabel(h: number): string {
  const first = FIRST_NAMES[h % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(h / FIRST_NAMES.length) % LAST_NAMES.length];
  return first + " " + last;
}

function renderProductLineLabel(h: number): string {
  return PRODUCT_LINES[h % PRODUCT_LINES.length];
}

function hashSeed(kind: string, key: string, tenant?: string | null): string {
  const prefix = kindPrefix(kind);
  const tenantBit = tenant ? normalizeAliasKey(tenant) + ":" : "";
  return prefix + tenantBit + (normalizeAliasKey(key) || "unknown");
}

const bindingStack: CustomerAliasBindings[] = [];

export function emptyCustomerAliasBindings(): CustomerAliasBindings {
  return { nameToCust: {}, rawNames: [] };
}

export function withCustomerAliasBindings<T>(bindings: CustomerAliasBindings | null | undefined, fn: () => T): T {
  if (!bindings) return fn();
  bindingStack.push(bindings);
  try {
    return fn();
  } finally {
    bindingStack.pop();
  }
}

export function currentCustomerAliasBindings(): CustomerAliasBindings | null {
  return bindingStack.length ? bindingStack[bindingStack.length - 1] : null;
}

function rememberCustomerPair(out: CustomerAliasBindings, custNum: unknown, name: unknown) {
  const num = str(custNum);
  const nm = str(name);
  if (!num || !looksLikeCustNum(num)) return;
  if (!nm || looksLikeCustNum(nm) || nm.length < 3) return;
  if (isLedgerOrCompanyKey(num) || isLedgerOrCompanyKey(nm)) return;
  const nameKey = normalizeAliasKey(nm);
  const numKey = normalizeAliasKey(num);
  if (!nameKey || !numKey) return;
  if (isDemoCompanyDisplayName(nm)) return;
  const lower = nameKey;
  if (lower === "unknown" || lower === "all" || lower === "open ar") return;
  if (!out.nameToCust[nameKey]) {
    out.nameToCust[nameKey] = numKey;
    if (!out.rawNames) out.rawNames = [];
    out.rawNames.push(nm);
  }
}

const CUST_NUM_FIELDS = [
  "nteCustomerId",
  "nte_customer_id",
  "customerId",
  "customer_id",
  "customerKey",
  "customer_key",
  "informCustomerId",
  "inform_customer_id",
  "cust",
  "cust_num",
  "custNum",
  "accountCustNum",
  "account_cust_num",
  "accountNumber",
  "account_number",
  "selectedCustomer",
  "customer",
];

const CUST_NAME_FIELDS = [
  "accountName",
  "customerName",
  "companyName",
  "custNm",
  "cust_nm",
  "custName",
  "cust_name",
  "name",
  "label",
  "title",
];

function pickCustNumFromRecord(obj: Record<string, unknown>): string {
  for (let i = 0; i < CUST_NUM_FIELDS.length; i++) {
    const v = str(obj[CUST_NUM_FIELDS[i]]);
    if (v && looksLikeCustNum(v)) return v;
  }
  const id = str(obj.id);
  if (id.indexOf("customer-") === 0) {
    const rest = id.slice("customer-".length);
    if (looksLikeCustNum(rest)) return rest;
  }
  return "";
}

function pickNameFromRecord(obj: Record<string, unknown>): string {
  for (let i = 0; i < CUST_NAME_FIELDS.length; i++) {
    const v = str(obj[CUST_NAME_FIELDS[i]]);
    if (v && !looksLikeCustNum(v) && v.length >= 3 && !isLedgerOrCompanyKey(v)) return v;
  }
  const customer = str(obj.customer);
  if (customer && !looksLikeCustNum(customer) && customer.length >= 3 && !isLedgerOrCompanyKey(customer)) {
    return customer;
  }
  return "";
}

function recordIdentityKind(obj: Record<string, unknown>): string {
  const own = str(obj.kind);
  if (own) return own;
  const nested =
    obj.subject && typeof obj.subject === "object" && !Array.isArray(obj.subject)
      ? (obj.subject as Record<string, unknown>)
      : null;
  return nested ? str(nested.kind) : "";
}

/**
 * Walk a payload and map real customer names → cust_num so both hash to the
 * same alias. Does not touch dollars, dates, or NTE tables.
 */
export function collectCustomerAliasBindings(
  data: unknown,
  out: CustomerAliasBindings = emptyCustomerAliasBindings()
): CustomerAliasBindings {
  if (data == null) return out;
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) collectCustomerAliasBindings(data[i], out);
    return out;
  }
  if (typeof data !== "object") return out;
  const obj = data as Record<string, unknown>;
  const kind = recordIdentityKind(obj);
  const nested =
    obj.subject && typeof obj.subject === "object" && !Array.isArray(obj.subject)
      ? (obj.subject as Record<string, unknown>)
      : isCustomerIdentityKind(obj.kind)
        ? obj
        : null;
  if (nested && isCustomerIdentityKind(nested.kind)) {
    const key = str(nested.key);
    const nm = str(nested.name);
    if (str(nested.kind) === "customer-line") {
      const pipe = key.indexOf("|");
      const cust = pipe >= 0 ? key.slice(0, pipe) : key;
      const sep = " · ";
      const at = nm.indexOf(sep);
      rememberCustomerPair(out, cust, at >= 0 ? nm.slice(0, at) : nm);
    } else {
      rememberCustomerPair(out, key, nm);
    }
  }
  if (!kind || isCustomerIdentityKind(kind)) {
    const num = pickCustNumFromRecord(obj);
    const name = pickNameFromRecord(obj);
    if (num && name) rememberCustomerPair(out, num, name);
  }
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) collectCustomerAliasBindings(obj[keys[i]], out);
  return out;
}

export function bindCustomerAliasPair(
  bindings: CustomerAliasBindings,
  custNum: unknown,
  name: unknown
): CustomerAliasBindings {
  rememberCustomerPair(bindings, custNum, name);
  return bindings;
}

/**
 * Canonical hash key for a customer: prefer cust_num, then a bound real name,
 * then the raw key. Tenant is applied by `demoAlias` via `opts.tenant`.
 */
export function canonicalCustomerAliasKey(key: string, opts?: DemoAliasOpts | null): string {
  const fromOpt = opts && opts.custNum ? normalizeAliasKey(opts.custNum) : "";
  const raw = normalizeAliasKey(key);
  const nameOpt = opts && opts.name ? normalizeAliasKey(opts.name) : "";
  const bindings = (opts && opts.bindings) || currentCustomerAliasBindings();
  if (fromOpt && looksLikeCustNum(fromOpt)) return fromOpt;
  if (raw && looksLikeCustNum(raw)) return raw;
  if (bindings && raw && bindings.nameToCust[raw]) return bindings.nameToCust[raw];
  if (bindings && nameOpt && bindings.nameToCust[nameOpt]) return bindings.nameToCust[nameOpt];
  if (raw) return raw;
  if (nameOpt) return nameOpt;
  return "unknown";
}

function renderVendorLabel(h: number): string {
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  return left + " " + right;
}

function renderAlias(kind: string, h: number): string {
  const k = normalizeAliasKey(kind);
  if (k === "salesman") return renderPersonLabel(h);
  if (k === "productline" || k === "product_line") return renderProductLineLabel(h);
  if (k === "vendor" || k === "tenant") return renderVendorLabel(h);
  return renderCompanyLabel(h);
}

/**
 * Stable fake label from FNV over a normalized kind and key.
 * `kind` accepts the known identities plus any future string (e.g. product-line codes).
 */
export function demoAlias(kind: DemoAliasKind, key: string, opts?: DemoAliasOpts): string {
  const rawKey = str(key);
  const k = normalizeAliasKey(kind) || "unknown";
  if (k === "customer") {
    if (
      isLedgerOrCompanyKey(rawKey) ||
      isLedgerOrCompanyKey(opts && opts.custNum) ||
      isLedgerOrCompanyKey(opts && opts.name)
    ) {
      return rawKey || str(opts && opts.name);
    }
    if (rawKey && isDemoCompanyDisplayName(rawKey)) return rawKey;
    const canonical = canonicalCustomerAliasKey(rawKey || str(opts && opts.custNum) || str(opts && opts.name), opts);
    return renderCompanyLabel(demoHash(hashSeed("customer", canonical, opts && opts.tenant)));
  }
  if (rawKey && (k === "vendor" || k === "customer") && isDemoCompanyDisplayName(rawKey)) return rawKey;
  if (rawKey && k === "salesman" && isDemoSalesmanDisplayName(rawKey)) return rawKey;
  const seed = hashSeed(kind, rawKey, opts && opts.tenant);
  return renderAlias(kind, demoHash(seed));
}

/**
 * Customer helper: `cust_num` and the real warehouse name map to one alias
 * when `opts.custNum` is set, or when the name is bound in the active overlay pass.
 */
export function demoCustomerAlias(key: string, opts?: DemoAliasOpts): string {
  const raw = str(key);
  if (isLedgerOrCompanyKey(raw) || isLedgerOrCompanyKey(opts && opts.custNum) || isLedgerOrCompanyKey(opts && opts.name)) {
    return raw || str(opts && opts.name);
  }
  if (raw && isDemoCompanyDisplayName(raw)) return raw;
  const num = opts && opts.custNum ? str(opts.custNum) : looksLikeCustNum(raw) ? raw : "";
  const name = opts && opts.name ? str(opts.name) : !looksLikeCustNum(raw) ? raw : "";
  return demoAlias("customer", num || name || raw || "unknown", {
    tenant: opts && opts.tenant,
    custNum: num || undefined,
    name: name || undefined,
    bindings: opts && opts.bindings,
  });
}

/**
 * Rewrite free-text mentions of a real customer name to the canonical alias
 * (cust_num hash when the name is bound). Longest match first.
 */
export function applyCustomerAliasMentions(
  text: string,
  opts?: DemoAliasOpts & { accountName?: string | null }
): string {
  let next = String(text == null ? "" : text);
  if (!next) return next;
  const replacements: Array<{ raw: string; fake: string }> = [];
  const account = str(opts && opts.accountName);
  const custId = str(opts && opts.custNum);
  if (account && account.length >= 3 && !looksLikeCustNum(account) && !isLedgerOrCompanyKey(account) && !isLedgerOrCompanyKey(custId)) {
    replacements.push({
      raw: account,
      fake: demoCustomerAlias(custId || account, {
        tenant: opts && opts.tenant,
        custNum: custId || undefined,
        name: account,
        bindings: opts && opts.bindings,
      }),
    });
  }
  const bindings = (opts && opts.bindings) || currentCustomerAliasBindings();
  if (bindings) {
    const raws = bindings.rawNames || [];
    for (let i = 0; i < raws.length; i++) {
      const raw = str(raws[i]);
      if (!raw || raw.length < 3) continue;
      const num = bindings.nameToCust[normalizeAliasKey(raw)];
      replacements.push({
        raw: raw,
        fake: demoCustomerAlias(num || raw, {
          tenant: opts && opts.tenant,
          custNum: num || undefined,
          name: raw,
          bindings: bindings,
        }),
      });
    }
  }
  replacements.sort(function (a, b) {
    return b.raw.length - a.raw.length;
  });
  const seen: Record<string, true> = {};
  for (let i = 0; i < replacements.length; i++) {
    const raw = replacements[i].raw;
    if (seen[raw]) continue;
    seen[raw] = true;
    if (replacements[i].fake && replacements[i].fake !== raw && next.indexOf(raw) >= 0) {
      next = next.split(raw).join(replacements[i].fake);
    }
  }
  return next;
}

/** Left+Right sister company (no suffix) — same seed as the old overlay helper. */
export function demoSisterCompanyName(tenantId: string): string {
  const id = str(tenantId);
  if (!id) return "";
  const h = demoHash("tenant:" + normalizeAliasKey(id));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  return left + " " + right;
}

export function demoContactParts(stableId: string): { firstName: string; lastName: string; name: string } {
  const h = demoHash("contact:" + (normalizeAliasKey(stableId) || "unknown"));
  const firstName = FIRST_NAMES[h % FIRST_NAMES.length];
  const lastName = LAST_NAMES[Math.floor(h / FIRST_NAMES.length) % LAST_NAMES.length];
  return { firstName: firstName, lastName: lastName, name: firstName + " " + lastName };
}

const DEAL_KINDS = ["refresh", "upgrade", "stocking", "project", "rollout", "package"];

export function demoDealTitle(stableId: string): string {
  const h = demoHash("deal:" + (normalizeAliasKey(stableId) || "deal"));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const kind = DEAL_KINDS[Math.floor(h / COMPANY_LEFT.length) % DEAL_KINDS.length];
  return left + " " + kind;
}
