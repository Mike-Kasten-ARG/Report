/**
 * Local fixture DTOs for stream D screenshots and ?fixture=1 pages.
 * No database. Numbers come from the shared pricing engine + prototype seed.
 */

import {
  DEFAULT_PRICING_SETTINGS,
  lineAmounts,
  lineDescription,
  monthlyPayment,
  optionMixLabel,
  optionTotals,
  type EstimateLineInput,
} from "./pricing";
import {
  amountsToPrice,
  totalsWithHrs,
  toPricebook,
  type CompanySettings,
  type EstimateDetailDto,
  type EstimateListRow,
  type InvoiceDetailDto,
  type InvoiceListRow,
  type PricingCatalog,
} from "./dView";

export const FIXTURE_SETTINGS: CompanySettings = {
  ...DEFAULT_PRICING_SETTINGS,
  companyName: "Maple Grove Comfort",
  companyPhone: "(555) 010-2200",
  companyEmail: "office@maplegrovecomfort.example",
  companyAddress: "12 Service Park, Maple Grove, NY",
  logoUrl: null,
  estimateTerms: "Workmanship guaranteed. Prices good for 30 days.",
  invoiceTerms: "Due upon completion.",
  timezone: "America/New_York",
  apr: DEFAULT_PRICING_SETTINGS.financeApr || 0.0999,
  termMonths: DEFAULT_PRICING_SETTINGS.financeTermMonths || 60,
};

export const FIXTURE_CATALOG: PricingCatalog = {
  parts: {
    cap: {
      id: "cap",
      sku: "CAP-455-440",
      name: "Dual run capacitor, 45/5 MFD 440V",
      cost: 14,
      price: 165,
      laborHours: 0.5,
      unit: null,
    },
    con: {
      id: "con",
      sku: "CON-2P-30",
      name: "Contactor, 2-pole 30A 24V coil",
      cost: 18,
      price: 175,
      laborHours: 0.5,
      unit: null,
    },
    cfm: {
      id: "cfm",
      sku: "MTR-CF-14",
      name: "Condenser fan motor, 1/4 HP 825 RPM",
      cost: 92,
      price: 285,
      laborHours: 1,
      unit: null,
    },
    r410: {
      id: "r410",
      sku: "REF-410A",
      name: "R-410A refrigerant",
      cost: 18,
      price: 95,
      laborHours: 0.5,
      unit: "lb",
    },
    cmp: {
      id: "cmp",
      sku: "CMP-SCR-36",
      name: "Scroll compressor, 3-ton R-410A",
      cost: 640,
      price: 1450,
      laborHours: 4,
      unit: null,
    },
    fd: {
      id: "fd",
      sku: "FD-38-LL",
      name: "Filter drier, 3/8 in liquid line",
      cost: 16,
      price: 110,
      laborHours: 0.75,
      unit: null,
    },
  },
  models: {
    ac: {
      id: "ac",
      sku: "TC16-36",
      brand: "ThermaCore",
      name: "3-ton 16 SEER2 condenser",
      cost: 2150,
      price: 5400,
      installHours: 8,
      warrantyText: "10-yr parts, 2-yr labor",
    },
  },
  services: {
    diag: { id: "diag", sku: "SVC-DIAG", name: "Diagnostic service call", cost: 0, price: 89, laborHours: 1 },
    permit: { id: "permit", sku: "SVC-PRMT", name: "Permit and inspection", cost: 95, price: 150, laborHours: 0 },
    haul: {
      id: "haul",
      sku: "SVC-HAUL",
      name: "Remove and dispose of old equipment",
      cost: 30,
      price: 125,
      laborHours: 0.5,
    },
  },
  bom: {
    ac: [
      { partId: "cmp", qty: 1, sortOrder: 0 },
      { partId: "cfm", qty: 1, sortOrder: 1 },
      { partId: "cap", qty: 1, sortOrder: 2 },
      { partId: "con", qty: 1, sortOrder: 3 },
      { partId: "fd", qty: 1, sortOrder: 4 },
      { partId: "r410", qty: 8, sortOrder: 5 },
    ],
  },
};

