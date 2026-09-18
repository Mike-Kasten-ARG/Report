/**
 * Master-only Demo Mode overlay.
 *
 * Real Y&B / NTE warehouse rows stay untouched. This mapper rewrites
 * identity/branding strings for display (company, customers, contacts,
 * salesmen, vendors, product lines, SKU prefixes, emails, phones).
 * Dollars, dates, invoice numbers, account numbers, and book-scope
 * keys (cust_num, slsman used in SQL) stay real.
 *
 * Mapping: stable key (real id / code / original string) → FNV-1a → word banks.
 * Same real id always yields the same fictional name. No second database.
 */

export const DEMO_COMPANY_NAME = "Mike's Supply House";
export const DEMO_COMPANY_SHORT = "MSH";
export const DEMO_EMAIL_DOMAIN = "mikessupply.example";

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

const VENDOR_LEFT = [
  "Apex",
  "Bright",
  "Canyon",
  "Delta",
  "Ember",
  "Forge",
  "Glade",
  "Horizon",
  "Isle",
  "Jasper",
  "Knoll",
  "Ledger",
  "Meadow",
  "North",
  "Orchard",
  "Pebble",
  "Quill",
  "Ridge",
  "Summit",
  "Thorn",
];

const VENDOR_RIGHT = ["Components", "Devices", "Materials", "Systems", "Goods", "Source", "Works", "Supply"];

const LINE_WORDS = [
  "Arc",
  "Bolt",
  "Circuit",
  "Delta",
  "Ember",
  "Flux",
  "Grid",
  "Halo",
  "Ion",
  "Joule",
  "Kite",
  "Node",
  "Orbit",
  "Pulse",
  "Quartz",
  "Relay",
  "Spark",
  "Torque",
  "Volt",
  "Watt",
];

const LINE_SUFFIX = ["Line", "Series", "Brand", "Pack", "Core", "Pro"];

const SKU_PREFIXES = ["ARC", "BLT", "CRX", "DLT", "EBR", "FLX", "GRD", "HLO", "ION", "JLE", "KTE", "NDX", "ORB", "PLS"];

/** Multi-word brands that leak into titles / softness / notes. Longest first. */
const BRAND_PHRASES = [
  "YOUNG & BROS",
  "Y&B LIGHTING",
  "THOMAS & BETTS",
  "CROUSE-HINDS",
  "CROUSE HINDS",
  "ANY BREAKERS",
  "NET POWER",
  "SQUARE D",
  "Y B LIGHTING",
];

const BRAND_WORDS = [
  "EATON",
  "LITTELFUSE",
  "LITTLEFUSE",
  "MCAL",
  "APELIO",
  "ININSU",
  "ACUITY",
  "LITHONIA",
  "AMAZON",
  "HUBBELL",
  "LEVITON",
  "SCHNEIDER",
  "SIEMENS",
  "PHILIPS",
  "COOPER",
  "SOUTHWIRE",
  "PANDUIT",
  "YBLIGHTING",
  "LITELEFUSE",
];

const KEEP_SKU_PREFIX: Record<string, true> = {
  inv: true,
  po: true,
  so: true,
  qt: true,
  quo: true,
  ord: true,
  ar: true,
  ap: true,
  crm: true,
  ytd: true,
  mtd: true,
};

const FILTER_STRING_ARRAY_KEYS: Record<string, true> = {
  customers: true,
  vendors: true,
  productLines: true,
  priceGroups: true,
  products: true,
  lines: true,
};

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
  user: { isMaster?: boolean; is_master?: boolean; demoMode?: boolean } | null | undefined
): boolean {
  if (!user) return false;
  const master = !!(user.isMaster || user.is_master);
  return master && !!user.demoMode;
}

export function overlayTenantLabel(demoMode: boolean, fallback?: string | null): string {
  if (demoMode) return DEMO_COMPANY_NAME;
  return str(fallback);
}

export function overlaySisterCompany(tenantId: string): string {
  const id = str(tenantId);
  if (!id) return DEMO_COMPANY_NAME;
  const h = demoHash("tenant:" + normKey(id));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  return left + " " + right;
}

