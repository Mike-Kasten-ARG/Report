/**
 * STREAM D CONTRACT SHIMS — AskMike Service (Coder 5 / workstream D)
 *
 * Coder 1 (stream A) owns the real files:
 *   app/lib/service/{types,pricing,routes,auth,db}.ts
 * Those are not in this tree yet. This is the single swap file for every
 * type, pricing helper, and route constant D imports. When A's files land,
 * change imports from `./_d_contract_shims` to `./types` / `./pricing` /
 * `./routes` (and `./auth` / `./db` for the server signatures documented
 * below). Do not fork the pricing engine — this is the verbatim prototype
 * port of W/Y/V/B/Mt/dt/it/Tt plus repair-vs-replace advice.
 *
 * This module is client-safe (no next/server, no DATABASE_URL). Server
 * auth/db helpers live in `_d_server.ts` with the signatures assumed here.
 *
 * Assumed A signatures (also implemented in `_d_server.ts` until PR 1):
 *
 *   requireServiceTenant(request: Request) →
 *     { ok: true, tenantId, username, userId, techId?, serviceRole, tenant, scope }
 *     | { ok: false, response: NextResponse }
 *     requireProductSession("service") → requireApiTenantScope →
 *     requireExplicitTenantForWrite + requireSingleTenantScope
 *     Combined / All → 400 "Pick one tenant"
 *
 *   getServiceSql() → neon tagged-template client via app/lib/db.ts getSql()
 *   probeServiceSchema() → SELECT 1 FROM service_jobs / service_estimates LIMIT 0
 *   serviceHttpResponse(err, logLabel) → 4xx ClientError / 400 allowlist /
 *     503 curated setup / 500 internal. Never leak SQL.
 *   nextNumber(tenantId, kind: "job"|"estimate"|"invoice"|"customer") → bigint
 */

import { ClientError, clientError, isClientError } from "../http/clientError";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";

export { ClientError, clientError, isClientError };

/* -------------------------------------------------------------------------- */
/* Route constants — assumed app/lib/service/routes.ts                        */
/* -------------------------------------------------------------------------- */

export const SERVICE_PRODUCT_ID = "service" as const;
export const SERVICE_HREF = "/service";
export const SERVICE_ESTIMATES_HREF = "/service/estimates";
export const SERVICE_INVOICES_HREF = "/service/invoices";
export const SERVICE_ESTIMATES_API = "/api/service/estimates";
export const SERVICE_INVOICES_API = "/api/service/invoices";
export const SERVICE_PAYMENTS_API = "/api/service/payments";

export function serviceEstimateHref(id: string): string {
  return SERVICE_ESTIMATES_HREF + "/" + encodeURIComponent(id);
}

export function serviceEstimatePresentHref(id: string): string {
  return serviceEstimateHref(id) + "/present";
}

export function serviceEstimatePrintHref(id: string): string {
  return serviceEstimateHref(id) + "/print";
}

export function serviceInvoiceHref(id: string): string {
  return SERVICE_INVOICES_HREF + "/" + encodeURIComponent(id);
}

export function serviceInvoicePrintHref(id: string): string {
  return serviceInvoiceHref(id) + "/print";
}

export function serviceJobHref(id: string): string {
  return "/service/jobs/" + encodeURIComponent(id);
}

export type ServiceNavItem = {
  id: string;
  name: string;
  path: string;
  icon: string;
};

export const SERVICE_NAV: ServiceNavItem[] = [
  { id: "dashboard", name: "Dashboard", path: SERVICE_HREF, icon: "home" },
  { id: "dispatch", name: "Dispatch", path: "/service/dispatch", icon: "clipboard-list" },
  { id: "customers", name: "Customers", path: "/service/customers", icon: "user" },
  { id: "jobs", name: "Jobs", path: "/service/jobs", icon: "wrench" },
  { id: "estimates", name: "Estimates", path: SERVICE_ESTIMATES_HREF, icon: "file-text" },
  { id: "invoices", name: "Invoices", path: SERVICE_INVOICES_HREF, icon: "receipt" },
  { id: "pricebook", name: "Pricebook", path: "/service/pricebook", icon: "package" },
  { id: "reports", name: "Reports", path: "/service/reports", icon: "bar-chart-3" },
  { id: "import", name: "Import", path: "/service/import", icon: "download" },
  { id: "settings", name: "Settings", path: "/service/settings", icon: "settings" },
];

