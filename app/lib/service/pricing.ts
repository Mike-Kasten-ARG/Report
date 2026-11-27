/**
 * AskMike Service pricing engine. Pure TypeScript: no DB, no React, no clock reads.
 * A owns this file; B/C/D import it. Port of the ARG Service Vans prototype:
 *   _  → partLaborHours        W  → assemblyFullAmounts     Y → repairPartsAmounts
 *   V  → lineAmounts           B  → optionTotals            Mt → monthlyPayment
 *   dt → lineDescription       it → marginTone              Tt → invoiceFromOption
 * plus repairVsReplaceAdvice (the advice banner) and snapshotOption (price lock on
 * present/sign — CPO decision: estimate prices are locked once presented or signed).
 *
 * Rules (unchanged from the prototype, documented in SCREENS.md):
 *  - Service line: price = price × qty; cost = (cost + hrs × laborCost) × qty; materials 0.
 *  - Part line / repair component: price = price × qty + labor × laborRate;
 *    cost = cost × qty + labor × laborCost; materials = price × qty.
 *    labor = hrs × qty, EXCEPT parts sold by the pound ("lb", refrigerant): labor = hrs flat.
 *  - Assembly "full" (replace): price = model.price + installHrs × laborRate;
 *    cost = model.cost + installHrs × laborCost; materials = model.price.
 *  - Assembly "repair": sum of the selected components using the part rule.
 *  - Option: discount = subtotal × pct (pct clamped 0–50); tax = materials × (1 − pct) × taxRate
 *    (tax on materials only); total = net + tax; margin = (net − cost) / net.
 * Totals are rounded to cents at the edge (roundMoney) and foot exactly: net = subtotal − discount,
 * total = net + tax, all in cents. Internals stay unrounded like the prototype.
 */

import type { PartUnit } from "./types";

export type PricingSettings = {
  /** Billed $/h. */
  laborRate: number;
  /** Burdened $/h. */
  laborCost: number;
  /** Fraction (0.07 = 7%). Materials only. */
  taxRate: number;
  /** Fraction (0.5 = 50%). */
  targetMargin: number;
  /** Fraction (0.0999). Financing example only. */
  financeApr?: number | null;
  financeTermMonths?: number | null;
};

/** Prototype defaults (and service_settings column defaults). */
export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  laborRate: 145,
  laborCost: 52,
  taxRate: 0.07,
  targetMargin: 0.5,
  financeApr: 0.0999,
  financeTermMonths: 60,
};

export const MAX_DISCOUNT_PCT = 50;
/** "Age × repair cost" rule of thumb used by the advice banner. */
export const REPAIR_REPLACE_RULE_OF_THUMB = 5000;
/** Repair at or above this share of the replacement price leans "replace". */
export const REPAIR_REPLACE_RATIO_THRESHOLD = 0.5;

export type PricebookPart = {
  id: string;
  name: string;
  sku?: string;
  cost: number;
  price: number;
  /** Labor hours to install one unit (or flat per line when unit = "lb"). */
  laborHours: number;
  unit?: PartUnit;
};
export type PricebookService = {
  id: string;
  name: string;
  sku?: string;
  cost: number;
  price: number;
  laborHours: number;
};
export type PricebookModel = {
  id: string;
  name: string;
  brand?: string | null;
  sku?: string;
  cost: number;
  price: number;
  installHours: number;
  warrantyText?: string | null;
  bom?: { partId: string; qty: number }[];
};
export type Pricebook = {
  parts: Record<string, PricebookPart>;
  services: Record<string, PricebookService>;
  models: Record<string, PricebookModel>;
};

/** {partId: qty}. qty ≤ 0 or missing parts are ignored. */
export type RepairSelection = Record<string, number>;

export type EstimateLineInput =
  | { kind: "assembly"; modelId: string; mode: "full" | "repair"; parts?: RepairSelection | null }
  | { kind: "part"; partId: string; qty: number }
  | { kind: "service"; serviceId: string; qty?: number | null };

export type LineAmounts = {
  price: number;
  cost: number;
  /** Taxable materials (before discount). */
  materials: number;
  hours: number;
  /** Repair components counted (repair lines only). */
  count?: number;
  /** True when the referenced pricebook item is missing (line prices as 0). */
  missing?: boolean;
};