function asInput(
  line: EstimateLineInput & { id: string; installedEquipmentId?: string | null; qty?: number; parts?: Record<string, number> }
): EstimateLineInput {
  if (line.kind === "assembly") {
    return { kind: "assembly", modelId: line.modelId, mode: line.mode, parts: line.parts || {} };
  }
  if (line.kind === "part") {
    return { kind: "part", partId: line.partId, qty: line.qty || 1 };
  }
  return { kind: "service", serviceId: line.serviceId, qty: line.qty || 1 };
}

function optionFrom(
  id: string,
  name: string,
  discountPct: number,
  lines: Array<EstimateLineInput & { id: string; installedEquipmentId?: string | null; qty?: number; parts?: Record<string, number> }>,
  locked: boolean
) {
  const catalog = FIXTURE_CATALOG;
  const settings = FIXTURE_SETTINGS;
  const pb = toPricebook(catalog);
  const inputs = lines.map(asInput);
  const dtos = lines.map(function (line, index) {
    const input = asInput(line);
    const price = amountsToPrice(lineAmounts(input, pb, settings));
    const copy = lineDescription(input, pb);
    return {
      id: line.id,
      optionId: id,
      kind: line.kind,
      modelId: line.kind === "assembly" ? line.modelId : null,
      installedEquipmentId: line.installedEquipmentId || null,
      mode: line.kind === "assembly" ? line.mode : null,
      partId: line.kind === "part" ? line.partId : null,
      serviceId: line.kind === "service" ? line.serviceId : null,
      qty: line.qty || 1,
      sortOrder: index,
      parts: line.parts || {},
      price: price,
      copy: copy,
      locked: locked,
      snapTitle: copy.title,
      snapDetail: copy.detail,
      snapPrice: price.price,
      snapCost: price.cost,
      snapMaterials: price.materials,
      snapHours: price.hrs,
    };
  });
  const totals = totalsWithHrs(optionTotals(inputs, discountPct, pb, settings));
  return {
    id: id,
    estimateId: "est-3101",
    name: name,
    discountPct: discountPct,
    sortOrder: 0,
    lines: dtos,
    totals: totals,
    mix: optionMixLabel(inputs),
    locked: locked,
    snappedAt: "2026-11-20T15:00:00.000Z",
  };
}

const repairParts = { cap: 1, con: 1, cfm: 1, r410: 2 };
const majorParts = { cmp: 1, cap: 1, con: 1, cfm: 1, fd: 1, r410: 8 };