export function overlayCustomerName(stableId: string): string {
  const id = str(stableId);
  const h = demoHash("cust:" + normKey(id || "unknown"));
  const left = COMPANY_LEFT[h % COMPANY_LEFT.length];
  const right = COMPANY_RIGHT[Math.floor(h / COMPANY_LEFT.length) % COMPANY_RIGHT.length];
  const suffix = COMPANY_SUFFIX[Math.floor(h / (COMPANY_LEFT.length * COMPANY_RIGHT.length)) % COMPANY_SUFFIX.length];
  return suffix ? left + " " + right + " " + suffix : left + " " + right;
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
  const h = demoHash("sls:" + normKey(key));
  const first = FIRST_NAMES[h % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(h / FIRST_NAMES.length) % LAST_NAMES.length];
  return first + " " + last;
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

export function overlayVendorName(stableId: string): string {
  const key = str(stableId);
  if (!key || key.toLowerCase() === "unknown" || key.toLowerCase() === "all") return key;
  const h = demoHash("vendor:" + normKey(key));
  const left = VENDOR_LEFT[h % VENDOR_LEFT.length];
  const right = VENDOR_RIGHT[Math.floor(h / VENDOR_LEFT.length) % VENDOR_RIGHT.length];
  return left + " " + right;
}

export function overlayProductLine(stableId: string): string {
  const key = str(stableId);
  if (!key || key.toLowerCase() === "unknown" || key.toLowerCase() === "all") return key;
  const h = demoHash("line:" + normKey(key));
  const word = LINE_WORDS[h % LINE_WORDS.length];
  const suffix = LINE_SUFFIX[Math.floor(h / LINE_WORDS.length) % LINE_SUFFIX.length];
  return word + " " + suffix;
}

export function overlaySkuPrefix(prefix: string): string {
  const key = str(prefix);
  if (!key || KEEP_SKU_PREFIX[key.toLowerCase()]) return key;
  const h = demoHash("skupre:" + normKey(key));
  return SKU_PREFIXES[h % SKU_PREFIXES.length];
}

export function overlaySku(sku: string): string {
  const raw = str(sku);
  if (!raw || raw.toLowerCase() === "unknown") return raw;
  const m = raw.match(/^([A-Za-z]{2,8})([-_])(.+)$/);
  if (m) {
    if (KEEP_SKU_PREFIX[m[1].toLowerCase()]) return raw;
    return overlaySkuPrefix(m[1]) + m[2] + m[3];
  }
  if (/^[A-Za-z]{3,12}$/.test(raw)) return overlayProductLine(raw);
  return raw;
}

export function overlayEmail(stableId: string): string {
  const parts = overlayContactParts(str(stableId) || "contact");
  return parts.firstName.toLowerCase() + "." + parts.lastName.toLowerCase() + "@" + DEMO_EMAIL_DOMAIN;
}

export function overlayPhone(stableId: string): string {
  const h = demoHash("phone:" + normKey(str(stableId) || "unknown"));
  const rest = String(1000 + (h % 9000));
  return "(555) 010-" + rest;
}

export function filterOptionKind(title: string): "vendor" | "productLine" | "sku" | "" {
  const t = String(title || "").toLowerCase();
  if (t.indexOf("vendor") >= 0) return "vendor";
  if (t.indexOf("product line") >= 0 || t === "line" || t === "lines") return "productLine";
  if (t === "sku" || t.indexOf("catalog") >= 0) return "sku";
  return "";
}

export function overlayFilterOption(kind: "vendor" | "productLine" | "sku" | "", value: string): string {
  const raw = str(value);
  if (!raw || raw.toLowerCase() === "all") return value;
  if (kind === "vendor") return overlayVendorName(raw);
  if (kind === "productLine") return overlayProductLine(raw);
  if (kind === "sku") return overlaySku(raw);
  return value;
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Hide tenant / vendor / product-line brand tokens that leak into prose. */
export function overlayBrandText(value: string): string {
  let out = String(value == null ? "" : value);
  if (!out) return out;
  out = out.replace(/Y&B/g, DEMO_COMPANY_NAME);
  out = out.replace(/\bHermes\b/g, DEMO_COMPANY_NAME);
  out = out.replace(/[A-Z0-9._%+-]+@(?:[A-Z0-9-]+\.)*yblighting\.[A-Z.]+/gi, function (email) {
    return overlayEmail(email);
  });
  for (let i = 0; i < BRAND_PHRASES.length; i++) {
    const phrase = BRAND_PHRASES[i];
    out = out.replace(new RegExp(escapeRegExp(phrase), "gi"), overlayProductLine(phrase));
  }
  for (let i = 0; i < BRAND_WORDS.length; i++) {
    const word = BRAND_WORDS[i];
    out = out.replace(new RegExp("\\b" + escapeRegExp(word) + "\\b", "gi"), overlayProductLine(word));
  }
  out = out.replace(/\bABB\b/g, overlayVendorName("ABB"));
  out = out.replace(/\b3M\b/g, overlayVendorName("3M"));
  out = out.replace(/\b([A-Za-z]{2,8})([-_])([A-Za-z0-9]{2,})\b/g, function (_all, pre, sep, rest) {
    if (KEEP_SKU_PREFIX[String(pre).toLowerCase()]) return pre + sep + rest;
    return overlaySkuPrefix(pre) + sep + rest;
  });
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
    str(obj.accountNumber) ||
    str(obj.account_number) ||
    str(obj.id)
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
    obj.cust_num != null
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
  if (isCustomerish(obj) || isContactish(obj) || isOpportunityOrQuote(obj)) return false;
  if (obj.code != null && (obj.letter != null || obj.letterLabel != null || obj.letter_label != null || obj.salesman != null)) {
    return true;
  }
  return obj.salesman != null && obj.name != null;
}

function isVendorish(obj: Record<string, unknown>): boolean {
  if (isCustomerish(obj) || isContactish(obj) || isOpportunityOrQuote(obj) || isSalesmanIdentity(obj)) return false;
  return obj.vendor != null || obj.vendorName != null || obj.vendor_name != null;
}

const CUSTOMER_NAME_KEYS: Record<string, true> = {
  customerName: true,
  customer_name: true,
  cust_name: true,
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
  slmn_name_full: true,
  slsmanName: true,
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
  description: true,
  reason: true,
  headline: true,
};

const EMAIL_KEYS: Record<string, true> = {
  email: true,
  email_address: true,
  emailAddress: true,
};

const PHONE_KEYS: Record<string, true> = {
  phone: true,
  phone_number: true,
  phoneNumber: true,
  phone_no: true,
};

const VENDOR_NAME_KEYS: Record<string, true> = {
  vendorName: true,
  vendor_name: true,
  vendorLabel: true,
};

const PRODUCT_LINE_KEYS: Record<string, true> = {
  productLine: true,
  product_line: true,
  prodLine: true,
  prod_line: true,
};

const SKU_KEYS: Record<string, true> = {
  sku: true,
  catalogCode: true,
  catalog_code: true,
  itemNumber: true,
  item_number: true,
};

/** Filter / selection keys must stay real so URL params and SQL still match. */
const SKIP_KEYS: Record<string, true> = {
  salesmen: true,
  selectedSalesman: true,
  selectedCustomer: true,
  selectedVendor: true,
  selectedProductLine: true,
  allowedTabs: true,
  allowedProducts: true,
  allowedTenantIds: true,
  tenants: true,
  username: true,
  updatedBy: true,
  updated_by: true,
  assignedBy: true,
  actorUsername: true,
};

function overlayRecord(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = Object.keys(obj);
  const custId = customerStableId(obj);
  const contactId = str(obj.id) || str(obj.contactId) || custId;
  const contactParts = isContactish(obj) ? overlayContactParts(contactId || "contact") : null;

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = obj[key];
    if (SKIP_KEYS[key]) {
      out[key] = value;
      continue;
    }
    if (FILTER_STRING_ARRAY_KEYS[key] && Array.isArray(value) && value.length > 0 && typeof value[0] === "string") {
      out[key] = value;
      continue;
    }
    if (EMAIL_KEYS[key] && typeof value === "string") {
      out[key] = value.trim() ? overlayEmail(contactId || custId || value) : value;
      continue;
    }
    if (PHONE_KEYS[key] && typeof value === "string") {
      out[key] = value.trim() ? overlayPhone(contactId || custId || value) : value;
      continue;
    }
    if (VENDOR_NAME_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = overlayVendorName(str(obj.vendor) || value);
      continue;
    }
    if (key === "vendor" && typeof value === "string" && value.trim()) {
      if (obj.name != null && str(obj.name) && str(obj.name) !== value) {
        out[key] = value;
        continue;
      }
      out[key] = overlayVendorName(value);
      continue;
    }
    if (PRODUCT_LINE_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = overlayProductLine(value);
      continue;
    }
    if (SKU_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = overlaySku(value);
      continue;
    }
    if (key === "product" && typeof value === "string" && value.trim()) {
      out[key] = overlayBrandText(overlaySku(value));
      continue;
    }
    if (key === "label" && typeof value === "string" && value.trim()) {
      if (obj.vendor != null) {
        out[key] = overlayVendorName(value);
        continue;
      }
      if (obj.productLine != null || obj.sku != null || (obj.delta != null && obj.pct != null)) {
        out[key] = overlayProductLine(value);
        continue;
      }
      out[key] = overlayBrandText(value);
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
      if (isCustomerish(obj) || obj.balance != null || obj.invoiceNum != null || obj.invoice_num != null) {
        out[key] = overlayCustomerName(custId || value);
        continue;
      }
    }
    if (PROSE_KEYS[key] && typeof value === "string" && value.trim()) {
      const account = str(obj.accountName) || str(obj.customerName) || str(obj.companyName);
      out[key] = overlayCustomerMentions(value, custId, account);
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
      if (isContactish(obj) && contactParts) {
        out[key] = contactParts.name;
        continue;
      }
      if (isOpportunityOrQuote(obj)) {
        const account = str(obj.accountName) || str(obj.customerName);
        out[key] = overlayCustomerMentions(value, custId, account);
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
      if (isVendorish(obj)) {
        out[key] = overlayVendorName(str(obj.vendor) || value);
        continue;
      }
      if (obj.total != null && (obj.count != null || obj.invoiceCount != null || obj.invoice_count != null)) {
        out[key] = overlayCustomerName(custId || value);
        continue;
      }
    }
    out[key] = applyDemoOverlay(value);
  }
  return out;
}

/**
 * Walk a JSON payload and rewrite identity fields. Safe to call only when
 * Demo Mode is on. Filter option arrays (`salesmen`, `vendors`, `productLines`)
 * are left intact so URL / SQL keys stay real.
 */
export function applyDemoOverlay<T>(data: T): T {
  if (data == null) return data;
  if (typeof data === "string") return overlayBrandText(data) as T;
  if (Array.isArray(data)) {
    const out: unknown[] = [];
    for (let i = 0; i < data.length; i++) out.push(applyDemoOverlay(data[i]));
    return out as T;
  }
  if (typeof data !== "object") return data;
  return overlayRecord(data as Record<string, unknown>) as T;
}