export type OptionTotals = {
  subtotal: number;
  discount: number;
  net: number;
  tax: number;
  total: number;
  cost: number;
  profit: number;
  /** Fraction; 0 when net ≤ 0. */
  margin: number;
  hours: number;
  materials: number;
};

const ZERO: LineAmounts = { price: 0, cost: 0, materials: 0, hours: 0 };

function n(value: unknown): number {
  const x = typeof value === "number" ? value : Number(value);
  return Number.isFinite(x) ? x : 0;
}

/** Round to cents (half away from zero), avoiding 1.005-style float drift. */
export function roundMoney(value: number): number {
  const x = n(value);
  const sign = x < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;
}

/** Round a 0–100 percent to 1 decimal (half away from zero). */
export function roundPercent1(value: number): number {
  const x = n(value);
  const sign = x < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(x) * 10 + 1e-7)) / 10;
}

export function clampDiscountPct(pct: unknown): number {
  const x = n(pct);
  if (x < 0) return 0;
  if (x > MAX_DISCOUNT_PCT) return MAX_DISCOUNT_PCT;
  return x;
}

/** Prototype `_`: labor hours for a part at qty. "lb" parts are flat per line. */
export function partLaborHours(part: Pick<PricebookPart, "laborHours" | "unit">, qty: number): number {
  const q = n(qty);
  if (!(q > 0)) return 0;
  return part.unit === "lb" ? n(part.laborHours) : n(part.laborHours) * q;
}

/** Prototype `W`: replace the whole unit. */
export function assemblyFullAmounts(model: PricebookModel, s: PricingSettings): LineAmounts {
  const hrs = n(model.installHours);
  return {
    price: n(model.price) + hrs * n(s.laborRate),
    cost: n(model.cost) + hrs * n(s.laborCost),
    materials: n(model.price),
    hours: hrs,
  };
}

/** Prototype `Y`: sum of selected components (BOM or not) with the part rule. */
export function repairPartsAmounts(selection: RepairSelection | null | undefined, pb: Pricebook, s: PricingSettings): LineAmounts & { count: number } {
  let price = 0;
  let cost = 0;
  let materials = 0;
  let hours = 0;
  let count = 0;
  const keys = Object.keys(selection || {});
  for (let i = 0; i < keys.length; i++) {
    const qty = n((selection as RepairSelection)[keys[i]]);
    if (!(qty > 0)) continue;
    const part = pb.parts[keys[i]];
    if (!part) continue;
    const labor = partLaborHours(part, qty);
    price += n(part.price) * qty + labor * n(s.laborRate);
    cost += n(part.cost) * qty + labor * n(s.laborCost);
    materials += n(part.price) * qty;
    hours += labor;
    count++;
  }
  return { price, cost, materials, hours, count };
}

/** Prototype `V`: one estimate line. Missing pricebook items price as 0 with missing: true. */
export function lineAmounts(line: EstimateLineInput, pb: Pricebook, s: PricingSettings): LineAmounts {
  if (line.kind === "assembly") {
    const model = pb.models[line.modelId];
    if (line.mode === "full") {
      if (!model) return { ...ZERO, missing: true };
      return assemblyFullAmounts(model, s);
    }
    return repairPartsAmounts(line.parts, pb, s);
  }
  if (line.kind === "part") {
    if (!pb.parts[line.partId]) return { ...ZERO, missing: true };
    const r = repairPartsAmounts({ [line.partId]: n(line.qty) }, pb, s);
    return { price: r.price, cost: r.cost, materials: r.materials, hours: r.hours };
  }
  if (line.kind === "service") {
    const svc = pb.services[line.serviceId];
    if (!svc) return { ...ZERO, missing: true };
    const qty = n(line.qty) || 1;
    return {
      price: n(svc.price) * qty,
      cost: n(svc.cost) * qty + n(svc.laborHours) * qty * n(s.laborCost),
      materials: 0,
      hours: n(svc.laborHours) * qty,
    };
  }
  return { ...ZERO };
}