export function fixtureEstimate(status: "draft" | "presented" | "sold" = "presented"): EstimateDetailDto {
  const locked = status === "sold";
  const repair = optionFrom(
    "opt-repair",
    "Repair",
    0,
    [
      { id: "l-diag", kind: "service", serviceId: "diag", qty: 1 },
      {
        id: "l-asm",
        kind: "assembly",
        modelId: "ac",
        mode: "repair",
        parts: repairParts,
        installedEquipmentId: "eq-1",
      },
    ],
    locked
  );
  const major = optionFrom(
    "opt-major",
    "Major repair",
    0,
    [
      { id: "l-mdiag", kind: "service", serviceId: "diag", qty: 1 },
      {
        id: "l-masm",
        kind: "assembly",
        modelId: "ac",
        mode: "repair",
        parts: majorParts,
        installedEquipmentId: "eq-1",
      },
    ],
    locked
  );
  major.sortOrder = 1;
  const replace = optionFrom(
    "opt-replace",
    "Replace",
    5,
    [
      { id: "l-full", kind: "assembly", modelId: "ac", mode: "full", parts: {}, installedEquipmentId: "eq-1" },
      { id: "l-permit", kind: "service", serviceId: "permit", qty: 1 },
      { id: "l-haul", kind: "service", serviceId: "haul", qty: 1 },
    ],
    locked
  );
  replace.sortOrder = 2;
  return {
    id: "est-3101",
    number: 3101,
    jobId: "job-1042",
    name: "AC not cooling",
    status: status,
    soldOptionId: status === "sold" ? "opt-repair" : null,
    signedBy: status === "sold" ? "Rosa Alvarez" : null,
    signedAt: status === "sold" ? "2026-11-20T16:12:00.000Z" : null,
    signatureIp: status === "sold" ? "203.0.113.44" : null,
    declinedAt: null,
    presentedAt: status === "draft" ? null : "2026-11-20T15:00:00.000Z",
    createdBy: "dana",
    createdAt: "2026-11-20T12:00:00.000Z",
    updatedAt: "2026-11-20T15:00:00.000Z",
    options: [repair, major, replace],
    job: {
      id: "job-1042",
      number: 1042,
      summary: "AC not cooling, outdoor fan not spinning",
      jobType: "Repair",
      status: "done",
      customerId: "c1",
      customerName: "Rosa Alvarez",
      customerPhone: "(555) 201-4410",
      customerEmail: "rosa.alvarez@example.com",
      locationId: "l1",
      locationLabel: "Home",
      address: "418 Birchwood Ln",
      city: "Maple Grove",
      state: "NY",
      zip: "14120",
      installedEquipment: [
        {
          id: "eq-1",
          modelId: "ac",
          description: "ThermaCore 3-ton 16 SEER2 condenser",
          installYear: 2014,
          serial: "TC3614A88213",
          whereInstalled: "Side yard",
          model: FIXTURE_CATALOG.models.ac,
        },
      ],
    },
    invoiceId: null,
    invoiceNumber: null,
  };
}

export function fixtureEstimateList(): EstimateListRow[] {
  const est = fixtureEstimate("presented");
  return [
    {
      id: est.id,
      number: est.number,
      name: est.name,
      status: "presented",
      jobId: est.jobId,
      jobNumber: 1042,
      customerId: "c1",
      customerName: "Rosa Alvarez",
      optionSummaries: est.options.map(function (o) {
        return { name: o.name, mix: o.mix, total: o.totals.total };
      }),
      rangeMin: est.options[0].totals.total,
      rangeMax: est.options[2].totals.total,
      soldTotal: null,
      presentedAt: est.presentedAt,
      signedBy: null,
      signedAt: null,
      createdAt: est.createdAt,
    },
    {
      id: "est-3102",
      number: 3102,
      name: "Water heater pilot",
      status: "sold",
      jobId: "job-1044",
      jobNumber: 1044,
      customerId: "c3",
      customerName: "Glen & Marcy Hoffman",
      optionSummaries: [
        { name: "Repair", mix: "1 repair + 1 other", total: 536.94 },
        { name: "Replace", mix: "1 replacement + 1 other", total: 2657 },
      ],
      rangeMin: 536.94,
      rangeMax: 2657,
      soldTotal: 536.94,
      presentedAt: "2026-11-20T12:00:00.000Z",
      signedBy: "Marcy Hoffman",
      signedAt: "2026-11-20T12:30:00.000Z",
      createdAt: "2026-11-19T12:00:00.000Z",
    },
    {
      id: "est-3103",
      number: 3103,
      name: "Sanctuary furnaces",
      status: "draft",
      jobId: "job-1046",
      jobNumber: 1046,
      customerId: "c5",
      customerName: "Brookfield Community Church",
      optionSummaries: [
        { name: "Repair both", mix: "2 repairs", total: 2293 },
        { name: "Replace both", mix: "2 replacements + 2 other", total: 8536 },
      ],
      rangeMin: 2293,
      rangeMax: 8536,
      soldTotal: null,
      presentedAt: null,
      signedBy: null,
      signedAt: null,
      createdAt: "2026-11-18T12:00:00.000Z",
    },
  ];
}