/* -------------------------------------------------------------------------- */
/* Types — assumed app/lib/service/types.ts                                   */
/* -------------------------------------------------------------------------- */

export type ServiceRole = "technician" | "advisor" | "dispatcher" | "office" | "manager";

export type EstimateStatus = "draft" | "presented" | "sold" | "declined";
export type InvoiceStatus = "draft" | "unpaid" | "partial" | "paid" | "void";
export type EstimateLineKind = "assembly" | "part" | "service";
export type AssemblyMode = "full" | "repair";
export type SequenceKind = "job" | "estimate" | "invoice" | "customer";

/** DB check: cash | check | card | ach | financing | other. API also accepts card-external → card. */
export type PaymentMethodDb = "cash" | "check" | "card" | "ach" | "financing" | "other";
export type PaymentMethodInput = PaymentMethodDb | "card-external";

export type PricingSettings = {
  laborRate: number;
  laborCost: number;
  taxRate: number;
  targetMargin: number;
  apr: number;
  termMonths: number;
};

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  laborRate: 145,
  laborCost: 52,
  taxRate: 0.07,
  targetMargin: 0.5,
  apr: 0.0999,
  termMonths: 60,
};

export type CatalogPart = {
  id: string;
  sku: string;
  name: string;
  cost: number;
  price: number;
  laborHours: number;
  unit: "lb" | null;
  category?: string;
  warrantyMonths?: number;
};

export type CatalogModel = {
  id: string;
  sku: string;
  brand: string | null;
  name: string;
  cost: number;
  price: number;
  installHours: number;
  warrantyText: string | null;
};

export type CatalogService = {
  id: string;
  sku: string;
  name: string;
  cost: number;
  price: number;
  laborHours: number;
};

export type ModelBomEntry = { partId: string; qty: number; sortOrder: number };

export type PricingCatalog = {
  parts: Record<string, CatalogPart>;
  models: Record<string, CatalogModel>;
  services: Record<string, CatalogService>;
  bom: Record<string, ModelBomEntry[]>;
};

export type PricedLine = {
  kind: EstimateLineKind;
  modelId?: string | null;
  partId?: string | null;
  serviceId?: string | null;
  mode?: AssemblyMode | null;
  parts?: Record<string, number> | null;
  qty?: number | null;
};

export type LinePrice = {
  price: number;
  cost: number;
  materials: number;
  hrs: number;
  count?: number;
};

export type OptionTotals = {
  subtotal: number;
  discount: number;
  net: number;
  tax: number;
  total: number;
  cost: number;
  profit: number;
  margin: number;
  hrs: number;
};

export type LineCopy = {
  title: string;
  detail: string[];
};

export type MarginTone = "good" | "warn" | "bad";

export type RepairVsReplaceAdvice = {
  repairPrice: number;
  replacePrice: number;
  ratio: number;
  ageYears: number | null;
  ageTimesCost: number | null;
  leanReplace: boolean;
  summary: string;
  ageNote: string | null;
};

export type InvoiceLineDraft = {
  description: string;
  qty: number;
  amount: number;
  taxable: number;
};

export type CompanySettings = PricingSettings & {
  companyName: string;
  companyPhone: string | null;
  companyEmail: string | null;
  companyAddress: string | null;
  logoUrl: string | null;
  estimateTerms: string | null;
  invoiceTerms: string | null;
  timezone: string;
};

export type EstimateListRow = {
  id: string;
  number: number;
  name: string;
  status: EstimateStatus;
  jobId: string;
  jobNumber: number | null;
  customerId: string | null;
  customerName: string;
  optionSummaries: { name: string; mix: string; total: number }[];
  rangeMin: number | null;
  rangeMax: number | null;
  soldTotal: number | null;
  presentedAt: string | null;
  signedBy: string | null;
  signedAt: string | null;
  createdAt: string;
};

export type EstimateLineDto = {
  id: string;
  optionId: string;
  kind: EstimateLineKind;
  modelId: string | null;
  installedEquipmentId: string | null;
  mode: AssemblyMode | null;
  partId: string | null;
  serviceId: string | null;
  qty: number;
  sortOrder: number;
  parts: Record<string, number>;
  price: LinePrice;
  copy: LineCopy;
  locked: boolean;
  snapTitle: string | null;
  snapDetail: string[] | null;
  snapPrice: number | null;
  snapCost: number | null;
  snapMaterials: number | null;
  snapHours: number | null;
};

