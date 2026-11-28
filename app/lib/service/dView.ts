/**
 * Stream D view-model DTOs and UI helpers. A's types.ts has table rows, not
 * estimate/invoice document DTOs; A's pricing.ts is the engine.
 */

import {
  formatLongDateInZone,
  formatTimeInZone,
  normalizeServiceTimezone,
} from "./calendar";
import {
  assemblyFullAmounts,
  repairPartsAmounts,
  type LineAmounts,
  type PricebookModel,
  type OptionTotals,
  type Pricebook,
  type PricingSettings,
} from "./pricing";
import { SERVICE_ESTIMATES_HREF } from "./routes";
import {
  PAYMENT_METHODS,
  type AssemblyMode,
  type EstimateLineKind,
  type EstimateStatus,
  type InvoiceStatus,
  type PaymentMethod,
} from "./types";

export type { AssemblyMode, EstimateLineKind, EstimateStatus, InvoiceStatus, PaymentMethod, PricingSettings };
export type { PricebookPart as CatalogPart } from "./pricing";
export type PaymentMethodDb = PaymentMethod;
export { PAYMENT_METHODS };
export { ESTIMATE_STATUS_LABELS as ESTIMATE_STATUS_LABEL, formatEstimateNumber, formatInvoiceNumber } from "./types";
export type PricingCatalog = Pricebook & {
  bom: Record<string, { partId: string; qty: number; sortOrder: number }[]>;
};

export function serviceEstimateHref(id: string): string {
  return SERVICE_ESTIMATES_HREF + "/" + encodeURIComponent(id);
}

export type CompanySettings = PricingSettings & {
  companyName: string;
  companyPhone: string | null;
  companyEmail: string | null;
  companyAddress: string | null;
  logoUrl: string | null;
  estimateTerms: string | null;
  invoiceTerms: string | null;
  timezone: string;
  /** Alias of financeApr for present-view copy. */
  apr: number;
  termMonths: number;
};

export type LinePrice = {
  price: number;
  cost: number;
  materials: number;
  hrs: number;
  count?: number;
};

export type LineCopy = { title: string; detail: string[] };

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
  totals: OptionTotals & { hrs: number };
  mix: string;
  locked: boolean;
  snappedAt: string | null;
};

export type InstalledEquipmentDto = {
  id: string;
  modelId: string | null;
  description: string | null;
  installYear: number | null;
  serial: string | null;
  whereInstalled: string | null;
  model: Pricebook["models"][string] | null;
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
  method: PaymentMethod;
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
  /** True while service_invoices.external_ref is null (A's ERP seam; no live post). */
  pendingSync: boolean;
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
  pendingSync: boolean;
};

export function toPricebook(catalog: PricingCatalog): Pricebook {
  return { parts: catalog.parts, services: catalog.services, models: catalog.models };
}

export function amountsToPrice(a: LineAmounts): LinePrice {
  return { price: a.price, cost: a.cost, materials: a.materials, hrs: a.hours, count: a.count };
}

export function totalsWithHrs(t: OptionTotals): OptionTotals & { hrs: number } {
  return { ...t, hrs: t.hours };
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  check: "Check",
  card: "Card (external)",
  ach: "ACH",
  financing: "Financing",
  other: "Other",
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  draft: "Pending sync",
  unpaid: "Unpaid",
  partial: "Partial",
  paid: "Paid",
  void: "Void",
};

/** A's `external_ref` is NULL until a nightly ERP batch writes the remote id. */
export function invoicePendingSync(status: InvoiceStatus, externalRef: unknown): boolean {
  if (status === "void") return false;
  return externalRef == null || String(externalRef).trim() === "";
}

/** UI "Card (external)" and legacy card-external both store DB `card`. */
export function parsePaymentMethod(value: unknown): PaymentMethod | null {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
  if (raw === "card-external" || raw === "cardexternal" || raw === "card (external)" || raw === "card") {
    return "card";
  }
  for (let i = 0; i < PAYMENT_METHODS.length; i++) {
    if (PAYMENT_METHODS[i] === raw) return PAYMENT_METHODS[i];
  }
  return null;
}

/** D1: presented is locked until Revise returns it to draft. */
export function estimateLocked(status: EstimateStatus): boolean {
  return status === "presented" || status === "sold" || status === "declined";
}

/** Snapshot is written on present/sign only — declined-without-present stays live. */
export function pricesAreSnapped(status: EstimateStatus, snappedAt?: string | null): boolean {
  if (snappedAt) return true;
  return status === "presented" || status === "sold";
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

/** Sales-tax fraction (0.0875) → "8.75%". Matches settings/pricebook, not Math.round(rate*100). */
export function formatTaxRate(rate: number): string {
  const n = Number(rate);
  const pct = Math.round((Number.isFinite(n) ? n : 0) * 10000) / 100;
  if (pct === Math.round(pct)) return String(Math.round(pct)) + "%";
  return String(pct) + "%";
}

export function formatHours(hrs: number): string {
  return Math.round(hrs * 100) / 100 + " h";
}

export function formatCount(n: number, singular: string, plural: string): string {
  return n + " " + (n === 1 ? singular : plural);
}

/**
 * Long form date in the company timezone: "Friday, November 20, 2026".
 * YYYY-MM-DD stays on that calendar day; instants convert in `timeZone`.
 */
export function formatServiceLongDate(value: string | Date | null | undefined, timeZone: string): string {
  if (value == null || value === "") return "—";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const formatted = formatLongDateInZone(trimmed, timeZone);
      return formatted || "—";
    }
  }
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: normalizeServiceTimezone(timeZone),
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/** Long date plus clock time in the company timezone, never the browser zone. */
export function formatServiceDateTime(value: string | Date | null | undefined, timeZone: string): string {
  if (value == null || value === "") return "—";
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return "—";
  const tz = normalizeServiceTimezone(timeZone);
  return formatServiceLongDate(d, tz) + ", " + formatTimeInZone(d, tz);
}

export function replaceAmounts(catalog: PricingCatalog, settings: PricingSettings, modelId: string | null): LinePrice | null {
  if (!modelId || !catalog.models[modelId]) return null;
  return amountsToPrice(assemblyFullAmounts(catalog.models[modelId], settings));
}

export function repairAmounts(
  catalog: PricingCatalog,
  settings: PricingSettings,
  parts: Record<string, number> | null | undefined
): LinePrice {
  return amountsToPrice(repairPartsAmounts(parts, toPricebook(catalog), settings));
}

export function fullReplacePrice(model: PricebookModel, settings: PricingSettings): LinePrice {
  return amountsToPrice(assemblyFullAmounts(model, settings));
}

export function repairPartsPrice(
  parts: Record<string, number> | null | undefined,
  catalog: PricingCatalog,
  settings: PricingSettings
): LinePrice {
  return amountsToPrice(repairPartsAmounts(parts, toPricebook(catalog), settings));
}
