/**
 * AskMike Service estimates store (stream D).
 * Tenant-scoped service_* only. Prices lock on present/sign via snap_* columns.
 */

import {
  DEFAULT_PRICING_SETTINGS,
  clampDiscountPct,
  lineAmounts,
  lineDescription,
  optionMixLabel,
  optionTotals,
  optionTotalsFromAmounts,
  roundMoney,
  snapshotOption,
  type EstimateLineInput,
  type OptionTotals,
  type PricebookModel,
  type PricebookPart,
  type PricebookService,
  type PricingSettings,
} from "./pricing";
import type { AssemblyMode, EstimateLineKind, EstimateStatus } from "./types";
import { serviceClientError, serviceTenantSql } from "./db";
import {
  amountsToPrice,
  estimateLocked,
  pricesAreSnapped,
  toPricebook,
  totalsWithHrs,
  type CompanySettings,
  type EstimateDetailDto,
  type EstimateJobContext,
  type EstimateLineDto,
  type EstimateListRow,
  type EstimateOptionDto,
  type InstalledEquipmentDto,
  type LineCopy,
  type LinePrice,
  type PricingCatalog,
} from "./dView";
import {
  casTimestamp,
  getSql,
  iso,
  jsonParse,
  newServiceId,
  nextNumber,
  num,
  requireUuid,
  requireUuidParam,
  text,
  ymd,
} from "./dSql";
import { pushOwnAssignedJob, pushOwnJobExists } from "./techScope";

function asStatus(value: unknown): EstimateStatus {
  const raw = String(value || "");
  if (raw === "presented" || raw === "sold" || raw === "declined") return raw;
  return "draft";
}

function asKind(value: unknown): EstimateLineKind {
  const raw = String(value || "");
  if (raw === "part" || raw === "service" || raw === "assembly") return raw;
  throw serviceClientError(400, "kind must be assembly, part, or service");
}

function asMode(value: unknown): AssemblyMode | null {
  if (value == null || value === "") return null;
  const raw = String(value);
  if (raw === "full" || raw === "repair") return raw;
  throw serviceClientError(400, "mode must be full or repair");
}

export async function loadSettings(tenantId: string): Promise<CompanySettings> {
  const sql = getSql();
  const rows = await sql("SELECT company_name, company_phone, company_email, company_address, logo_url,\n labor_rate, labor_cost, tax_rate, target_margin, finance_apr, finance_term_months,\n timezone, estimate_terms, invoice_terms\n FROM public.service_settings\n WHERE tenant_id = $1::uuid\n LIMIT 1", [tenantId]);
  const row = rows[0] || {};
  const tenantName = await loadTenantName(tenantId);
  return {
    companyName: text(row.company_name, tenantName || "AskMike Service"),
    companyPhone: text(row.company_phone) || null,
    companyEmail: text(row.company_email) || null,
    companyAddress: text(row.company_address) || null,
    logoUrl: text(row.logo_url) || null,
    laborRate: num(row.labor_rate, DEFAULT_PRICING_SETTINGS.laborRate),
    laborCost: num(row.labor_cost, DEFAULT_PRICING_SETTINGS.laborCost),
    taxRate: num(row.tax_rate, DEFAULT_PRICING_SETTINGS.taxRate),
    targetMargin: num(row.target_margin, DEFAULT_PRICING_SETTINGS.targetMargin),
    financeApr: num(row.finance_apr, DEFAULT_PRICING_SETTINGS.financeApr || 0.0999),
    financeTermMonths: num(row.finance_term_months, DEFAULT_PRICING_SETTINGS.financeTermMonths || 60) || 60,
    apr: num(row.finance_apr, DEFAULT_PRICING_SETTINGS.financeApr || 0.0999),
    termMonths: num(row.finance_term_months, DEFAULT_PRICING_SETTINGS.financeTermMonths || 60) || 60,
    timezone: text(row.timezone, "America/New_York"),
    estimateTerms: text(row.estimate_terms) || null,
    invoiceTerms: text(row.invoice_terms) || null,
  };
}

async function loadTenantName(tenantId: string): Promise<string> {
  try {
    const sql = getSql();
    const rows = await sql("SELECT name FROM public.tenants WHERE id = $1::uuid LIMIT 1", [tenantId]);
    return text(rows[0] && rows[0].name);
  } catch {
    return "";
  }
}