export function fixtureInvoice(partial = true): InvoiceDetailDto {
  const est = fixtureEstimate("sold");
  const repair = est.options[0];
  const lines = [
    { id: "il1", description: "Diagnostic service call", qty: 1, amount: 89, taxable: 0, sortOrder: 0 },
    {
      id: "il2",
      description: "Repair: ThermaCore 3-ton 16 SEER2 condenser: Dual run capacitor, 45/5 MFD 440V, Contactor, 2-pole 30A 24V coil, Condenser fan motor, 1/4 HP 825 RPM, R-410A refrigerant (2 lb)",
      qty: 1,
      amount: repair.lines[1].price.price,
      taxable: repair.lines[1].price.materials,
      sortOrder: 1,
    },
  ];
  const subtotal = lines[0].amount + lines[1].amount;
  const taxable = lines[1].taxable;
  const tax = taxable * FIXTURE_SETTINGS.taxRate;
  const total = subtotal + tax;
  const paidTotal = partial ? 500 : 0;
  return {
    id: "inv-5518",
    number: 5518,
    jobId: "job-1042",
    jobNumber: 1042,
    customerId: "c1",
    customerName: "Rosa Alvarez",
    customerPhone: "(555) 201-4410",
    customerEmail: "rosa.alvarez@example.com",
    locationId: "l1",
    address: "418 Birchwood Ln",
    city: "Maple Grove",
    estimateId: "est-3101",
    estimateNumber: 3101,
    optionName: "Repair",
    invoiceDate: "2026-11-20",
    dueDate: "2026-11-20",
    status: partial ? "partial" : "unpaid",
    subtotal: subtotal,
    taxable: taxable,
    taxRate: FIXTURE_SETTINGS.taxRate,
    tax: tax,
    total: total,
    paidTotal: paidTotal,
    balance: total - paidTotal,
    paidOn: null,
    signedBy: "Rosa Alvarez",
    lines: lines,
    payments: partial
      ? [
          {
            id: "pay-1",
            invoiceId: "inv-5518",
            amount: 500,
            method: "card",
            methodLabel: "Card (external)",
            reference: "terminal-17",
            receivedOn: "2026-11-20",
            createdBy: "dana",
            createdAt: "2026-11-20T17:00:00.000Z",
            voidedAt: null,
          },
        ]
      : [],
    company: FIXTURE_SETTINGS,
  };
}

export function fixtureInvoiceList(): InvoiceListRow[] {
  const inv = fixtureInvoice(true);
  return [
    {
      id: inv.id,
      number: inv.number,
      jobId: inv.jobId,
      jobNumber: inv.jobNumber,
      customerId: inv.customerId,
      customerName: inv.customerName,
      invoiceDate: inv.invoiceDate,
      total: inv.total,
      paidTotal: inv.paidTotal,
      balance: inv.balance,
      status: inv.status,
    },
    {
      id: "inv-5520",
      number: 5520,
      jobId: null,
      jobNumber: null,
      customerId: "c2",
      customerName: "Harbor View Dental",
      invoiceDate: "2026-11-19",
      total: 387,
      paidTotal: 0,
      balance: 387,
      status: "unpaid",
    },
    {
      id: "inv-5519",
      number: 5519,
      jobId: "job-1043",
      jobNumber: 1043,
      customerId: "c4",
      customerName: "Lakeside Bistro",
      invoiceDate: "2026-11-18",
      total: 788,
      paidTotal: 0,
      balance: 788,
      status: "unpaid",
    },
    {
      id: "inv-5517",
      number: 5517,
      jobId: null,
      jobNumber: null,
      customerId: "c8",
      customerName: "Owen Brightman",
      invoiceDate: "2026-11-17",
      total: 299,
      paidTotal: 299,
      balance: 0,
      status: "paid",
    },
  ];
}

export function fixtureMonthly(total: number): number {
  return monthlyPayment(total, FIXTURE_SETTINGS.financeApr, FIXTURE_SETTINGS.financeTermMonths);
}