export type EstimateOptionDto = {
  id: string;
  estimateId: string;
  name: string;
  discountPct: number;
  sortOrder: number;
  lines: EstimateLineDto[];
  totals: OptionTotals;
  mix: string;
  locked: boolean;
  snappedAt: string | null;
};

export type EstimateDetailDto = {
  id: string;
  number: number;
  jobId: string;
  name: string;
  status: EstimateStatus;
  soldOptionId: string | null;
  signedBy: string | null;
  signedAt: string | null;
  signatureIp: string | null;
  declinedAt: string | null;
  presentedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  options: EstimateOptionDto[];
  job: EstimateJobContext | null;
  invoiceId: string | null;
  invoiceNumber: number | null;
};

export type EstimateJobContext = {
  id: string;
  number: number;
  summary: string;
  jobType: string;
  status: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  locationId: string;
  locationLabel: string;
  address: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  installedEquipment: InstalledEquipmentDto[];
};

export type InstalledEquipmentDto = {
  id: string;
  modelId: string | null;
  description: string | null;
  installYear: number | null;
  serial: string | null;
  whereInstalled: string | null;
  model: CatalogModel | null;
};

export type InvoiceLineDto = {
  id: string;
  description: string;
  qty: number;
  amount: number;
  taxable: number;
  sortOrder: number;
};

export type PaymentDto = {
  id: string;
  invoiceId: string;
  amount: number;
  method: PaymentMethodDb;
  methodLabel: string;
  reference: string | null;
  receivedOn: string;
  createdBy: string | null;
  createdAt: string;
  voidedAt: string | null;
};

export type InvoiceDetailDto = {
  id: string;
  number: number;
  jobId: string | null;
  jobNumber: number | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  locationId: string | null;
  address: string | null;
  city: string | null;
  estimateId: string | null;
  estimateNumber: number | null;
  optionName: string | null;
  invoiceDate: string;
  dueDate: string | null;
  status: InvoiceStatus;
  subtotal: number;
  taxable: number;
  taxRate: number;
  tax: number;
  total: number;
  paidTotal: number;
  balance: number;
  paidOn: string | null;
  signedBy: string | null;
  lines: InvoiceLineDto[];
  payments: PaymentDto[];
  company: CompanySettings;
};

export type InvoiceListRow = {
  id: string;
  number: number;
  jobId: string | null;
  jobNumber: number | null;
  customerId: string;
  customerName: string;
  invoiceDate: string;
  total: number;
  paidTotal: number;
  balance: number;
  status: InvoiceStatus;
};

/* -------------------------------------------------------------------------- */
/* Pricing engine — prototype W/Y/V/B/Mt/dt/it/Tt                             */
/* -------------------------------------------------------------------------- */