export async function loadCatalog(tenantId: string): Promise<PricingCatalog> {
  const sql = getSql();
  const partRows = await sql("SELECT id, sku, name, cost, price, labor_hours, unit, category, warranty_months\n FROM public.service_parts\n WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [tenantId]);
  const modelRows = await sql("SELECT id, sku, brand, name, cost, price, install_hours, warranty_text\n FROM public.service_equipment_models\n WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [tenantId]);
  const serviceRows = await sql("SELECT id, sku, name, cost, price, labor_hours\n FROM public.service_services\n WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [tenantId]);
  const parts: Record<string, PricebookPart> = {};
  for (let i = 0; i < partRows.length; i++) {
    const r = partRows[i];
    const id = String(r.id);
    parts[id] = {
      id: id,
      sku: text(r.sku),
      name: text(r.name),
      cost: num(r.cost),
      price: num(r.price),
      laborHours: num(r.labor_hours),
      unit: text(r.unit) === "lb" ? "lb" : null,
    };
  }
  const models: Record<string, PricebookModel> = {};
  for (let i = 0; i < modelRows.length; i++) {
    const r = modelRows[i];
    const id = String(r.id);
    models[id] = {
      id: id,
      sku: text(r.sku),
      brand: text(r.brand) || null,
      name: text(r.name),
      cost: num(r.cost),
      price: num(r.price),
      installHours: num(r.install_hours),
      warrantyText: text(r.warranty_text) || null,
    };
  }
  const services: Record<string, PricebookService> = {};
  for (let i = 0; i < serviceRows.length; i++) {
    const r = serviceRows[i];
    const id = String(r.id);
    services[id] = {
      id: id,
      sku: text(r.sku),
      name: text(r.name),
      cost: num(r.cost),
      price: num(r.price),
      laborHours: num(r.labor_hours),
    };
  }
  const bomRows = await sql("SELECT model_id, part_id, qty, sort_order\n FROM public.service_model_bom\n WHERE tenant_id = $1::uuid\n ORDER BY sort_order", [tenantId]);
  const bom: Record<string, { partId: string; qty: number; sortOrder: number }[]> = {};
  for (let i = 0; i < bomRows.length; i++) {
    const modelId = String(bomRows[i].model_id);
    if (!bom[modelId]) bom[modelId] = [];
    bom[modelId].push({
      partId: String(bomRows[i].part_id),
      qty: num(bomRows[i].qty, 1),
      sortOrder: num(bomRows[i].sort_order),
    });
  }
  return { parts: parts, models: models, services: services, bom: bom };
}

async function loadLinePartsMap(
  tenantId: string,
  lineIds: string[]
): Promise<Record<string, Record<string, number>>> {
  const out: Record<string, Record<string, number>> = {};
  if (!lineIds.length) return out;
  const sql = getSql();
  const rows = await sql(
    "SELECT p.line_id, p.part_id, p.qty\n FROM public.service_estimate_line_parts p\n WHERE " +
      serviceTenantSql("p", "$1") +
      " AND p.line_id = ANY($2::uuid[])",
    [tenantId, lineIds]
  );
  const want: Record<string, boolean> = {};
  for (let i = 0; i < lineIds.length; i++) want[lineIds[i]] = true;
  for (let i = 0; i < rows.length; i++) {
    const lineId = String(rows[i].line_id);
    if (!want[lineId]) continue;
    if (!out[lineId]) out[lineId] = {};
    out[lineId][String(rows[i].part_id)] = num(rows[i].qty);
  }
  return out;
}

function pricedFromRow(row: Record<string, unknown>, parts: Record<string, number>): EstimateLineInput & {
  modelId?: string | null;
  partId?: string | null;
  serviceId?: string | null;
  mode?: AssemblyMode | null;
  parts?: Record<string, number> | null;
  qty?: number | null;
} {
  const kind = asKind(row.kind);
  const mode = row.mode ? asMode(row.mode) : null;
  if (kind === "assembly") {
    return {
      kind: "assembly",
      modelId: row.model_id ? String(row.model_id) : "",
      mode: mode === "full" ? "full" : "repair",
      parts: parts,
    };
  }
  if (kind === "part") {
    return { kind: "part", partId: row.part_id ? String(row.part_id) : "", qty: num(row.qty, 1) };
  }
  return { kind: "service", serviceId: row.service_id ? String(row.service_id) : "", qty: num(row.qty, 1) };
}

function asLineInput(line: EstimateLineInput): EstimateLineInput {
  return line;
}

function lineDtoFromRow(
  row: Record<string, unknown>,
  parts: Record<string, number>,
  catalog: PricingCatalog,
  settings: PricingSettings,
  locked: boolean,
  useSnap: boolean
): EstimateLineDto {
  const pricedLine = pricedFromRow(row, parts);
  const pb = toPricebook(catalog);
  const liveAmt = lineAmounts(asLineInput(pricedLine), pb, settings);
  const live = amountsToPrice(liveAmt);
  const liveCopy = lineDescription(asLineInput(pricedLine), pb);
  const snapPrice = row.snap_price == null ? null : num(row.snap_price);
  const price: LinePrice =
    useSnap && snapPrice != null
      ? {
          price: snapPrice,
          cost: num(row.snap_cost),
          materials: num(row.snap_materials),
          hrs: num(row.snap_hours),
        }
      : live;
  const snapDetail = jsonParse<string[]>(row.snap_detail, []);
  const copy: LineCopy =
    useSnap && row.snap_title
      ? { title: String(row.snap_title), detail: Array.isArray(snapDetail) ? snapDetail : [] }
      : liveCopy;
  return {
    id: String(row.id),
    optionId: String(row.option_id),
    kind: pricedLine.kind,
    modelId: pricedLine.kind === "assembly" ? pricedLine.modelId || null : null,
    installedEquipmentId: row.installed_equipment_id ? String(row.installed_equipment_id) : null,
    mode: pricedLine.kind === "assembly" ? pricedLine.mode : null,
    partId: pricedLine.kind === "part" ? pricedLine.partId : null,
    serviceId: pricedLine.kind === "service" ? pricedLine.serviceId : null,
    qty: num(row.qty, 1),
    sortOrder: num(row.sort_order),
    parts: parts,
    price: price,
    copy: copy,
    locked: locked,
    snapTitle: row.snap_title == null ? null : String(row.snap_title),
    snapDetail: row.snap_detail == null ? null : snapDetail,
    snapPrice: snapPrice,
    snapCost: row.snap_cost == null ? null : num(row.snap_cost),
    snapMaterials: row.snap_materials == null ? null : num(row.snap_materials),
    snapHours: row.snap_hours == null ? null : num(row.snap_hours),
  };
}

function optionTotalsFromLines(
  option: { discountPct: number; lines: EstimateLineDto[]; snappedAt: string | null },
  catalog: PricingCatalog,
  settings: PricingSettings,
  useSnap: boolean
): OptionTotals & { hrs: number } {
  if (useSnap && option.snappedAt) {
    return totalsWithHrs(
      optionTotalsFromAmounts(
        option.lines.map(function (line) {
          return { price: line.price.price, cost: line.price.cost, materials: line.price.materials, hours: line.price.hrs };
        }),
        option.discountPct,
        settings
      )
    );
  }
  return totalsWithHrs(
    optionTotals(
      option.lines.map(dtoToInput),
      option.discountPct,
      toPricebook(catalog),
      settings
    )
  );
}

function dtoToInput(line: {
  kind: string;
  modelId?: string | null;
  partId?: string | null;
  serviceId?: string | null;
  mode?: string | null;
  parts?: Record<string, number> | null;
  qty?: number | null;
}): EstimateLineInput {
  if (line.kind === "assembly") {
    return {
      kind: "assembly",
      modelId: String(line.modelId || ""),
      mode: line.mode === "full" ? "full" : "repair",
      parts: line.parts || {},
    };
  }
  if (line.kind === "part") {
    return { kind: "part", partId: String(line.partId || ""), qty: line.qty || 1 };
  }
  return { kind: "service", serviceId: String(line.serviceId || ""), qty: line.qty || 1 };
}

export async function listEstimates(
  tenantId: string,
  jobId?: string | null,
  techId?: string | null
): Promise<EstimateListRow[]> {
  const sql = getSql();
  const listParams: unknown[] = [tenantId];
  const jobFilter = jobId || null;
  if (jobFilter) listParams.push(jobFilter);
  const ownJob = pushOwnAssignedJob("j", techId, listParams);
  const rows = jobFilter
    ? await sql("SELECT e.id, e.number, e.name, e.status, e.job_id, e.presented_at, e.signed_by, e.signed_at, e.created_at,\n e.sold_option_id,\n j.number AS job_number, c.id AS customer_id, c.name AS customer_name\n FROM public.service_estimates e\n JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id\n JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = e.tenant_id\n WHERE e.tenant_id = $1::uuid AND e.deleted_at IS NULL AND e.job_id = $2::uuid" + ownJob + "\n ORDER BY e.number DESC", listParams)
    : await sql("SELECT e.id, e.number, e.name, e.status, e.job_id, e.presented_at, e.signed_by, e.signed_at, e.created_at,\n e.sold_option_id,\n j.number AS job_number, c.id AS customer_id, c.name AS customer_name\n FROM public.service_estimates e\n JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id\n JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = e.tenant_id\n WHERE e.tenant_id = $1::uuid AND e.deleted_at IS NULL" + ownJob + "\n ORDER BY e.number DESC", listParams);
  if (!rows.length) return [];
  const catalog = await loadCatalog(tenantId);
  const settings = await loadSettings(tenantId);
  const ids = rows.map(function (r) {
    return String(r.id);
  });
  const optionParams: unknown[] = [tenantId];
  if (jobFilter) optionParams.push(jobFilter);
  const ownOpt = pushOwnJobExists("e", techId, optionParams);
  const optionRows = jobFilter
    ? await sql(
        "SELECT o.* FROM public.service_estimate_options o\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = o.tenant_id\n WHERE " +
          serviceTenantSql("o", "$1") +
          " AND e.job_id = $2::uuid AND e.deleted_at IS NULL" +
          ownOpt +
          "\n ORDER BY o.sort_order, o.created_at",
        optionParams
      )
    : await sql(
        "SELECT o.* FROM public.service_estimate_options o\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = o.tenant_id\n WHERE " +
          serviceTenantSql("o", "$1") +
          " AND e.deleted_at IS NULL" +
          ownOpt +
          "\n ORDER BY o.sort_order, o.created_at",
        optionParams
      );
  const idSet: Record<string, boolean> = {};
  for (let i = 0; i < ids.length; i++) idSet[ids[i]] = true;
  const scopedOptions = optionRows.filter(function (r) {
    return !!idSet[String(r.estimate_id)];
  });
  const optionIds = scopedOptions.map(function (r) {
    return String(r.id);
  });
  const lineRows = optionIds.length
    ? await sql(
        "SELECT l.* FROM public.service_estimate_lines l\n WHERE " +
          serviceTenantSql("l", "$1") +
          " AND l.option_id = ANY($2::uuid[])\n ORDER BY l.sort_order, l.created_at",
        [tenantId, optionIds]
      )
    : [];
  const lineIds = lineRows.map(function (r) {
    return String(r.id);
  });
  const partsMap = await loadLinePartsMap(tenantId, lineIds);
  const linesByOption: Record<string, EstimateLineDto[]> = {};
  for (let i = 0; i < lineRows.length; i++) {
    const optionId = String(lineRows[i].option_id);
    if (!linesByOption[optionId]) linesByOption[optionId] = [];
    linesByOption[optionId].push(
      lineDtoFromRow(lineRows[i], partsMap[String(lineRows[i].id)] || {}, catalog, settings, false, false)
    );
  }
  const optionsByEst: Record<string, EstimateOptionDto[]> = {};
  for (let i = 0; i < scopedOptions.length; i++) {
    const r = scopedOptions[i];
    const estimateId = String(r.estimate_id);
    const statusRow = rows.find(function (est) {
      return String(est.id) === estimateId;
    });
    const status = asStatus(statusRow && statusRow.status);
    const useSnap = pricesAreSnapped(status, iso(r.snapped_at));
    const liveLines = linesByOption[String(r.id)] || [];
    const dtoLines = useSnap ? hydrateSnapLines(liveLines, true) : liveLines;
    const totals = optionTotalsFromLines(
      { discountPct: num(r.discount_pct), lines: dtoLines, snappedAt: iso(r.snapped_at) },
      catalog,
      settings,
      useSnap
    );
    if (useSnap && r.snap_total != null) {
      totals.subtotal = num(r.snap_subtotal, totals.subtotal);
      totals.discount = num(r.snap_discount, totals.discount);
      totals.tax = num(r.snap_tax, totals.tax);
      totals.total = num(r.snap_total, totals.total);
      totals.cost = num(r.snap_cost, totals.cost);
      totals.hrs = num(r.snap_hours, totals.hrs);
      totals.net = totals.subtotal - totals.discount;
      totals.profit = totals.net - totals.cost;
      totals.margin = totals.net > 0 ? totals.profit / totals.net : 0;
    }
    const dto: EstimateOptionDto = {
      id: String(r.id),
      estimateId: estimateId,
      name: text(r.name),
      discountPct: num(r.discount_pct),
      sortOrder: num(r.sort_order),
      lines: dtoLines,
      totals: totals,
      mix: optionMixLabel(dtoLines.map(dtoToInput)),
      locked: estimateLocked(status),
      snappedAt: iso(r.snapped_at),
    };
    if (!optionsByEst[estimateId]) optionsByEst[estimateId] = [];
    optionsByEst[estimateId].push(dto);
  }
  return rows.map(function (r) {
    const status = asStatus(r.status);
    const options = optionsByEst[String(r.id)] || [];
    let rangeMin: number | null = null;
    let rangeMax: number | null = null;
    let soldTotal: number | null = null;
    for (let i = 0; i < options.length; i++) {
      const total = options[i].totals.total;
      if (rangeMin == null || total < rangeMin) rangeMin = total;
      if (rangeMax == null || total > rangeMax) rangeMax = total;
      if (r.sold_option_id && String(options[i].id) === String(r.sold_option_id)) soldTotal = total;
    }
    return {
      id: String(r.id),
      number: num(r.number),
      name: text(r.name),
      status: status,
      jobId: String(r.job_id),
      jobNumber: r.job_number == null ? null : num(r.job_number),
      customerId: r.customer_id ? String(r.customer_id) : null,
      customerName: text(r.customer_name),
      optionSummaries: options.map(function (o) {
        return { name: o.name, mix: o.mix, total: o.totals.total };
      }),
      rangeMin: rangeMin,
      rangeMax: rangeMax,
      soldTotal: soldTotal,
      presentedAt: iso(r.presented_at),
      signedBy: text(r.signed_by) || null,
      signedAt: iso(r.signed_at),
      createdAt: iso(r.created_at) || "",
    };
  });
}

function hydrateSnapLines(lines: EstimateLineDto[], locked: boolean): EstimateLineDto[] {
  return lines.map(function (line) {
    if (line.snapPrice == null) return { ...line, locked: locked };
    return {
      ...line,
      locked: locked,
      price: {
        price: line.snapPrice,
        cost: line.snapCost || 0,
        materials: line.snapMaterials || 0,
        hrs: line.snapHours || 0,
      },
      copy: line.snapTitle ? { title: line.snapTitle, detail: line.snapDetail || [] } : line.copy,
    };
  });
}

export async function getEstimate(
  tenantId: string,
  estimateId: string,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const id = requireUuid(estimateId, "Estimate not found");
  const sql = getSql();
  const getParams: unknown[] = [tenantId, id];
  const ownJob = pushOwnAssignedJob("j", techId, getParams);
  const rows = await sql("SELECT e.*, j.number AS job_number, j.summary AS job_summary, j.job_type, j.status AS job_status,\n j.customer_id, j.location_id,\n c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,\n loc.label AS location_label, loc.address, loc.city, loc.state, loc.zip\n FROM public.service_estimates e\n JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id\n JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = e.tenant_id\n JOIN public.service_locations loc ON loc.id = j.location_id AND loc.tenant_id = e.tenant_id\n WHERE " + serviceTenantSql("e", "$1") + " AND e.id = $2::uuid AND e.deleted_at IS NULL" + ownJob + "\n LIMIT 1", getParams);
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  const e = rows[0];
  const status = asStatus(e.status);
  const catalog = await loadCatalog(tenantId);
  const settings = await loadSettings(tenantId);
  const optionRows = await sql(
    "SELECT o.* FROM public.service_estimate_options o\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.estimate_id = $2::uuid\n ORDER BY o.sort_order, o.created_at",
    [tenantId, id]
  );
  const optionIds = optionRows.map(function (r) {
    return String(r.id);
  });
  const lineRows = optionIds.length
    ? await sql(
        "SELECT l.* FROM public.service_estimate_lines l\n WHERE " +
          serviceTenantSql("l", "$1") +
          " AND l.option_id = ANY($2::uuid[])\n ORDER BY l.sort_order, l.created_at",
        [tenantId, optionIds]
      )
    : [];
  const partsMap = await loadLinePartsMap(
    tenantId,
    lineRows.map(function (r) {
      return String(r.id);
    })
  );
  const useSnap = pricesAreSnapped(status, optionRows.some(function (r) {
    return r.snapped_at != null;
  }) ? "1" : null);
  const linesByOption: Record<string, EstimateLineDto[]> = {};
  for (let i = 0; i < lineRows.length; i++) {
    const optionId = String(lineRows[i].option_id);
    if (!linesByOption[optionId]) linesByOption[optionId] = [];
    linesByOption[optionId].push(
      lineDtoFromRow(
        lineRows[i],
        partsMap[String(lineRows[i].id)] || {},
        catalog,
        settings,
        estimateLocked(status),
        useSnap && lineRows[i].snap_price != null
      )
    );
  }
  const options: EstimateOptionDto[] = optionRows.map(function (r) {
    const lines = linesByOption[String(r.id)] || [];
    const snapped = useSnap && r.snapped_at != null;
    const totals = optionTotalsFromLines(
      { discountPct: num(r.discount_pct), lines: lines, snappedAt: iso(r.snapped_at) },
      catalog,
      settings,
      snapped
    );
    if (snapped && r.snap_total != null) {
      totals.subtotal = num(r.snap_subtotal, totals.subtotal);
      totals.discount = num(r.snap_discount, totals.discount);
      totals.tax = num(r.snap_tax, totals.tax);
      totals.total = num(r.snap_total, totals.total);
      totals.cost = num(r.snap_cost, totals.cost);
      totals.hrs = num(r.snap_hours, totals.hrs);
      totals.net = totals.subtotal - totals.discount;
      totals.profit = totals.net - totals.cost;
      totals.margin = totals.net > 0 ? totals.profit / totals.net : 0;
    }
    return {
      id: String(r.id),
      estimateId: estimateId,
      name: text(r.name),
      discountPct: num(r.discount_pct),
      sortOrder: num(r.sort_order),
      lines: lines,
      totals: totals,
      mix: optionMixLabel(lines.map(dtoToInput)),
      locked: estimateLocked(status),
      snappedAt: iso(r.snapped_at),
    };
  });
  const job = await loadJobContext(tenantId, String(e.job_id), catalog);
  const invoiceRows = await sql("SELECT id, number FROM public.service_invoices\n WHERE tenant_id = $1::uuid AND estimate_id = $2::uuid AND voided_at IS NULL\n ORDER BY number DESC LIMIT 1", [tenantId, estimateId]);
  return {
    id: String(e.id),
    number: num(e.number),
    jobId: String(e.job_id),
    name: text(e.name),
    status: status,
    soldOptionId: e.sold_option_id ? String(e.sold_option_id) : null,
    signedBy: text(e.signed_by) || null,
    signedAt: iso(e.signed_at),
    signatureIp: text(e.signature_ip) || null,
    declinedAt: iso(e.declined_at),
    presentedAt: iso(e.presented_at),
    createdBy: text(e.created_by) || null,
    createdAt: iso(e.created_at) || "",
    updatedAt: iso(e.updated_at) || "",
    options: options,
    job: job,
    invoiceId: invoiceRows[0] ? String(invoiceRows[0].id) : null,
    invoiceNumber: invoiceRows[0] ? num(invoiceRows[0].number) : null,
  };
}

export async function loadJobContext(
  tenantId: string,
  jobId: string,
  catalog?: PricingCatalog
): Promise<EstimateJobContext | null> {
  const sql = getSql();
  const rows = await sql("SELECT j.id, j.number, j.summary, j.job_type, j.status, j.customer_id, j.location_id,\n c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,\n loc.label AS location_label, loc.address, loc.city, loc.state, loc.zip\n FROM public.service_jobs j\n JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = j.tenant_id\n JOIN public.service_locations loc ON loc.id = j.location_id AND loc.tenant_id = j.tenant_id\n WHERE j.tenant_id = $1::uuid AND j.id = $2::uuid AND j.deleted_at IS NULL\n LIMIT 1", [tenantId, jobId]);
  if (!rows[0]) return null;
  const r = rows[0];
  const models = catalog || (await loadCatalog(tenantId));
  const equipRows = await sql("SELECT id, model_id, description, install_year, serial, where_installed\n FROM public.service_installed_equipment\n WHERE tenant_id = $1::uuid AND location_id = $2::uuid AND deleted_at IS NULL\n ORDER BY created_at", [tenantId, String(r.location_id)]);
  const installed: InstalledEquipmentDto[] = equipRows.map(function (eq) {
    const modelId = eq.model_id ? String(eq.model_id) : null;
    return {
      id: String(eq.id),
      modelId: modelId,
      description: text(eq.description) || null,
      installYear: eq.install_year == null ? null : num(eq.install_year),
      serial: text(eq.serial) || null,
      whereInstalled: text(eq.where_installed) || null,
      model: modelId && models.models[modelId] ? models.models[modelId] : null,
    };
  });
  return {
    id: String(r.id),
    number: num(r.number),
    summary: text(r.summary),
    jobType: text(r.job_type),
    status: text(r.status),
    customerId: String(r.customer_id),
    customerName: text(r.customer_name),
    customerPhone: text(r.customer_phone) || null,
    customerEmail: text(r.customer_email) || null,
    locationId: String(r.location_id),
    locationLabel: text(r.location_label),
    address: text(r.address),
    city: text(r.city) || null,
    state: text(r.state) || null,
    zip: text(r.zip) || null,
    installedEquipment: installed,
  };
}

async function requireJob(tenantId: string, jobId: string, techId?: string | null): Promise<void> {
  const sql = getSql();
  const params: unknown[] = [tenantId, jobId];
  const ownJob = pushOwnAssignedJob("j", techId, params);
  const rows = await sql(
    "SELECT j.id FROM public.service_jobs j\n WHERE " +
      serviceTenantSql("j", "$1") +
      " AND j.id = $2::uuid AND j.deleted_at IS NULL" +
      ownJob +
      "\n LIMIT 1",
    params
  );
  if (!rows[0]) throw serviceClientError(404, "Job not found");
}

async function throwIfNotDraft(
  tenantId: string,
  estimateId: string,
  missing: string,
  techId?: string | null
): Promise<never> {
  const sql = getSql();
  const params: unknown[] = [tenantId, estimateId];
  const ownSql = pushOwnJobExists("e", techId, params);
  const rows = await sql(
    "SELECT e.status FROM public.service_estimates e\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
      ownSql +
      "\n LIMIT 1",
    params
  );
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  const status = asStatus(rows[0].status);
  if (status === "presented") throw serviceClientError(409, "This estimate is locked. Revise to draft to edit.");
  if (status === "sold" || status === "declined") throw serviceClientError(400, "Cannot edit a sold or declined estimate");
  throw serviceClientError(404, missing);
}

async function requireWritableEstimate(
  tenantId: string,
  estimateId: string,
  techId?: string | null
): Promise<EstimateStatus> {
  const sql = getSql();
  const params: unknown[] = [tenantId, estimateId];
  const ownSql = pushOwnJobExists("e", techId, params);
  const rows = await sql(
    "SELECT e.status FROM public.service_estimates e\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
      ownSql +
      "\n LIMIT 1",
    params
  );
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  const status = asStatus(rows[0].status);
  if (status === "presented") throw serviceClientError(409, "This estimate is locked. Revise to draft to edit.");
  if (status === "sold" || status === "declined") throw serviceClientError(400, "Cannot edit a sold or declined estimate");
  return status;
}

/**
 * Lock the parent estimate (draft CAS) first, then write the child FROM p.
 * Empty p → no child write. Tag makes each lock a single-guard mutant needle.
 */
function parentLock(statusLine: string, techId?: string | null, params?: unknown[]): string {
  const ownSql = params ? pushOwnJobExists("e", techId, params) : "";
  return (
    "p AS (\n UPDATE public.service_estimates e SET updated_at = clock_timestamp()\n WHERE " +
    serviceTenantSql("e", "$1") +
    " AND e.id = $2::uuid " +
    statusLine +
    (ownSql ? "\n" + ownSql : "") +
    "\n RETURNING e.id, e.tenant_id\n)"
  );
}

let presentRaceHookForTests: null | (() => Promise<void>) = null;
export function setPresentRaceHookForTests(fn: null | (() => Promise<void>)): void {
  presentRaceHookForTests = fn;
}

function partsJson(parts: Record<string, number> | null | undefined): string {
  const seen: Record<string, number> = {};
  const entries = Object.entries(parts || {});
  for (let i = 0; i < entries.length; i++) {
    const id = String(entries[i][0] || "").trim().toLowerCase();
    const qty = Number(entries[i][1]);
    if (!id || !(qty > 0)) continue;
    seen[id] = qty;
  }
  const out: { part_id: string; qty: number }[] = [];
  const ids = Object.keys(seen);
  for (let i = 0; i < ids.length; i++) {
    out.push({ part_id: ids[i], qty: seen[ids[i]] });
  }
  return JSON.stringify(out);
}

export async function createEstimate(
  tenantId: string,
  input: { jobId: string; name?: string; createdBy?: string },
  techId?: string | null
): Promise<EstimateDetailDto> {
  const jobId = requireUuidParam(input.jobId, "jobId is required");
  await requireJob(tenantId, jobId, techId);
  const sql = getSql();
  const id = newServiceId();
  const number = await nextNumber(sql, tenantId, "estimate");
  const name = text(input.name, "Estimate");
  const insertParams: unknown[] = [id, tenantId, number, jobId, name, "draft", text(input.createdBy) || null];
  const ownJob = pushOwnAssignedJob("j", techId, insertParams);
  const inserted = await sql(
    "INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status, created_by)\n SELECT $1::uuid, j.tenant_id, $3, j.id, $5, $6, $7\n FROM public.service_jobs j\n WHERE " +
      serviceTenantSql("j", "$2") +
      " AND j.id = $4::uuid AND j.deleted_at IS NULL" +
      ownJob +
      "\n RETURNING id",
    insertParams
  );
  if (!inserted[0]) throw serviceClientError(404, "Job not found");
  const optionId = newServiceId();
  await sql("INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)", [optionId, tenantId, id, "Good", 0, 0]);
  return getEstimate(tenantId, id, techId);
}

export async function renameEstimate(
  tenantId: string,
  estimateId: string,
  name: string,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const id = requireUuid(estimateId, "Estimate not found");
  const sql = getSql();
  const params: unknown[] = [tenantId, id, text(name, "Estimate")];
  const ownSql = pushOwnJobExists("e", techId, params);
  const rows = await sql(
    "UPDATE public.service_estimates e\n SET name = $3, updated_at = now()\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.status = 'draft' AND e.deleted_at IS NULL" +
      ownSql +
      "\n RETURNING e.id",
    params
  );
  if (!rows[0]) await throwIfNotDraft(tenantId, id, "Estimate not found", techId);
  return getEstimate(tenantId, id, techId);
}

export async function addOption(
  tenantId: string,
  estimateId: string,
  input: { name?: string; duplicateFrom?: string | null },
  techId?: string | null
): Promise<EstimateDetailDto> {
  const id = requireUuid(estimateId, "Estimate not found");
  await requireWritableEstimate(tenantId, id, techId);
  const sql = getSql();
  const maxRows = await sql(
    "SELECT COALESCE(MAX(o.sort_order), -1) AS m FROM public.service_estimate_options o\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.estimate_id = $2::uuid",
    [tenantId, id]
  );
  const sortOrder = num(maxRows[0] && maxRows[0].m) + 1;
  const names = ["Good", "Better", "Best"];
  const name = text(input.name, names[Math.min(sortOrder, names.length - 1)] || "Option");
  const optionId = newServiceId();
  const insertParams: unknown[] = [tenantId, id, optionId, name, 0, sortOrder];
  const inserted = await sql(
    "WITH " +
      parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:addOption", techId, insertParams) +
      ",\n wrote AS (\n INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order)\n SELECT $3::uuid, p.tenant_id, p.id, $4, $5, $6 FROM p\n RETURNING id, estimate_id, tenant_id\n)\n SELECT wrote.id FROM wrote",
    insertParams
  );
  if (!inserted[0]) await throwIfNotDraft(tenantId, id, "Estimate not found", techId);
  if (input.duplicateFrom) {
    const srcId = requireUuid(input.duplicateFrom, "Option not found");
    const srcParams: unknown[] = [tenantId, id, srcId];
    const srcOwn = pushOwnJobExists("e", techId, srcParams);
    const src = await sql(
      "SELECT o.* FROM public.service_estimate_options o\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = o.tenant_id\n WHERE " +
        serviceTenantSql("o", "$1") +
        " AND e.id = $2::uuid AND e.status = 'draft' AND o.id = $3::uuid" +
        srcOwn +
        "\n LIMIT 1",
      srcParams
    );
    if (!src[0]) throw serviceClientError(404, "Option not found");
    const copyParams: unknown[] = [tenantId, id, name || text(src[0].name) + " copy", num(src[0].discount_pct), optionId];
    await sql(
      "WITH " +
        parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:addOptionCopy", techId, copyParams) +
        ",\n wrote AS (\n UPDATE public.service_estimate_options o SET name = $3, discount_pct = $4, updated_at = now()\n FROM p\n WHERE " +
        serviceTenantSql("o", "$1") +
        " AND o.id = $5::uuid AND o.estimate_id = p.id AND o.tenant_id = p.tenant_id\n RETURNING o.id, o.estimate_id, o.tenant_id\n)\n SELECT wrote.id FROM wrote",
      copyParams
    );
    const lineParams: unknown[] = [tenantId, id, srcId];
    const lineOwn = pushOwnJobExists("e", techId, lineParams);
    const lines = await sql(
      "SELECT l.* FROM public.service_estimate_lines l\n JOIN public.service_estimate_options o ON o.id = l.option_id AND o.tenant_id = l.tenant_id\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = l.tenant_id\n WHERE " +
        serviceTenantSql("l", "$1") +
        " AND e.id = $2::uuid AND e.status = 'draft' AND l.option_id = $3::uuid" +
        lineOwn +
        "\n ORDER BY l.sort_order",
      lineParams
    );
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const newLineId = newServiceId();
      const newLineParams: unknown[] = [
        tenantId,
        id,
        newLineId,
        optionId,
        String(line.kind),
        line.model_id ? String(line.model_id) : null,
        line.installed_equipment_id ? String(line.installed_equipment_id) : null,
        line.mode == null ? null : String(line.mode),
        line.part_id ? String(line.part_id) : null,
        line.service_id ? String(line.service_id) : null,
        num(line.qty, 1),
        num(line.sort_order),
      ];
      await sql(
        "WITH " +
          parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:addOptionLine", techId, newLineParams) +
          ",\n wrote AS (\n INSERT INTO public.service_estimate_lines (\n id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, part_id, service_id, qty, sort_order\n ) SELECT $3::uuid, p.tenant_id, $4::uuid, $5,\n $6::uuid, $7::uuid, $8, $9::uuid, $10::uuid, $11, $12 FROM p\n RETURNING id\n)\n SELECT wrote.id FROM wrote",
        newLineParams
      );
      const parts = await sql(
        "SELECT p.part_id, p.qty FROM public.service_estimate_line_parts p\n WHERE " + serviceTenantSql("p", "$1") + " AND p.line_id = $2::uuid",
        [tenantId, String(line.id)]
      );
      for (let p = 0; p < parts.length; p++) {
        const partParams: unknown[] = [tenantId, id, newLineId, String(parts[p].part_id), num(parts[p].qty)];
        await sql(
          "WITH " +
            parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:addOptionPart", techId, partParams) +
            ",\n wrote AS (\n INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty)\n SELECT p.tenant_id, $3::uuid, $4::uuid, $5 FROM p\n RETURNING line_id AS id\n)\n SELECT wrote.id FROM wrote",
          partParams
        );
      }
    }
  }
  return getEstimate(tenantId, id, techId);
}

export async function updateOption(
  tenantId: string,
  estimateId: string,
  optionId: string,
  input: { name?: string; discountPct?: number },
  techId?: string | null
): Promise<EstimateDetailDto> {
  const eid = requireUuid(estimateId, "Estimate not found");
  const oid = requireUuid(optionId, "Option not found");
  const sql = getSql();
  const name = input.name != null ? text(input.name, "Option") : null;
  const discount = input.discountPct != null ? clampDiscountPct(input.discountPct) : null;
  const params: unknown[] = [tenantId, eid, oid, name, discount];
  const rows = await sql(
    "WITH " +
      parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:updateOption", techId, params) +
      ",\n wrote AS (\n UPDATE public.service_estimate_options o\n SET name = COALESCE($4, o.name),\n discount_pct = COALESCE($5, o.discount_pct),\n updated_at = now()\n FROM p\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.id = $3::uuid AND o.estimate_id = p.id AND o.tenant_id = p.tenant_id -- url:updateOption\n RETURNING o.id, o.estimate_id, o.tenant_id\n)\n SELECT wrote.id FROM wrote",
    params
  );
  if (!rows[0]) await throwIfNotDraft(tenantId, eid, "Option not found", techId);
  return getEstimate(tenantId, eid, techId);
}

export async function deleteOption(
  tenantId: string,
  estimateId: string,
  optionId: string,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const eid = requireUuid(estimateId, "Estimate not found");
  const oid = requireUuid(optionId, "Option not found");
  const sql = getSql();
  const params: unknown[] = [tenantId, eid, oid];
  const rows = await sql(
    "WITH " +
      parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:deleteOption", techId, params) +
      ",\n" +
      "count_ok AS (\n SELECT 1 AS ok FROM public.service_estimate_options o\n JOIN p ON p.id = o.estimate_id AND p.tenant_id = o.tenant_id\n WHERE " +
      serviceTenantSql("o", "$1") +
      " HAVING COUNT(*) > 1\n),\n" +
      "opt AS (\n SELECT o.id FROM public.service_estimate_options o\n JOIN p ON p.id = o.estimate_id AND p.tenant_id = o.tenant_id\n JOIN count_ok c ON true\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.id = $3::uuid\n),\n" +
      "del_parts AS (\n DELETE FROM public.service_estimate_line_parts p\n USING public.service_estimate_lines l, opt\n WHERE " +
      serviceTenantSql("p", "$1") +
      " AND p.line_id = l.id AND l.option_id = opt.id AND l.tenant_id = p.tenant_id\n RETURNING p.line_id\n),\n" +
      "del_lines AS (\n DELETE FROM public.service_estimate_lines l\n USING opt\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.option_id = opt.id\n RETURNING l.id\n),\n" +
      "deleted AS (\n DELETE FROM public.service_estimate_options o\n USING opt\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.id = opt.id\n RETURNING o.id, o.estimate_id, o.tenant_id\n)\n SELECT deleted.id FROM deleted",
    params
  );
  if (!rows[0]) {
    const countParams: unknown[] = [tenantId, eid];
    const countOwn = pushOwnJobExists("e", techId, countParams);
    const countRows = await sql(
      "SELECT o.id FROM public.service_estimate_options o\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = o.tenant_id\n WHERE " +
        serviceTenantSql("o", "$1") +
        " AND e.id = $2::uuid AND e.status = 'draft'" +
        countOwn,
      countParams
    );
    if (countRows.length === 1) throw serviceClientError(400, "Cannot delete the last option");
    await throwIfNotDraft(tenantId, eid, "Option not found", techId);
  }
  return getEstimate(tenantId, eid, techId);
}

export async function addLine(
  tenantId: string,
  estimateId: string,
  optionId: string,
  input: {
    kind: string;
    modelId?: string | null;
    installedEquipmentId?: string | null;
    mode?: string | null;
    partId?: string | null;
    serviceId?: string | null;
    qty?: number;
    parts?: Record<string, number> | null;
  },
  techId?: string | null
): Promise<EstimateDetailDto> {
  const eid = requireUuid(estimateId, "Estimate not found");
  const oid = requireUuid(optionId, "Option not found");
  const kind = asKind(input.kind);
  const mode = kind === "assembly" ? asMode(input.mode || "repair") : null;
  const qty = input.qty == null ? 1 : Number(input.qty);
  if (!(qty > 0)) throw serviceClientError(400, "qty must be greater than 0");
  const partId = input.partId ? requireUuid(input.partId, "Part not found") : null;
  const serviceId = input.serviceId ? requireUuid(input.serviceId, "Service not found") : null;
  const modelId = input.modelId ? requireUuid(input.modelId, "Model not found") : null;
  const installedId = input.installedEquipmentId ? requireUuid(input.installedEquipmentId, "Installed equipment not found") : null;
  const sql = getSql();
  const maxRows = await sql(
    "SELECT COALESCE(MAX(l.sort_order), -1) AS m FROM public.service_estimate_lines l\n WHERE " + serviceTenantSql("l", "$1") + " AND l.option_id = $2::uuid",
    [tenantId, oid]
  );
  const lineId = newServiceId();
  const addParams: unknown[] = [
    tenantId,
    eid,
    oid,
    lineId,
    kind,
    modelId,
    installedId,
    mode,
    partId,
    serviceId,
    qty,
    num(maxRows[0] && maxRows[0].m) + 1,
  ];
  const rows = await sql(
    "WITH " +
      parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:addLine", techId, addParams) +
      ",\n wrote AS (\n INSERT INTO public.service_estimate_lines (\n id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, part_id, service_id, qty, sort_order\n ) SELECT $4::uuid, p.tenant_id, o.id, $5,\n $6::uuid, $7::uuid, $8, $9::uuid, $10::uuid, $11, $12\n FROM p\n JOIN public.service_estimate_options o ON o.estimate_id = p.id AND o.tenant_id = p.tenant_id AND o.id = $3::uuid\n WHERE " +
      serviceTenantSql("o", "$1") +
      "\n AND ($6::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_equipment_models m WHERE " +
      serviceTenantSql("m", "$1") +
      " AND m.id = $6::uuid))\n AND ($7::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_installed_equipment ie WHERE " +
      serviceTenantSql("ie", "$1") +
      " AND ie.id = $7::uuid AND ie.deleted_at IS NULL))\n AND ($9::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_parts pt WHERE " +
      serviceTenantSql("pt", "$1") +
      " AND pt.id = $9::uuid))\n AND ($10::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_services s WHERE " +
      serviceTenantSql("s", "$1") +
      " AND s.id = $10::uuid))\n RETURNING id\n)\n SELECT wrote.id FROM wrote",
    addParams
  );
  if (!rows[0]) {
    if (partId) {
      const p = await sql(
        "SELECT p.id FROM public.service_parts p WHERE " + serviceTenantSql("p", "$1") + " AND p.id = $2::uuid LIMIT 1",
        [tenantId, partId]
      );
      if (!p[0]) throw serviceClientError(404, "Part not found");
    }
    if (serviceId) {
      const s = await sql(
        "SELECT s.id FROM public.service_services s WHERE " + serviceTenantSql("s", "$1") + " AND s.id = $2::uuid LIMIT 1",
        [tenantId, serviceId]
      );
      if (!s[0]) throw serviceClientError(404, "Service not found");
    }
    if (modelId) {
      const m = await sql(
        "SELECT m.id FROM public.service_equipment_models m WHERE " + serviceTenantSql("m", "$1") + " AND m.id = $2::uuid LIMIT 1",
        [tenantId, modelId]
      );
      if (!m[0]) throw serviceClientError(404, "Model not found");
    }
    if (installedId) {
      const ie = await sql(
        "SELECT ie.id FROM public.service_installed_equipment ie WHERE " +
          serviceTenantSql("ie", "$1") +
          " AND ie.id = $2::uuid AND ie.deleted_at IS NULL LIMIT 1",
        [tenantId, installedId]
      );
      if (!ie[0]) throw serviceClientError(404, "Installed equipment not found");
    }
    await throwIfNotDraft(tenantId, eid, "Option not found", techId);
  }
  if (kind === "assembly" && input.parts) {
    await replaceLineParts(tenantId, eid, lineId, input.parts, techId);
  }
  return getEstimate(tenantId, eid, techId);
}

export async function updateLine(
  tenantId: string,
  estimateId: string,
  lineId: string,
  input: {
    mode?: string | null;
    qty?: number;
    partId?: string | null;
    serviceId?: string | null;
    modelId?: string | null;
    parts?: Record<string, number> | null;
  },
  techId?: string | null
): Promise<EstimateDetailDto> {
  const eid = requireUuid(estimateId, "Estimate not found");
  const lid = requireUuid(lineId, "Line not found");
  if (input.qty != null && !(Number(input.qty) > 0)) throw serviceClientError(400, "qty must be greater than 0");
  const partId = input.partId === undefined ? undefined : input.partId ? requireUuid(input.partId, "Part not found") : null;
  const serviceId = input.serviceId === undefined ? undefined : input.serviceId ? requireUuid(input.serviceId, "Service not found") : null;
  const modelId = input.modelId === undefined ? undefined : input.modelId ? requireUuid(input.modelId, "Model not found") : null;
  const sql = getSql();
  const currentParams: unknown[] = [tenantId, eid, lid];
  const currentOwn = pushOwnJobExists("e", techId, currentParams);
  const current = await sql(
    "SELECT l.kind, l.mode, l.qty, l.part_id, l.service_id, l.model_id\n FROM public.service_estimate_lines l\n JOIN public.service_estimate_options o ON o.id = l.option_id AND o.tenant_id = l.tenant_id\n JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = l.tenant_id\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.id = $3::uuid AND e.deleted_at IS NULL AND $2::uuid IS NOT NULL" +
      currentOwn +
      "\n LIMIT 1",
    currentParams
  );
  if (!current[0]) await throwIfNotDraft(tenantId, eid, "Line not found", techId);
  const kind = asKind(current[0].kind);
  const mode = input.mode !== undefined ? (kind === "assembly" ? asMode(input.mode) : null) : current[0].mode;
  const qty = input.qty != null ? Number(input.qty) : num(current[0].qty, 1);
  if (!(qty > 0)) throw serviceClientError(400, "qty must be greater than 0");
  const nextPart = partId !== undefined ? partId : current[0].part_id ? String(current[0].part_id) : null;
  const nextService = serviceId !== undefined ? serviceId : current[0].service_id ? String(current[0].service_id) : null;
  const nextModel = modelId !== undefined ? modelId : current[0].model_id ? String(current[0].model_id) : null;
  const updateParams: unknown[] = [tenantId, eid, lid, mode == null ? null : String(mode), qty, nextPart, nextService, nextModel];
  const rows = await sql(
    "WITH " +
      parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:updateLine", techId, updateParams) +
      ",\n wrote AS (\n UPDATE public.service_estimate_lines l\n SET mode = $4,\n qty = $5,\n part_id = $6::uuid,\n service_id = $7::uuid,\n model_id = $8::uuid,\n updated_at = now()\n FROM p, public.service_estimate_options o\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.id = $3::uuid AND o.id = l.option_id AND o.tenant_id = l.tenant_id\n AND o.estimate_id = p.id AND o.tenant_id = p.tenant_id -- url:updateLine\n AND ($6::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_parts pt WHERE " +
      serviceTenantSql("pt", "$1") +
      " AND pt.id = $6::uuid))\n AND ($7::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_services s WHERE " +
      serviceTenantSql("s", "$1") +
      " AND s.id = $7::uuid))\n AND ($8::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_equipment_models m WHERE " +
      serviceTenantSql("m", "$1") +
      " AND m.id = $8::uuid))\n RETURNING l.id\n)\n SELECT wrote.id FROM wrote",
    updateParams
  );
  if (!rows[0]) {
    if (nextPart) {
      const p = await sql(
        "SELECT p.id FROM public.service_parts p WHERE " + serviceTenantSql("p", "$1") + " AND p.id = $2::uuid LIMIT 1",
        [tenantId, nextPart]
      );
      if (!p[0]) throw serviceClientError(404, "Part not found");
    }
    if (nextService) {
      const s = await sql(
        "SELECT s.id FROM public.service_services s WHERE " + serviceTenantSql("s", "$1") + " AND s.id = $2::uuid LIMIT 1",
        [tenantId, nextService]
      );
      if (!s[0]) throw serviceClientError(404, "Service not found");
    }
    if (nextModel) {
      const m = await sql(
        "SELECT m.id FROM public.service_equipment_models m WHERE " + serviceTenantSql("m", "$1") + " AND m.id = $2::uuid LIMIT 1",
        [tenantId, nextModel]
      );
      if (!m[0]) throw serviceClientError(404, "Model not found");
    }
    await throwIfNotDraft(tenantId, eid, "Line not found", techId);
  }
  if (input.parts) await replaceLineParts(tenantId, eid, lid, input.parts, techId);
  return getEstimate(tenantId, eid, techId);
}

export async function setLineParts(
  tenantId: string,
  estimateId: string,
  lineId: string,
  parts: Record<string, number>,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const eid = requireUuid(estimateId, "Estimate not found");
  const lid = requireUuid(lineId, "Line not found");
  await replaceLineParts(tenantId, eid, lid, parts, techId);
  return getEstimate(tenantId, eid, techId);
}

async function replaceLineParts(
  tenantId: string,
  estimateId: string,
  lineId: string,
  parts: Record<string, number>,
  techId?: string | null
): Promise<void> {
  const json = partsJson(parts);
  const sql = getSql();
  const params: unknown[] = [tenantId, estimateId, lineId, json];
  const rows = await sql(
    "WITH " +
      parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:setLineParts", techId, params) +
      ",\n line AS (\n SELECT l.id, p.id AS estimate_id, p.tenant_id FROM p\n JOIN public.service_estimate_options o ON o.estimate_id = p.id AND o.tenant_id = p.tenant_id\n JOIN public.service_estimate_lines l ON l.option_id = o.id AND l.tenant_id = p.tenant_id\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.id = $3::uuid\n),\n" +
      "wanted AS (\n SELECT x.part_id, x.qty FROM jsonb_to_recordset($4::jsonb) AS x(part_id uuid, qty numeric)\n WHERE x.qty > 0\n),\n" +
      "ok AS (\n SELECT w.part_id, w.qty FROM wanted w\n JOIN public.service_parts pt ON pt.id = w.part_id AND " +
      serviceTenantSql("pt", "$1") +
      "\n),\n" +
      "gate AS (\n SELECT 1 AS ok FROM line\n WHERE (SELECT COUNT(*) FROM wanted) = (SELECT COUNT(*) FROM ok)\n),\n" +
      "del AS (\n DELETE FROM public.service_estimate_line_parts pr\n USING line, gate\n WHERE " +
      serviceTenantSql("pr", "$1") +
      " AND pr.line_id = line.id\n AND NOT EXISTS (SELECT 1 FROM ok WHERE ok.part_id = pr.part_id)\n RETURNING pr.part_id\n),\n" +
      "ins AS (\n INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty)\n SELECT p.tenant_id, line.id, ok.part_id, ok.qty FROM p, line, ok, gate\n ON CONFLICT (line_id, part_id) DO UPDATE SET qty = EXCLUDED.qty\n RETURNING part_id\n)\n" +
      "SELECT line.id FROM line JOIN gate ON true",
    params
  );
  if (!rows[0]) {
    const wanted = JSON.parse(json) as { part_id: string }[];
    if (wanted.length) {
      const ids = wanted.map(function (w) {
        return w.part_id;
      });
      const found = await sql(
        "SELECT p.id FROM public.service_parts p WHERE " + serviceTenantSql("p", "$1") + " AND p.id = ANY($2::uuid[])",
        [tenantId, ids]
      );
      if (found.length !== ids.length) throw serviceClientError(404, "Part not found");
    }
    await throwIfNotDraft(tenantId, estimateId, "Line not found", techId);
  }
}

export async function deleteLine(
  tenantId: string,
  estimateId: string,
  lineId: string,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const eid = requireUuid(estimateId, "Estimate not found");
  const lid = requireUuid(lineId, "Line not found");
  const sql = getSql();
  const params: unknown[] = [tenantId, eid, lid];
  const rows = await sql(
    "WITH " +
      parentLock("AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:deleteLine", techId, params) +
      ",\n line AS (\n SELECT l.id, p.id AS estimate_id, p.tenant_id FROM p\n JOIN public.service_estimate_options o ON o.estimate_id = p.id AND o.tenant_id = p.tenant_id\n JOIN public.service_estimate_lines l ON l.option_id = o.id AND l.tenant_id = p.tenant_id\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.id = $3::uuid -- wrote:deleteLine\n),\n" +
      "del_parts AS (\n DELETE FROM public.service_estimate_line_parts pr USING line\n WHERE " +
      serviceTenantSql("pr", "$1") +
      " AND pr.line_id = line.id\n RETURNING pr.line_id\n),\n" +
      "deleted AS (\n DELETE FROM public.service_estimate_lines l USING line, p -- wrote:deleteLine\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.id = line.id AND line.estimate_id = p.id\n RETURNING l.id\n)\n SELECT deleted.id FROM deleted",
    params
  );
  if (!rows[0]) await throwIfNotDraft(tenantId, eid, "Line not found", techId);
  return getEstimate(tenantId, eid, techId);
}

type SnapOptionRow = {
  id: string;
  snap_subtotal: number;
  snap_discount: number;
  snap_tax: number;
  snap_total: number;
  snap_cost: number;
  snap_hours: number;
  snapped_at: string;
};
type SnapLineRow = {
  id: string;
  snap_title: string;
  snap_detail: string[];
  snap_price: number;
  snap_cost: number;
  snap_materials: number;
  snap_hours: number;
};

async function computeSnapshotPayload(
  tenantId: string,
  estimateId: string
): Promise<{ options: SnapOptionRow[]; lines: SnapLineRow[] }> {
  const sql = getSql();
  const catalog = await loadCatalog(tenantId);
  const settings = await loadSettings(tenantId);
  const optionRows = await sql(
    "SELECT o.* FROM public.service_estimate_options o\n WHERE " + serviceTenantSql("o", "$1") + " AND o.estimate_id = $2::uuid",
    [tenantId, estimateId]
  );
  const nowIso = new Date().toISOString();
  const options: SnapOptionRow[] = [];
  const lines: SnapLineRow[] = [];
  for (let o = 0; o < optionRows.length; o++) {
    const option = optionRows[o];
    const lineRows = await sql(
      "SELECT l.* FROM public.service_estimate_lines l\n WHERE " + serviceTenantSql("l", "$1") + " AND l.option_id = $2::uuid\n ORDER BY l.sort_order",
      [tenantId, String(option.id)]
    );
    const partsMap = await loadLinePartsMap(
      tenantId,
      lineRows.map(function (r) {
        return String(r.id);
      })
    );
    const pricedLines: EstimateLineInput[] = [];
    for (let i = 0; i < lineRows.length; i++) {
      pricedLines.push(asLineInput(pricedFromRow(lineRows[i], partsMap[String(lineRows[i].id)] || {})));
    }
    const snap = snapshotOption(pricedLines, num(option.discount_pct), toPricebook(catalog), settings);
    const roundedLines: SnapLineRow[] = [];
    const roundedAmounts: { price: number; cost: number; materials: number; hours: number }[] = [];
    for (let i = 0; i < lineRows.length; i++) {
      const snapped = snap.lines[i];
      const lineRow: SnapLineRow = {
        id: String(lineRows[i].id),
        snap_title: snapped.snapTitle,
        snap_detail: snapped.snapDetail,
        snap_price: roundMoney(snapped.snapPrice),
        snap_cost: roundMoney(snapped.snapCost),
        snap_materials: roundMoney(snapped.snapMaterials),
        snap_hours: roundMoney(snapped.snapHours),
      };
      roundedLines.push(lineRow);
      roundedAmounts.push({
        price: lineRow.snap_price,
        cost: lineRow.snap_cost,
        materials: lineRow.snap_materials,
        hours: lineRow.snap_hours,
      });
    }
    const totals = optionTotalsFromAmounts(roundedAmounts, num(option.discount_pct), settings);
    options.push({
      id: String(option.id),
      snap_subtotal: totals.subtotal,
      snap_discount: totals.discount,
      snap_tax: totals.tax,
      snap_total: totals.total,
      snap_cost: totals.cost,
      snap_hours: totals.hours,
      snapped_at: nowIso,
    });
    for (let i = 0; i < roundedLines.length; i++) lines.push(roundedLines[i]);
  }
  return { options: options, lines: lines };
}

export async function presentEstimate(
  tenantId: string,
  estimateId: string,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const id = requireUuid(estimateId, "Estimate not found");
  const sql = getSql();
  const currentParams: unknown[] = [tenantId, id];
  const currentOwn = pushOwnJobExists("e", techId, currentParams);
  const current = await sql(
    "SELECT e.status, e.updated_at::text AS updated_at FROM public.service_estimates e\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
      currentOwn +
      "\n LIMIT 1",
    currentParams
  );
  if (!current[0]) throw serviceClientError(404, "Estimate not found");
  const status = asStatus(current[0].status);
  if (status === "sold" || status === "declined") {
    throw serviceClientError(400, "Cannot present a sold or declined estimate");
  }
  const payload = await computeSnapshotPayload(tenantId, id);
  if (presentRaceHookForTests) await presentRaceHookForTests();
  const presentParams: unknown[] = [
    tenantId,
    id,
    casTimestamp(current[0].updated_at),
    JSON.stringify(payload.options),
    JSON.stringify(payload.lines),
  ];
  const presentOwn = pushOwnJobExists("est", techId, presentParams);
  const rows = await sql(
    "WITH e AS (\n UPDATE public.service_estimates est\n SET status = 'presented', presented_at = now(), updated_at = clock_timestamp()\n WHERE " +
      serviceTenantSql("est", "$1") +
      " AND est.id = $2::uuid AND est.status = 'draft' AND est.deleted_at IS NULL AND est.updated_at = $3::timestamptz" +
      presentOwn +
      "\n RETURNING est.id\n),\n" +
      "opts AS (\n UPDATE public.service_estimate_options o\n SET snap_subtotal = x.snap_subtotal, snap_discount = x.snap_discount, snap_tax = x.snap_tax,\n snap_total = x.snap_total, snap_cost = x.snap_cost, snap_hours = x.snap_hours,\n snapped_at = x.snapped_at, updated_at = now()\n FROM e, jsonb_to_recordset($4::jsonb) AS x(id uuid, snap_subtotal numeric, snap_discount numeric, snap_tax numeric, snap_total numeric, snap_cost numeric, snap_hours numeric, snapped_at timestamptz)\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.id = x.id AND o.estimate_id = e.id\n RETURNING o.id\n),\n" +
      "lines AS (\n UPDATE public.service_estimate_lines l\n SET snap_title = x.snap_title, snap_detail = x.snap_detail, snap_price = x.snap_price,\n snap_cost = x.snap_cost, snap_materials = x.snap_materials, snap_hours = x.snap_hours, updated_at = now()\n FROM e, jsonb_to_recordset($5::jsonb) AS x(id uuid, snap_title text, snap_detail jsonb, snap_price numeric, snap_cost numeric, snap_materials numeric, snap_hours numeric), public.service_estimate_options o\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND l.id = x.id AND o.id = l.option_id AND o.estimate_id = e.id AND o.tenant_id = l.tenant_id\n RETURNING l.id\n)\n SELECT e.id FROM e",
    presentParams
  );
  if (!rows[0]) {
    const againParams: unknown[] = [tenantId, id];
    const againOwn = pushOwnJobExists("e", techId, againParams);
    const again = await sql(
      "SELECT e.status FROM public.service_estimates e\n WHERE " +
        serviceTenantSql("e", "$1") +
        " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
        againOwn +
        "\n LIMIT 1",
      againParams
    );
    if (again[0] && asStatus(again[0].status) === "presented") return getEstimate(tenantId, id, techId);
    if (again[0] && (asStatus(again[0].status) === "sold" || asStatus(again[0].status) === "declined")) {
      throw serviceClientError(400, "Cannot present a sold or declined estimate");
    }
    throw serviceClientError(409, "Estimate was updated by another request");
  }
  return getEstimate(tenantId, id, techId);
}

export async function signEstimate(
  tenantId: string,
  estimateId: string,
  input: {
    optionId: string;
    signedBy: string;
    agreed: boolean;
    ip?: string | null;
    expectedTotal?: number | string | null;
    snappedAt?: string | null;
  },
  techId?: string | null
): Promise<EstimateDetailDto> {
  const id = requireUuid(estimateId, "Estimate not found");
  if (!input.agreed) throw serviceClientError(400, "Approval checkbox is required");
  const signedBy = text(input.signedBy).slice(0, 120);
  if (!signedBy) throw serviceClientError(400, "signedBy is required");
  const optionId = requireUuidParam(input.optionId, "optionId is required");
  const expectedRaw = input.expectedTotal;
  if (expectedRaw == null || expectedRaw === "") throw serviceClientError(400, "expectedTotal is required");
  const expectedTotal = roundMoney(Number(expectedRaw));
  if (!Number.isFinite(expectedTotal)) throw serviceClientError(400, "expectedTotal is required");
  const snappedAt = text(input.snappedAt);
  if (!snappedAt) throw serviceClientError(400, "snappedAt is required");
  const sql = getSql();
  const signParams: unknown[] = [tenantId, id, optionId, signedBy, input.ip || null, snappedAt, expectedTotal];
  const signOwn = pushOwnJobExists("e", techId, signParams);
  const rows = await sql(
    "UPDATE public.service_estimates e\n SET status = 'sold',\n sold_option_id = $3::uuid,\n signed_by = $4,\n signed_at = now(),\n signature_ip = $5,\n updated_at = now()\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.status = 'presented' AND e.sold_option_id IS NULL AND e.deleted_at IS NULL" +
      signOwn +
      "\n AND EXISTS (\n SELECT 1 FROM public.service_estimate_options o\n WHERE o.id = $3::uuid AND o.estimate_id = e.id AND o.tenant_id = e.tenant_id\n AND o.snapped_at = $6::timestamptz AND o.snap_total = $7::numeric\n )\n RETURNING e.id",
    signParams
  );
  if (rows[0]) return getEstimate(tenantId, id, techId);
  const againParams: unknown[] = [tenantId, id];
  const againOwn = pushOwnJobExists("e", techId, againParams);
  const again = await sql(
    "SELECT e.status, e.sold_option_id, e.signed_by FROM public.service_estimates e\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
      againOwn +
      "\n LIMIT 1",
    againParams
  );
  if (!again[0]) throw serviceClientError(404, "Estimate not found");
  const status = asStatus(again[0].status);
  if (status === "declined") throw serviceClientError(400, "Cannot sign a declined estimate");
  if (status === "sold") {
    if (String(again[0].sold_option_id || "") === optionId && text(again[0].signed_by) === signedBy) {
      return getEstimate(tenantId, id, techId);
    }
    throw serviceClientError(409, "Estimate was updated by another request");
  }
  const opt = await sql(
    "SELECT o.id, o.snap_total, o.snapped_at FROM public.service_estimate_options o\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.estimate_id = $2::uuid AND o.id = $3::uuid\n LIMIT 1",
    [tenantId, id, optionId]
  );
  if (!opt[0]) throw serviceClientError(404, "Option not found");
  throw serviceClientError(409, "Estimate was updated by another request");
}

export async function declineEstimate(
  tenantId: string,
  estimateId: string,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const id = requireUuid(estimateId, "Estimate not found");
  const sql = getSql();
  const declineParams: unknown[] = [tenantId, id];
  const declineOwn = pushOwnJobExists("e", techId, declineParams);
  const rows = await sql(
    "UPDATE public.service_estimates e\n SET status = 'declined', declined_at = now(), updated_at = now()\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.status IN ('draft', 'presented') AND e.deleted_at IS NULL" +
      declineOwn +
      "\n RETURNING e.id",
    declineParams
  );
  if (rows[0]) return getEstimate(tenantId, id, techId);
  const againParams: unknown[] = [tenantId, id];
  const againOwn = pushOwnJobExists("e", techId, againParams);
  const again = await sql(
    "SELECT e.status FROM public.service_estimates e\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
      againOwn +
      "\n LIMIT 1",
    againParams
  );
  if (!again[0]) throw serviceClientError(404, "Estimate not found");
  if (asStatus(again[0].status) === "declined") return getEstimate(tenantId, id, techId);
  throw serviceClientError(400, "Cannot edit a sold or declined estimate");
}

/** D1: presented → draft, clear snap_* so prices re-lock on the next present. */
export async function reviseEstimate(
  tenantId: string,
  estimateId: string,
  techId?: string | null
): Promise<EstimateDetailDto> {
  const id = requireUuid(estimateId, "Estimate not found");
  const sql = getSql();
  const reviseParams: unknown[] = [tenantId, id];
  const reviseOwn = pushOwnJobExists("est", techId, reviseParams);
  const rows = await sql(
    "WITH e AS (\n UPDATE public.service_estimates est\n SET status = 'draft', presented_at = NULL, updated_at = now()\n WHERE " +
      serviceTenantSql("est", "$1") +
      " AND est.id = $2::uuid AND est.status = 'presented' AND est.deleted_at IS NULL" +
      reviseOwn +
      "\n RETURNING est.id\n),\n" +
      "opts AS (\n UPDATE public.service_estimate_options o\n SET snap_subtotal = NULL, snap_discount = NULL, snap_tax = NULL, snap_total = NULL,\n snap_cost = NULL, snap_hours = NULL, snapped_at = NULL, updated_at = now()\n FROM e\n WHERE " +
      serviceTenantSql("o", "$1") +
      " AND o.estimate_id = e.id\n RETURNING o.id\n),\n" +
      "lines AS (\n UPDATE public.service_estimate_lines l\n SET snap_title = NULL, snap_detail = NULL, snap_price = NULL, snap_cost = NULL,\n snap_materials = NULL, snap_hours = NULL, updated_at = now()\n FROM e, public.service_estimate_options o\n WHERE " +
      serviceTenantSql("l", "$1") +
      " AND o.id = l.option_id AND o.estimate_id = e.id AND o.tenant_id = l.tenant_id\n RETURNING l.id\n)\n SELECT e.id FROM e",
    reviseParams
  );
  if (!rows[0]) {
    const againParams: unknown[] = [tenantId, id];
    const againOwn = pushOwnJobExists("e", techId, againParams);
    const again = await sql(
      "SELECT e.status FROM public.service_estimates e\n WHERE " +
        serviceTenantSql("e", "$1") +
        " AND e.id = $2::uuid AND e.deleted_at IS NULL" +
        againOwn +
        "\n LIMIT 1",
      againParams
    );
    if (!again[0]) throw serviceClientError(404, "Estimate not found");
    const status = asStatus(again[0].status);
    if (status === "sold" || status === "declined") {
      throw serviceClientError(400, "Cannot edit a sold or declined estimate");
    }
    throw serviceClientError(409, "Estimate was updated by another request");
  }
  return getEstimate(tenantId, id, techId);
}

export async function quickAddEstimate(
  tenantId: string,
  input: { jobId: string; installedEquipmentId: string; mode: string; createdBy?: string },
  techId?: string | null
): Promise<EstimateDetailDto> {
  const jobId = requireUuidParam(input.jobId, "jobId is required");
  const installedEquipmentId = requireUuidParam(input.installedEquipmentId, "installedEquipmentId is required");
  const mode = asMode(input.mode);
  if (!mode) throw serviceClientError(400, "mode must be full or repair");
  await requireJob(tenantId, jobId, techId);
  const sql = getSql();
  const equip = await sql(
    "SELECT ie.id, ie.model_id FROM public.service_installed_equipment ie\n JOIN public.service_jobs j ON j.tenant_id = ie.tenant_id AND j.location_id = ie.location_id AND j.id = $3::uuid\n WHERE " +
      serviceTenantSql("ie", "$1") +
      " AND ie.id = $2::uuid AND ie.deleted_at IS NULL AND j.deleted_at IS NULL\n LIMIT 1",
    [tenantId, installedEquipmentId, jobId]
  );
  if (!equip[0]) throw serviceClientError(404, "Installed equipment not found");
  const open = await sql(
    "SELECT e.id FROM public.service_estimates e\n WHERE " +
      serviceTenantSql("e", "$1") +
      " AND e.job_id = $2::uuid AND e.deleted_at IS NULL AND e.status = 'draft'\n ORDER BY e.created_at DESC LIMIT 1",
    [tenantId, jobId]
  );
  let estimateId = open[0] ? String(open[0].id) : "";
  if (!estimateId) {
    const presented = await sql(
      "SELECT e.id FROM public.service_estimates e\n WHERE " +
        serviceTenantSql("e", "$1") +
        " AND e.job_id = $2::uuid AND e.deleted_at IS NULL AND e.status = 'presented'\n ORDER BY e.created_at DESC LIMIT 1",
      [tenantId, jobId]
    );
    if (presented[0]) {
      throw serviceClientError(
        409,
        "A presented estimate already exists on this job. Revise it to edit, or create a new draft from Estimates."
      );
    }
    const created = await createEstimate(
      tenantId,
      {
        jobId: jobId,
        name: mode === "full" ? "Replace" : "Repair",
        createdBy: input.createdBy,
      },
      techId
    );
    estimateId = created.id;
  }
  const detail = await getEstimate(tenantId, estimateId, techId);
  const optionId = detail.options[0] && detail.options[0].id;
  if (!optionId) throw serviceClientError(400, "optionId is required");
  return addLine(
    tenantId,
    estimateId,
    optionId,
    {
      kind: "assembly",
      modelId: equip[0].model_id ? String(equip[0].model_id) : null,
      installedEquipmentId: installedEquipmentId,
      mode: mode,
      qty: 1,
      parts: {},
    },
    techId
  );
}

export { ymd };