/** Prototype `B` from already-computed line amounts (use for snapshots too). */
export function optionTotalsFromAmounts(amounts: LineAmounts[], discountPct: unknown, s: Pick<PricingSettings, "taxRate">): OptionTotals {
  let subtotal = 0;
  let cost = 0;
  let materials = 0;
  let hours = 0;
  for (let i = 0; i < amounts.length; i++) {
    subtotal += n(amounts[i].price);
    cost += n(amounts[i].cost);
    materials += n(amounts[i].materials);
    hours += n(amounts[i].hours);
  }
  const pct = clampDiscountPct(discountPct) / 100;
  const discount = subtotal * pct;
  const net = subtotal - discount;
  const tax = materials * (1 - pct) * n(s.taxRate);
  const margin = net > 0 ? (net - cost) / net : 0;
  // Round the parts, then add the rounded parts, so the document always foots to the cent.
  const subtotalR = roundMoney(subtotal);
  const discountR = roundMoney(discount);
  const netR = roundMoney(subtotalR - discountR);
  const taxR = roundMoney(tax);
  const costR = roundMoney(cost);
  return {
    subtotal: subtotalR,
    discount: discountR,
    net: netR,
    tax: taxR,
    total: roundMoney(netR + taxR),
    cost: costR,
    profit: roundMoney(netR - costR),
    margin: margin,
    hours: Math.round(hours * 100) / 100,
    materials: roundMoney(materials),
  };
}

/** Prototype `B`: option totals from lines. */
export function optionTotals(lines: EstimateLineInput[], discountPct: unknown, pb: Pricebook, s: PricingSettings): OptionTotals {
  const amounts: LineAmounts[] = [];
  for (let i = 0; i < lines.length; i++) amounts.push(lineAmounts(lines[i], pb, s));
  return optionTotalsFromAmounts(amounts, discountPct, s);
}

/** Prototype `Mt`: example monthly payment. 0 APR → straight division. Bad input → 0. */
export function monthlyPayment(total: number, apr: number | null | undefined, termMonths: number | null | undefined): number {
  const months = Math.floor(n(termMonths));
  if (!(months > 0) || !(n(total) > 0)) return 0;
  const r = n(apr) / 12;
  if (r === 0) return roundMoney(n(total) / months);
  return roundMoney((n(total) * r) / (1 - Math.pow(1 + r, -months)));
}

/** Prototype `dt`: customer-facing title + detail bullets for a line. */
export function lineDescription(line: EstimateLineInput, pb: Pricebook): { title: string; detail: string[] } {
  if (line.kind === "assembly") {
    const model = pb.models[line.modelId];
    const label = model ? [model.brand || "", model.name].join(" ").trim() : "Equipment";
    if (line.mode === "full") {
      const detail = ["New equipment, installation and start-up"];
      if (model && model.warrantyText) detail.push("Warranty: " + model.warrantyText);
      return { title: "Replace: " + label, detail: detail };
    }
    const detail: string[] = [];
    const keys = Object.keys(line.parts || {});
    for (let i = 0; i < keys.length; i++) {
      const qty = n((line.parts as RepairSelection)[keys[i]]);
      if (!(qty > 0)) continue;
      const part = pb.parts[keys[i]];
      if (!part) continue;
      detail.push(part.unit === "lb" ? part.name + " (" + qty + " lb)" : qty > 1 ? part.name + " x" + qty : part.name);
    }
    return { title: "Repair: " + label, detail: detail.length ? detail : ["No components selected"] };
  }
  if (line.kind === "part") {
    const part = pb.parts[line.partId];
    const qty = n(line.qty);
    return { title: (part ? part.name : "Removed part") + (qty > 1 ? " x" + qty : ""), detail: [] };
  }
  const svc = pb.services[line.serviceId];
  const qty = n(line.qty) || 1;
  return { title: (svc ? svc.name : "Removed service") + (qty > 1 ? " x" + qty : ""), detail: [] };
}

export type MarginTone = "good" | "warn" | "bad";

/** Prototype `it`: good ≥ target; warn ≥ target − 10 pts; bad below. */
export function marginTone(margin: number, targetMargin: number): MarginTone {
  if (margin >= targetMargin) return "good";
  if (margin >= targetMargin - 0.1) return "warn";
  return "bad";
}

