/**
 * Master-only Demo Mode overlay.
 *
 * Real Y&B / NTE warehouse rows stay untouched. This mapper rewrites
 * identity/branding strings for display (company, customers, contacts,
 * salesmen). Dollars, dates, invoice numbers, account numbers, and book-scope
 * keys (cust_num, slsman used in SQL) stay real.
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

/** Display-only salesman label. Filter / URL values stay real. */
export function overlaySalesmanDisplay(demoMode: boolean, codeOrName?: string | null): string {
  const raw = str(codeOrName);
  if (!demoMode) return raw;
  return overlaySalesmanName(raw);
}

/** Display-only customer label. Account numbers stay real. */
export function overlayCustomerDisplay(demoMode: boolean, stableId?: string | null, fallback?: string | null): string {
  const id = str(stableId);
  const name = str(fallback);
  if (!demoMode) return name || id;
  return overlayCustomerName(id || name || "unknown");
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

function customerStableId(obj: Record<string, unknown>): string {
  return (
    str(obj.nteCustomerId) ||
    str(obj.nte_customer_id) ||
    str(obj.customerId) ||
    str(obj.customer_id) ||
    str(obj.customerKey) ||
    str(obj.customer_key) ||
    str(obj.accountCustNum) ||
    str(obj.account_cust_num) ||
    str(obj.informCustomerId) ||
    str(obj.inform_customer_id) ||
    str(obj.cust) ||
    str(obj.custNum) ||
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
    obj.accountCustNum != null ||
    obj.account_cust_num != null ||
    obj.informCustomerId != null ||
    obj.cust != null ||
    obj.custNum != null ||
    obj.cust_num != null ||
    obj.customerName != null ||
    obj.customer_name != null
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

function isContactish(obj: Record<string, unknown>): boolean {
  return obj.firstName != null || obj.lastName != null || obj.contactName != null || obj.contact_name != null;
}

function isSalesmanIdentity(obj: Record<string, unknown>): boolean {
  if (
    obj.cust != null ||
    obj.nteCustomerId != null ||
    obj.customerId != null ||
    obj.customerKey != null ||
    obj.customerName != null
  ) {
    return false;
  }
  if (obj.sku != null || obj.product != null || obj.prod != null || obj.vendor != null) return false;
  if (obj.code != null && (obj.letter != null || obj.letterLabel != null || obj.letter_label != null)) return true;
  if (obj.code != null && obj.salesman != null) return true;
  if (
    obj.code != null &&
    obj.name != null &&
    (obj.sales != null || obj.ytd != null || obj.score != null || obj.total != null)
  ) {
    return true;
  }
  if (obj.salesman != null && obj.name != null && obj.cust == null) return true;
  return false;
}

/** `salesman` is the live filter / URL key on scorecard rows — keep it real there. */
function salesmanFieldIsFilterKey(obj: Record<string, unknown>): boolean {
  return isSalesmanIdentity(obj) && !!(str(obj.name) || str(obj.code));
}

const CUSTOMER_NAME_KEYS: Record<string, true> = {
  customerName: true,
  customer_name: true,
  cust_name: true,
  cust_nm: true,
  custName: true,
  cname: true,
  customer: true,
  accountName: true,
  account_name: true,
  companyName: true,
  company_name: true,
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
  slsmn: true,
  salesPerson: true,
  salesperson: true,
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
};

/** Filter / selection keys must stay real so URL params and SQL still match. */
const SKIP_KEYS: Record<string, true> = {
  salesmen: true,
  selectedSalesman: true,
  selectedCustomer: true,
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

type OverlayCtx = { rowNameAs?: "customer" | "salesman" };

function overlayRecord(obj: Record<string, unknown>, ctx?: OverlayCtx): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = Object.keys(obj);
  const custId = customerStableId(obj);
  const contactId = str(obj.id) || str(obj.contactId) || custId;
  const contactParts = isContactish(obj) ? overlayContactParts(contactId || "contact") : null;
  const parentBy: OverlayCtx["rowNameAs"] =
    obj.by === "customer" || obj.by === "salesman" ? obj.by : undefined;
  const rowNameAs = ctx && ctx.rowNameAs;

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = obj[key];
    if (key === "username" && Array.isArray(obj.slsman) && typeof value === "string" && value.trim()) {
      out[key] = overlaySalesmanName(value);
      continue;
    }
    if (SKIP_KEYS[key]) {
      out[key] = value;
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
      if (
        key === "customer" &&
        (obj.customerName != null || obj.customerId != null || obj.customerKey != null)
      ) {
        out[key] = value;
        continue;
      }
      out[key] = overlayCustomerName(custId || value);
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
    if (SALESMAN_CODE_KEYS[key] && Array.isArray(value)) {
      const mapped: unknown[] = [];
      for (let s = 0; s < value.length; s++) {
        const item = value[s];
        mapped.push(typeof item === "string" && item.trim() ? overlaySalesmanCode(item) : applyDemoOverlay(item, ctx));
      }
      out[key] = mapped;
      continue;
    }
    if (SALESMAN_CODE_KEYS[key] && typeof value === "string" && value.trim()) {
      out[key] = overlaySalesmanCode(value);
      continue;
    }
    if (SALESMAN_NAME_KEYS[key] && typeof value === "string" && value.trim()) {
      if (key === "salesman" && salesmanFieldIsFilterKey(obj)) {
        out[key] = value;
        continue;
      }
      out[key] = overlaySalesmanName(value);
      continue;
    }
    if (key === "code" && isSalesmanIdentity(obj) && typeof value === "string" && value.trim()) {
      out[key] = overlaySalesmanCode(value);
      continue;
    }
    if (key === "name" && typeof value === "string" && value.trim()) {
      if (rowNameAs === "customer") {
        out[key] = overlayCustomerName(custId || str(obj.id) || value);
        continue;
      }
      if (rowNameAs === "salesman") {
        out[key] = overlaySalesmanName(str(obj.id) || str(obj.code) || value);
        continue;
      }
      if (isContactish(obj) && contactParts) {
        out[key] = contactParts.name;
        continue;
      }
      if (isCustomerish(obj)) {
        out[key] = overlayCustomerName(custId || value);
        continue;
      }
      if (isSalesmanIdentity(obj)) {
        out[key] = overlaySalesmanName(str(obj.code) || str(obj.salesman) || value);
        continue;
      }
    }
    const childCtx: OverlayCtx | undefined =
      parentBy && (key === "rows" || key === "salespeople" || key === "customers")
        ? { rowNameAs: parentBy }
        : key === "overdue" || key === "topSales" || key === "topFulfillment" || key === "bottomFulfillment"
          ? { rowNameAs: "customer" }
          : ctx;
    out[key] = applyDemoOverlay(value, childCtx);
  }
  return out;
}

/**
 * Walk a JSON payload and rewrite identity fields. Safe to call only when
 * Demo Mode is on. Filter option arrays (`salesmen`) are left intact.
 */
export function applyDemoOverlay<T>(data: T, ctx?: OverlayCtx): T {
  if (data == null) return data;
  if (Array.isArray(data)) {
    const out: unknown[] = [];
    for (let i = 0; i < data.length; i++) out.push(applyDemoOverlay(data[i], ctx));
    return out as T;
  }
  if (typeof data !== "object") return data;
  return overlayRecord(data as Record<string, unknown>, ctx) as T;
}