export function roundMoney(value: number): number {
  if (!isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/** Prototype `_`: lb parts keep labor hours flat; others × qty. */
export function laborHoursForQty(part: CatalogPart, qty: number): number {
  if (!(qty > 0)) return 0;
  return part.unit === "lb" ? part.laborHours : part.laborHours * qty;
}

/** Prototype `W` — full replacement of an equipment model. */
export function fullReplacePrice(model: CatalogModel, settings: PricingSettings): LinePrice {
  const hrs = model.installHours;
  return {
    price: model.price + hrs * settings.laborRate,
    cost: model.cost + hrs * settings.laborCost,
    materials: model.price,
    hrs: hrs,
  };
}

/** Prototype `Y` — selected repair components `{partId: qty}`. */
export function repairPartsPrice(
  partsQty: Record<string, number> | null | undefined,
  catalog: PricingCatalog,
  settings: PricingSettings
): LinePrice {
  let price = 0;
  let cost = 0;
  let materials = 0;
  let hrs = 0;
  let count = 0;
  const entries = Object.entries(partsQty || {});
  for (let i = 0; i < entries.length; i++) {
    const partId = entries[i][0];
    const qty = Number(entries[i][1]);
    if (!qty) continue;
    const part = catalog.parts[partId];
    if (!part) continue;
    const laborHrs = laborHoursForQty(part, qty);
    price += part.price * qty + laborHrs * settings.laborRate;
    cost += part.cost * qty + laborHrs * settings.laborCost;
    materials += part.price * qty;
    hrs += laborHrs;
    count += 1;
  }
  return { price: price, cost: cost, materials: materials, hrs: hrs, count: count };
}

/** Prototype `V` — one estimate line. */
export function linePrice(line: PricedLine, catalog: PricingCatalog, settings: PricingSettings): LinePrice {
  if (line.kind === "assembly") {
    const model = line.modelId ? catalog.models[line.modelId] : null;
    if (line.mode === "full") {
      if (!model) return { price: 0, cost: 0, materials: 0, hrs: 0 };
      return fullReplacePrice(model, settings);
    }
    return repairPartsPrice(line.parts, catalog, settings);
  }
  if (line.kind === "part") {
    const qty = line.qty == null ? 1 : Number(line.qty);
    const partId = String(line.partId || "");
    return repairPartsPrice({ [partId]: qty }, catalog, settings);
  }
  if (line.kind === "service") {
    const svc = line.serviceId ? catalog.services[line.serviceId] : null;
    if (!svc) return { price: 0, cost: 0, materials: 0, hrs: 0 };
    const qty = line.qty == null ? 1 : Number(line.qty) || 1;
    return {
      price: svc.price * qty,
      cost: svc.cost * qty + svc.laborHours * qty * settings.laborCost,
      materials: 0,
      hrs: svc.laborHours * qty,
    };
  }
  return { price: 0, cost: 0, materials: 0, hrs: 0 };
}

/** Prototype `B` — option totals. Discount 0–50. Tax on materials after discount. */
export function optionTotals(
  option: { lines: PricedLine[]; discountPct?: number | null },
  catalog: PricingCatalog,
  settings: PricingSettings
): OptionTotals {
  let subtotal = 0;
  let cost = 0;
  let materials = 0;
  let hrs = 0;
  for (let i = 0; i < option.lines.length; i++) {
    const priced = linePrice(option.lines[i], catalog, settings);
    subtotal += priced.price;
    cost += priced.cost;
    materials += priced.materials;
    hrs += priced.hrs;
  }
  const discountPct = clampDiscount(option.discountPct);
  const discount = subtotal * (discountPct / 100);
  const net = subtotal - discount;
  const tax = materials * (1 - discountPct / 100) * settings.taxRate;
  const total = net + tax;
  const margin = net > 0 ? (net - cost) / net : 0;
  return {
    subtotal: subtotal,
    discount: discount,
    net: net,
    tax: tax,
    total: total,
    cost: cost,
    profit: net - cost,
    margin: margin,
    hrs: hrs,
  };
}

/** Prototype `Mt` — example monthly payment. */
export function monthlyPayment(total: number, settings: PricingSettings): number {
  const r = settings.apr / 12;
  const n = settings.termMonths;
  if (!(total > 0) || !(r > 0) || !(n > 0)) return 0;
  return (total * r) / (1 - Math.pow(1 + r, -n));
}

/** Prototype `dt` — customer-facing line title + detail. */
export function lineDescription(line: PricedLine, catalog: PricingCatalog): LineCopy {
  if (line.kind === "assembly") {
    const model = line.modelId ? catalog.models[line.modelId] : null;
    const label = model ? [model.brand, model.name].filter(Boolean).join(" ") : "Equipment";
    if (line.mode === "full") {
      return {
        title: "Replace: " + label,
        detail: [
          "New equipment, installation and start-up",
          model && model.warrantyText ? "Warranty: " + model.warrantyText : "Warranty included",
        ],
      };
    }
    const detail: string[] = [];
    const entries = Object.entries(line.parts || {});
    for (let i = 0; i < entries.length; i++) {
      const qty = Number(entries[i][1]);
      if (!(qty > 0)) continue;
      const part = catalog.parts[entries[i][0]];
      if (!part) continue;
      if (part.unit === "lb") detail.push(part.name + " (" + qty + " lb)");
      else if (qty > 1) detail.push(part.name + " x" + qty);
      else detail.push(part.name);
    }
    return {
      title: "Repair: " + label,
      detail: detail.length ? detail : ["No components selected"],
    };
  }
  if (line.kind === "part") {
    const part = line.partId ? catalog.parts[line.partId] : null;
    const qty = line.qty == null ? 1 : Number(line.qty) || 1;
    const name = part ? part.name : "Part";
    return { title: name + (qty > 1 ? " x" + qty : ""), detail: [] };
  }
  const svc = line.serviceId ? catalog.services[line.serviceId] : null;
  const qty = line.qty == null ? 1 : Number(line.qty) || 1;
  const name = svc ? svc.name : "Service";
  return { title: name + (qty > 1 ? " x" + qty : ""), detail: [] };
}

/** Prototype `it`. */
export function marginTone(margin: number, settings: PricingSettings): MarginTone {
  if (margin >= settings.targetMargin) return "good";
  if (margin >= settings.targetMargin - 0.1) return "warn";
  return "bad";
}

/**
 * Prototype `Tt` — invoice lines from a sold option.
 * Prefer snapped line prices when present so a later pricebook edit cannot
 * change a presented/sold estimate.
 */
export function invoiceLinesFromOption(
  option: {
    name: string;
    discountPct?: number | null;
    lines: Array<
      PricedLine & {
        snapPrice?: number | null;
        snapMaterials?: number | null;
        snapTitle?: string | null;
        snapDetail?: string[] | null;
      }
    >;
  },
  catalog: PricingCatalog,
  settings: PricingSettings,
  useSnapshot: boolean
): InvoiceLineDraft[] {
  const lines: InvoiceLineDraft[] = [];
  for (let i = 0; i < option.lines.length; i++) {
    const line = option.lines[i];
    const copy = useSnapshot && line.snapTitle ? { title: line.snapTitle, detail: line.snapDetail || [] } : lineDescription(line, catalog);
    const priced = useSnapshot && line.snapPrice != null ? { price: Number(line.snapPrice), materials: Number(line.snapMaterials || 0) } : linePrice(line, catalog, settings);
    const extra =
      line.kind === "assembly" && line.mode !== "full" && copy.detail.length ? ": " + copy.detail.join(", ") : "";
    lines.push({
      description: copy.title + extra,
      qty: 1,
      amount: priced.price,
      taxable: priced.materials,
    });
  }
  const discountPct = clampDiscount(option.discountPct);
  if (discountPct > 0) {
    let sumAmount = 0;
    let sumTaxable = 0;
    for (let j = 0; j < lines.length; j++) {
      sumAmount += lines[j].amount;
      sumTaxable += lines[j].taxable;
    }
    lines.push({
      description: "Discount (" + discountPct + "%)",
      qty: 1,
      amount: -sumAmount * (discountPct / 100),
      taxable: -sumTaxable * (discountPct / 100),
    });
  }
  return lines;
}

export function invoiceDocTotals(
  lines: Array<{ amount: number; taxable: number }>,
  taxRate: number
): { subtotal: number; taxable: number; tax: number; total: number } {
  let subtotal = 0;
  let taxable = 0;
  for (let i = 0; i < lines.length; i++) {
    subtotal += Number(lines[i].amount) || 0;
    taxable += Number(lines[i].taxable) || 0;
  }
  const tax = taxable * taxRate;
  return { subtotal: subtotal, taxable: taxable, tax: tax, total: subtotal + tax };
}

export function repairVsReplaceAdvice(
  line: PricedLine,
  catalog: PricingCatalog,
  settings: PricingSettings,
  installYear: number | null | undefined,
  asOfYear = 2026
): RepairVsReplaceAdvice | null {
  if (line.kind !== "assembly" || line.mode === "full") return null;
  const model = line.modelId ? catalog.models[line.modelId] : null;
  if (!model) return null;
  const repair = repairPartsPrice(line.parts, catalog, settings);
  if (!(repair.price > 0)) return null;
  const replace = fullReplacePrice(model, settings);
  const ratio = replace.price > 0 ? repair.price / replace.price : 0;
  const ageYears = installYear ? Math.max(0, asOfYear - installYear) : null;
  const ageTimesCost = ageYears != null ? ageYears * repair.price : null;
  const leanReplace = ratio >= 0.5 || (ageTimesCost != null && ageTimesCost > 5000);
  return {
    repairPrice: repair.price,
    replacePrice: replace.price,
    ratio: ratio,
    ageYears: ageYears,
    ageTimesCost: ageTimesCost,
    leanReplace: leanReplace,
    summary: "Repair is " + formatPct(ratio) + " of replacing.",
    ageNote:
      ageTimesCost == null || ageYears == null
        ? null
        : "Age × repair cost: " +
          ageYears +
          " × " +
          formatMoney(repair.price) +
          " = " +
          formatMoney(ageTimesCost) +
          (ageTimesCost > 5000
            ? ", over the $5,000 rule of thumb, so replacement is worth discussing."
            : ", under the $5,000 rule of thumb."),
  };
}

export function optionMixLabel(lines: Array<{ kind: string; mode?: string | null }>): string {
  let replacements = 0;
  let repairs = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].kind !== "assembly") continue;
    if (lines[i].mode === "full") replacements += 1;
    else repairs += 1;
  }
  const parts: string[] = [];
  if (replacements) parts.push(replacements + " replacement" + (replacements > 1 ? "s" : ""));
  if (repairs) parts.push(repairs + " repair" + (repairs > 1 ? "s" : ""));
  const other = lines.length - replacements - repairs;
  if (other) parts.push(other + " other");
  return parts.join(" + ") || "Empty";
}