export type RepairReplaceAdvice = {
  /** repair price / replacement price (0 when no replacement price). */
  ratio: number;
  /** Equipment age in whole years, or null when the line is not tied to a unit with a year. */
  ageYears: number | null;
  /** age × repair price, or null. */
  ageTimesRepair: number | null;
  leansReplace: boolean;
  overRuleOfThumb: boolean;
};

/**
 * Advice banner for an assembly in repair mode (shown only when repair price > 0).
 * Leans replace when repair ≥ 50% of replacing, or age × repair > $5,000.
 * `currentYear` is passed in (the prototype hard-coded the year; fixed).
 */
export function repairVsReplaceAdvice(input: {
  repairPrice: number;
  replacePrice: number;
  installYear?: number | null;
  currentYear: number;
}): RepairReplaceAdvice | null {
  const repair = n(input.repairPrice);
  if (!(repair > 0)) return null;
  const replace = n(input.replacePrice);
  const ratio = replace > 0 ? repair / replace : 0;
  const year = input.installYear == null ? null : Math.floor(n(input.installYear));
  const age = year && year > 0 ? Math.max(0, Math.floor(n(input.currentYear)) - year) : null;
  const ageTimesRepair = age == null ? null : roundMoney(age * repair);
  const over = ageTimesRepair != null && ageTimesRepair > REPAIR_REPLACE_RULE_OF_THUMB;
  return {
    ratio: ratio,
    ageYears: age,
    ageTimesRepair: ageTimesRepair,
    leansReplace: ratio >= REPAIR_REPLACE_RATIO_THRESHOLD || over,
    overRuleOfThumb: over,
  };
}

export type InvoiceLineDraft = { description: string; qty: number; amount: number; taxable: number; sortOrder: number };
export type InvoiceDraft = {
  lines: InvoiceLineDraft[];
  subtotal: number;
  taxable: number;
  taxRate: number;
  tax: number;
  total: number;
};

/** Sum invoice lines into totals (tax = Σ taxable × taxRate). Use for manual invoices too. */
export function invoiceTotals(lines: Pick<InvoiceLineDraft, "amount" | "taxable">[], taxRate: number): Omit<InvoiceDraft, "lines"> {
  let subtotal = 0;
  let taxable = 0;
  for (let i = 0; i < lines.length; i++) {
    subtotal += n(lines[i].amount);
    taxable += n(lines[i].taxable);
  }
  const subtotalR = roundMoney(subtotal);
  const taxableR = roundMoney(taxable);
  const taxR = roundMoney(taxable * n(taxRate));
  return {
    subtotal: subtotalR,
    taxable: taxableR,
    taxRate: n(taxRate),
    tax: taxR,
    total: roundMoney(subtotalR + taxR),
  };
}

/** Line inputs for snapshot-aware invoicing: when the option was snapped, pass its snap values. */
export type SnappedLine = { title: string; detail: string[]; amounts: LineAmounts; isRepairAssembly: boolean };

/** Build snapped lines from live pricebook values (used by snapshotOption and invoiceFromOption). */
export function snapLines(lines: EstimateLineInput[], pb: Pricebook, s: PricingSettings): SnappedLine[] {
  const out: SnappedLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const d = lineDescription(lines[i], pb);
    out.push({
      title: d.title,
      detail: d.detail,
      amounts: lineAmounts(lines[i], pb, s),
      isRepairAssembly: lines[i].kind === "assembly" && (lines[i] as { mode?: string }).mode !== "full",
    });
  }
  return out;
}

/**
 * Prototype `Tt` from snapped lines: one invoice line per estimate line (repair lines list their
 * components), plus a negative "Discount (n%)" line. Tax = Σ taxable × taxRate.
 */