export function clampDiscount(value: unknown): number {
  const n = Number(value);
  if (!isFinite(n) || n < 0) return 0;
  if (n > 50) return 50;
  return n;
}

export function formatMoney(value: number, cents = true): string {
  const n = Number(value);
  const abs = Math.abs(isFinite(n) ? n : 0);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
  return (n < 0 ? "-" : "") + "$" + formatted;
}

export function formatPct(ratio: number): string {
  if (!isFinite(ratio)) return "0%";
  return Math.round(ratio * 1000) / 10 + "%";
}

export function formatHours(hrs: number): string {
  return Math.round(hrs * 100) / 100 + " h";
}

export const ESTIMATE_STATUS_LABEL: Record<EstimateStatus, string> = {
  draft: "Draft",
  presented: "Presented",
  sold: "Sold",
  declined: "Declined",
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  draft: "Draft",
  unpaid: "Unpaid",
  partial: "Partial",
  paid: "Paid",
  void: "Void",
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethodDb, string> = {
  cash: "Cash",
  check: "Check",
  card: "Card (external)",
  ach: "ACH",
  financing: "Financing",
  other: "Other",
};

export function parsePaymentMethod(value: unknown): PaymentMethodDb | null {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
  if (raw === "card-external" || raw === "cardexternal" || raw === "card") return "card";
  if (raw === "cash" || raw === "check" || raw === "ach" || raw === "financing" || raw === "other") {
    return raw;
  }
  return null;
}

export function estimateLocked(status: EstimateStatus): boolean {
  return status === "sold" || status === "declined";
}

export function pricesAreSnapped(status: EstimateStatus): boolean {
  return status === "presented" || status === "sold" || status === "declined";
}

/** Prototype letter aliases so a later merge onto A's names is mechanical. */
export const W = fullReplacePrice;
export const Y = repairPartsPrice;
export const V = linePrice;
export const B = optionTotals;
export const Mt = monthlyPayment;
export const dt = lineDescription;
export const it = marginTone;
export const Tt = invoiceLinesFromOption;

export const SERVICE_GENERIC_SETUP =
  "AskMike Service setup/permissions are incomplete. Ask the database owner to apply app/lib/service/owner-setup.sql and grant the app role.";

export const SERVICE_CLIENT_400 = new Set([
  PICK_ONE_TENANT,
  "Select a tenant",
  "jobId is required",
  "estimateId is required",
  "optionId is required",
  "lineId is required",
  "invoiceId is required",
  "signedBy is required",
  "Approval checkbox is required",
  "Cannot edit a sold or declined estimate",
  "Cannot present a sold or declined estimate",
  "Cannot sign a declined estimate",
  "sold option is required",
  "Estimate is not sold",
  "Invoice already exists for this job",
  "amount must be a non-zero number",
  "Payment exceeds remaining balance",
  "method is required (cash, check, card-external, ACH, financing)",
  "Unknown payment method",
  "Discount must be between 0 and 50",
  "qty must be greater than 0",
  "installedEquipmentId is required",
  "mode must be full or repair",
]);

export const SERVICE_CLIENT_404 = new Set([
  "Estimate not found",
  "Option not found",
  "Line not found",
  "Invoice not found",
  "Payment not found",
  "Job not found",
  "Installed equipment not found",
]);

export function serviceClientError(status: number, message: string): ClientError {
  return clientError(status, message);
}