export function invoiceFromSnappedLines(lines: SnappedLine[], discountPct: unknown, taxRate: number): InvoiceDraft {
  const out: InvoiceLineDraft[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    out.push({
      description: l.title + (l.detail.length && l.isRepairAssembly ? ": " + l.detail.join(", ") : ""),
      qty: 1,
      amount: roundMoney(l.amounts.price),
      taxable: roundMoney(l.amounts.materials),
      sortOrder: i,
    });
  }
  const pctRaw = clampDiscountPct(discountPct);
  const pct = pctRaw / 100;
  if (pct > 0) {
    let amount = 0;
    let taxable = 0;
    for (let i = 0; i < lines.length; i++) {
      amount += n(lines[i].amounts.price);
      taxable += n(lines[i].amounts.materials);
    }
    out.push({
      description: "Discount (" + pctRaw + "%)",
      qty: 1,
      amount: roundMoney(-amount * pct),
      taxable: roundMoney(-taxable * pct),
      sortOrder: out.length,
    });
  }
  const totals = invoiceTotals(out, taxRate);
  return { lines: out, ...totals };
}

/** Prototype `Tt` from live lines. Prefer invoiceFromSnappedLines when the option is snapped. */
export function invoiceFromOption(lines: EstimateLineInput[], discountPct: unknown, pb: Pricebook, s: PricingSettings): InvoiceDraft {
  return invoiceFromSnappedLines(snapLines(lines, pb, s), discountPct, s.taxRate);
}

export type OptionSnapshot = {
  option: {
    snapSubtotal: number;
    snapDiscount: number;
    snapTax: number;
    snapTotal: number;
    snapCost: number;
    snapHours: number;
  };
  lines: {
    snapTitle: string;
    snapDetail: string[];
    snapPrice: number;
    snapCost: number;
    snapMaterials: number;
    snapHours: number;
  }[];
};

/**
 * Price lock for present/sign. D writes these into service_estimate_options.snap_* and
 * service_estimate_lines.snap_* (same order as `lines`) with snapped_at = now(), and from then
 * on reads totals from the snapshot (optionTotalsFromSnapshot) instead of the live pricebook.
 */
export function snapshotOption(lines: EstimateLineInput[], discountPct: unknown, pb: Pricebook, s: PricingSettings): OptionSnapshot {
  const snapped = snapLines(lines, pb, s);
  const totals = optionTotalsFromAmounts(
    snapped.map(function (l) {
      return l.amounts;
    }),
    discountPct,
    s
  );
  return {
    option: {
      snapSubtotal: totals.subtotal,
      snapDiscount: totals.discount,
      snapTax: totals.tax,
      snapTotal: totals.total,
      snapCost: totals.cost,
      snapHours: totals.hours,
    },
    lines: snapped.map(function (l) {
      return {
        snapTitle: l.title,
        snapDetail: l.detail,
        snapPrice: roundMoney(l.amounts.price),
        snapCost: roundMoney(l.amounts.cost),
        snapMaterials: roundMoney(l.amounts.materials),
        snapHours: Math.round(n(l.amounts.hours) * 100) / 100,
      };
    }),
  };
}

/** Rebuild SnappedLine[] from stored snap_* columns (for invoicing a sold, locked option). */
export function snappedLinesFromStored(
  rows: { kind: string; mode?: string | null; snapTitle: string | null; snapDetail: string[] | null; snapPrice: number | null; snapCost: number | null; snapMaterials: number | null; snapHours: number | null }[]
): SnappedLine[] {
  return rows.map(function (r) {
    return {
      title: r.snapTitle || "",
      detail: Array.isArray(r.snapDetail) ? r.snapDetail : [],
      amounts: { price: n(r.snapPrice), cost: n(r.snapCost), materials: n(r.snapMaterials), hours: n(r.snapHours) },
      isRepairAssembly: r.kind === "assembly" && r.mode !== "full",
    };
  });
}

/** Mix label for option cards: "1 replacement + 2 other". */
export function optionMixLabel(lines: EstimateLineInput[]): string {
  let replace = 0;
  let repair = 0;
  let other = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.kind === "assembly" && l.mode === "full") replace++;
    else if (l.kind === "assembly") repair++;
    else other++;
  }
  const parts: string[] = [];
  if (replace) parts.push(replace + " replacement" + (replace > 1 ? "s" : ""));
  if (repair) parts.push(repair + " repair" + (repair > 1 ? "s" : ""));
  if (other) parts.push(other + " other");
  return parts.length ? parts.join(" + ") : "Empty";
}
