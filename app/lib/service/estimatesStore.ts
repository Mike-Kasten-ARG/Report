/**
 * AskMike Service estimates store (stream D).
 * Tenant-scoped service_* only. Prices lock on present/sign via snap_* columns.
 */

import {
  clampDiscount,
  DEFAULT_PRICING_SETTINGS,
  estimateLocked,
  invoiceLinesFromOption,
  lineDescription,
  linePrice,
  optionMixLabel,
  optionTotals,
  pricesAreSnapped,
  roundMoney,
  serviceClientError,
  type AssemblyMode,
  type CatalogModel,
  type CatalogPart,
  type CatalogService,
  type CompanySettings,
  type EstimateDetailDto,
  type EstimateJobContext,
  type EstimateLineDto,
  type EstimateLineKind,
  type EstimateListRow,
  type EstimateOptionDto,
  type EstimateStatus,
  type InstalledEquipmentDto,
  type LineCopy,
  type LinePrice,
  type OptionTotals,
  type PricedLine,
  type PricingCatalog,
  type PricingSettings,
} from "./_d_contract_shims";
import {
  getServiceSql,
  iso,
  jsonParse,
  newServiceId,
  nextNumber,
  num,
  text,
  ymd,
} from "./_d_server";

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
  const sql = getServiceSql();
  const rows = await sql`
    SELECT company_name, company_phone, company_email, company_address, logo_url,
           labor_rate, labor_cost, tax_rate, target_margin, finance_apr, finance_term_months,
           timezone, estimate_terms, invoice_terms
    FROM public.service_settings
    WHERE tenant_id = ${tenantId}::uuid
    LIMIT 1
  `;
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
    apr: num(row.finance_apr, DEFAULT_PRICING_SETTINGS.apr),
    termMonths: num(row.finance_term_months, DEFAULT_PRICING_SETTINGS.termMonths) || 60,
    timezone: text(row.timezone, "America/New_York"),
    estimateTerms: text(row.estimate_terms) || null,
    invoiceTerms: text(row.invoice_terms) || null,
  };
}

async function loadTenantName(tenantId: string): Promise<string> {
  try {
    const sql = getServiceSql();
    const rows = await sql`SELECT name FROM public.tenants WHERE id = ${tenantId}::uuid AND deleted_at IS NULL LIMIT 1`;
    return text(rows[0] && rows[0].name);
  } catch {
    return "";
  }
}

export async function loadCatalog(tenantId: string): Promise<PricingCatalog> {
  const sql = getServiceSql();
  const partRows = await sql`
    SELECT id, sku, name, cost, price, labor_hours, unit, category, warranty_months
    FROM public.service_parts
    WHERE tenant_id = ${tenantId}::uuid AND deleted_at IS NULL
  `;
  const modelRows = await sql`
    SELECT id, sku, brand, name, cost, price, install_hours, warranty_text
    FROM public.service_equipment_models
    WHERE tenant_id = ${tenantId}::uuid AND deleted_at IS NULL
  `;
  const serviceRows = await sql`
    SELECT id, sku, name, cost, price, labor_hours
    FROM public.service_services
    WHERE tenant_id = ${tenantId}::uuid AND deleted_at IS NULL
  `;
  const parts: Record<string, CatalogPart> = {};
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
      category: text(r.category) || undefined,
      warrantyMonths: r.warranty_months == null ? undefined : num(r.warranty_months),
    };
  }
  const models: Record<string, CatalogModel> = {};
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
  const services: Record<string, CatalogService> = {};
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
  const bomRows = await sql`
    SELECT model_id, part_id, qty, sort_order
    FROM public.service_model_bom
    WHERE tenant_id = ${tenantId}::uuid
    ORDER BY sort_order
  `;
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
  const sql = getServiceSql();
  const rows = await sql`
    SELECT line_id, part_id, qty
    FROM public.service_estimate_line_parts
    WHERE tenant_id = ${tenantId}::uuid
  `;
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

function pricedFromRow(row: Record<string, unknown>, parts: Record<string, number>): PricedLine {
  return {
    kind: asKind(row.kind),
    modelId: row.model_id ? String(row.model_id) : null,
    partId: row.part_id ? String(row.part_id) : null,
    serviceId: row.service_id ? String(row.service_id) : null,
    mode: row.mode ? asMode(row.mode) : null,
    parts: parts,
    qty: num(row.qty, 1),
  };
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
  const live = linePrice(pricedLine, catalog, settings);
  const liveCopy = lineDescription(pricedLine, catalog);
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
    modelId: pricedLine.modelId || null,
    installedEquipmentId: row.installed_equipment_id ? String(row.installed_equipment_id) : null,
    mode: pricedLine.mode || null,
    partId: pricedLine.partId || null,
    serviceId: pricedLine.serviceId || null,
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
): OptionTotals {
  if (useSnap && option.snappedAt) {
    let subtotal = 0;
    let cost = 0;
    let materials = 0;
    let hrs = 0;
    for (let i = 0; i < option.lines.length; i++) {
      const p = option.lines[i].price;
      subtotal += p.price;
      cost += p.cost;
      materials += p.materials;
      hrs += p.hrs;
    }
    const discount = subtotal * (option.discountPct / 100);
    const net = subtotal - discount;
    const tax = materials * (1 - option.discountPct / 100) * settings.taxRate;
    return {
      subtotal: subtotal,
      discount: discount,
      net: net,
      tax: tax,
      total: net + tax,
      cost: cost,
      profit: net - cost,
      margin: net > 0 ? (net - cost) / net : 0,
      hrs: hrs,
    };
  }
  return optionTotals(
    {
      discountPct: option.discountPct,
      lines: option.lines.map(function (line) {
        return {
          kind: line.kind,
          modelId: line.modelId,
          partId: line.partId,
          serviceId: line.serviceId,
          mode: line.mode,
          parts: line.parts,
          qty: line.qty,
        };
      }),
    },
    catalog,
    settings
  );
}

export async function listEstimates(tenantId: string, jobId?: string | null): Promise<EstimateListRow[]> {
  const sql = getServiceSql();
  const rows = jobId
    ? await sql`
        SELECT e.id, e.number, e.name, e.status, e.job_id, e.presented_at, e.signed_by, e.signed_at, e.created_at,
               e.sold_option_id,
               j.number AS job_number, c.id AS customer_id, c.name AS customer_name
        FROM public.service_estimates e
        JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id
        JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = e.tenant_id
        WHERE e.tenant_id = ${tenantId}::uuid AND e.deleted_at IS NULL AND e.job_id = ${jobId}::uuid
        ORDER BY e.number DESC
      `
    : await sql`
        SELECT e.id, e.number, e.name, e.status, e.job_id, e.presented_at, e.signed_by, e.signed_at, e.created_at,
               e.sold_option_id,
               j.number AS job_number, c.id AS customer_id, c.name AS customer_name
        FROM public.service_estimates e
        JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id
        JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = e.tenant_id
        WHERE e.tenant_id = ${tenantId}::uuid AND e.deleted_at IS NULL
        ORDER BY e.number DESC
      `;
  if (!rows.length) return [];
  const catalog = await loadCatalog(tenantId);
  const settings = await loadSettings(tenantId);
  const ids = rows.map(function (r) {
    return String(r.id);
  });
  const optionRows = await sql`
    SELECT * FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid
    ORDER BY sort_order, created_at
  `;
  const idSet: Record<string, boolean> = {};
  for (let i = 0; i < ids.length; i++) idSet[ids[i]] = true;
  const scopedOptions = optionRows.filter(function (r) {
    return !!idSet[String(r.estimate_id)];
  });
  const optionIds = scopedOptions.map(function (r) {
    return String(r.id);
  });
  const allLineRows = await sql`
    SELECT * FROM public.service_estimate_lines
    WHERE tenant_id = ${tenantId}::uuid
    ORDER BY sort_order, created_at
  `;
  const optionIdSet: Record<string, boolean> = {};
  for (let i = 0; i < optionIds.length; i++) optionIdSet[optionIds[i]] = true;
  const lineRows = allLineRows.filter(function (r) {
    return !!optionIdSet[String(r.option_id)];
  });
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
    const useSnap = pricesAreSnapped(status) && r.snapped_at != null;
    const lines = (linesByOption[String(r.id)] || []).map(function (line) {
      return useSnap
        ? lineDtoFromRow(
            optionLineRow(line, r),
            line.parts,
            catalog,
            settings,
            estimateLocked(status),
            true
          )
        : line;
    });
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
      mix: optionMixLabel(dtoLines),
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

function optionLineRow(line: EstimateLineDto, optionRow: Record<string, unknown>): Record<string, unknown> {
  return {
    id: line.id,
    option_id: line.optionId,
    kind: line.kind,
    model_id: line.modelId,
    installed_equipment_id: line.installedEquipmentId,
    mode: line.mode,
    part_id: line.partId,
    service_id: line.serviceId,
    qty: line.qty,
    sort_order: line.sortOrder,
    snap_title: line.snapTitle,
    snap_detail: line.snapDetail,
    snap_price: line.snapPrice,
    snap_cost: line.snapCost,
    snap_materials: line.snapMaterials,
    snap_hours: line.snapHours,
    snapped_at: optionRow.snapped_at,
  };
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

export async function getEstimate(tenantId: string, estimateId: string): Promise<EstimateDetailDto> {
  const sql = getServiceSql();
  const rows = await sql`
    SELECT e.*, j.number AS job_number, j.summary AS job_summary, j.job_type, j.status AS job_status,
           j.customer_id, j.location_id,
           c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
           loc.label AS location_label, loc.address, loc.city, loc.state, loc.zip
    FROM public.service_estimates e
    JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id
    JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = e.tenant_id
    JOIN public.service_locations loc ON loc.id = j.location_id AND loc.tenant_id = e.tenant_id
    WHERE e.tenant_id = ${tenantId}::uuid AND e.id = ${estimateId}::uuid AND e.deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  const e = rows[0];
  const status = asStatus(e.status);
  const catalog = await loadCatalog(tenantId);
  const settings = await loadSettings(tenantId);
  const optionRows = await sql`
    SELECT * FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid
    ORDER BY sort_order, created_at
  `;
  const optionIds = optionRows.map(function (r) {
    return String(r.id);
  });
  const allLineRows = await sql`
    SELECT * FROM public.service_estimate_lines
    WHERE tenant_id = ${tenantId}::uuid
    ORDER BY sort_order, created_at
  `;
  const optionIdSet: Record<string, boolean> = {};
  for (let i = 0; i < optionIds.length; i++) optionIdSet[optionIds[i]] = true;
  const lineRows = allLineRows.filter(function (r) {
    return !!optionIdSet[String(r.option_id)];
  });
  const partsMap = await loadLinePartsMap(
    tenantId,
    lineRows.map(function (r) {
      return String(r.id);
    })
  );
  const useSnap = pricesAreSnapped(status);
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
      mix: optionMixLabel(lines),
      locked: estimateLocked(status),
      snappedAt: iso(r.snapped_at),
    };
  });
  const job = await loadJobContext(tenantId, String(e.job_id), catalog);
  const invoiceRows = await sql`
    SELECT id, number FROM public.service_invoices
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid AND voided_at IS NULL
    ORDER BY number DESC LIMIT 1
  `;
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
  const sql = getServiceSql();
  const rows = await sql`
    SELECT j.id, j.number, j.summary, j.job_type, j.status, j.customer_id, j.location_id,
           c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
           loc.label AS location_label, loc.address, loc.city, loc.state, loc.zip
    FROM public.service_jobs j
    JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = j.tenant_id
    JOIN public.service_locations loc ON loc.id = j.location_id AND loc.tenant_id = j.tenant_id
    WHERE j.tenant_id = ${tenantId}::uuid AND j.id = ${jobId}::uuid AND j.deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows[0]) return null;
  const r = rows[0];
  const models = catalog || (await loadCatalog(tenantId));
  const equipRows = await sql`
    SELECT id, model_id, description, install_year, serial, where_installed
    FROM public.service_installed_equipment
    WHERE tenant_id = ${tenantId}::uuid AND location_id = ${String(r.location_id)}::uuid AND deleted_at IS NULL
    ORDER BY created_at
  `;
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

async function requireJob(tenantId: string, jobId: string): Promise<void> {
  const sql = getServiceSql();
  const rows = await sql`
    SELECT id FROM public.service_jobs
    WHERE tenant_id = ${tenantId}::uuid AND id = ${jobId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Job not found");
}

async function requireWritableEstimate(tenantId: string, estimateId: string): Promise<EstimateStatus> {
  const sql = getServiceSql();
  const rows = await sql`
    SELECT status FROM public.service_estimates
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  const status = asStatus(rows[0].status);
  if (estimateLocked(status)) throw serviceClientError(400, "Cannot edit a sold or declined estimate");
  return status;
}

export async function createEstimate(
  tenantId: string,
  input: { jobId: string; name?: string; createdBy?: string }
): Promise<EstimateDetailDto> {
  const jobId = text(input.jobId);
  if (!jobId) throw serviceClientError(400, "jobId is required");
  await requireJob(tenantId, jobId);
  const sql = getServiceSql();
  const id = newServiceId();
  const number = await nextNumber(tenantId, "estimate");
  const name = text(input.name, "Estimate");
  await sql`
    INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status, created_by)
    VALUES (${id}::uuid, ${tenantId}::uuid, ${number}, ${jobId}::uuid, ${name}, ${"draft"}, ${text(input.createdBy) || null})
  `;
  const optionId = newServiceId();
  await sql`
    INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order)
    VALUES (${optionId}::uuid, ${tenantId}::uuid, ${id}::uuid, ${"Good"}, ${0}, ${0})
  `;
  return getEstimate(tenantId, id);
}

export async function renameEstimate(tenantId: string, estimateId: string, name: string): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  const sql = getServiceSql();
  await sql`
    UPDATE public.service_estimates
    SET name = ${text(name, "Estimate")}, updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid
  `;
  return getEstimate(tenantId, estimateId);
}

export async function addOption(
  tenantId: string,
  estimateId: string,
  input: { name?: string; duplicateFrom?: string | null }
): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  const sql = getServiceSql();
  const maxRows = await sql`
    SELECT COALESCE(MAX(sort_order), -1) AS m FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid
  `;
  const sortOrder = num(maxRows[0] && maxRows[0].m) + 1;
  const names = ["Good", "Better", "Best"];
  const name = text(input.name, names[Math.min(sortOrder, names.length - 1)] || "Option");
  const optionId = newServiceId();
  if (input.duplicateFrom) {
    const src = await sql`
      SELECT * FROM public.service_estimate_options
      WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid AND id = ${String(input.duplicateFrom)}::uuid
      LIMIT 1
    `;
    if (!src[0]) throw serviceClientError(404, "Option not found");
    await sql`
      INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order)
      VALUES (${optionId}::uuid, ${tenantId}::uuid, ${estimateId}::uuid, ${name || text(src[0].name) + " copy"}, ${num(src[0].discount_pct)}, ${sortOrder})
    `;
    const lines = await sql`
      SELECT * FROM public.service_estimate_lines
      WHERE tenant_id = ${tenantId}::uuid AND option_id = ${String(input.duplicateFrom)}::uuid
      ORDER BY sort_order
    `;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const newLineId = newServiceId();
      await sql`
        INSERT INTO public.service_estimate_lines (
          id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, part_id, service_id, qty, sort_order
        ) VALUES (
          ${newLineId}::uuid, ${tenantId}::uuid, ${optionId}::uuid, ${String(line.kind)},
          ${line.model_id ? String(line.model_id) : null}::uuid,
          ${line.installed_equipment_id ? String(line.installed_equipment_id) : null}::uuid,
          ${line.mode == null ? null : String(line.mode)},
          ${line.part_id ? String(line.part_id) : null}::uuid,
          ${line.service_id ? String(line.service_id) : null}::uuid,
          ${num(line.qty, 1)}, ${num(line.sort_order)}
        )
      `;
      const parts = await sql`
        SELECT part_id, qty FROM public.service_estimate_line_parts
        WHERE tenant_id = ${tenantId}::uuid AND line_id = ${String(line.id)}::uuid
      `;
      for (let p = 0; p < parts.length; p++) {
        await sql`
          INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty)
          VALUES (${tenantId}::uuid, ${newLineId}::uuid, ${String(parts[p].part_id)}::uuid, ${num(parts[p].qty)})
        `;
      }
    }
  } else {
    await sql`
      INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order)
      VALUES (${optionId}::uuid, ${tenantId}::uuid, ${estimateId}::uuid, ${name}, ${0}, ${sortOrder})
    `;
  }
  await sql`UPDATE public.service_estimates SET updated_at = now() WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid`;
  return getEstimate(tenantId, estimateId);
}

export async function updateOption(
  tenantId: string,
  estimateId: string,
  optionId: string,
  input: { name?: string; discountPct?: number }
): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  const sql = getServiceSql();
  const rows = await sql`
    SELECT id FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid AND id = ${optionId}::uuid
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Option not found");
  const name = input.name != null ? text(input.name, "Option") : null;
  const discount = input.discountPct != null ? clampDiscount(input.discountPct) : null;
  if (name != null && discount != null) {
    await sql`
      UPDATE public.service_estimate_options
      SET name = ${name}, discount_pct = ${discount}, updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid AND id = ${optionId}::uuid
    `;
  } else if (name != null) {
    await sql`
      UPDATE public.service_estimate_options SET name = ${name}, updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid AND id = ${optionId}::uuid
    `;
  } else if (discount != null) {
    await sql`
      UPDATE public.service_estimate_options SET discount_pct = ${discount}, updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid AND id = ${optionId}::uuid
    `;
  }
  return getEstimate(tenantId, estimateId);
}

export async function deleteOption(tenantId: string, estimateId: string, optionId: string): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  const sql = getServiceSql();
  const countRows = await sql`
    SELECT id FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid
  `;
  if (countRows.length <= 1) throw serviceClientError(400, "Cannot delete the last option");
  const lines = await sql`
    SELECT id FROM public.service_estimate_lines
    WHERE tenant_id = ${tenantId}::uuid AND option_id = ${optionId}::uuid
  `;
  const lineIds = lines.map(function (r) {
    return String(r.id);
  });
  if (lineIds.length) {
    for (let i = 0; i < lineIds.length; i++) {
      await sql`
        DELETE FROM public.service_estimate_line_parts
        WHERE tenant_id = ${tenantId}::uuid AND line_id = ${lineIds[i]}::uuid
      `;
    }
  }
  await sql`DELETE FROM public.service_estimate_lines WHERE tenant_id = ${tenantId}::uuid AND option_id = ${optionId}::uuid`;
  await sql`
    DELETE FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid AND id = ${optionId}::uuid
  `;
  return getEstimate(tenantId, estimateId);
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
  }
): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  const sql = getServiceSql();
  const opt = await sql`
    SELECT id FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid AND id = ${optionId}::uuid
    LIMIT 1
  `;
  if (!opt[0]) throw serviceClientError(404, "Option not found");
  const kind = asKind(input.kind);
  const mode = kind === "assembly" ? asMode(input.mode || "repair") : null;
  const qty = input.qty == null ? 1 : Number(input.qty);
  if (!(qty > 0)) throw serviceClientError(400, "qty must be greater than 0");
  const maxRows = await sql`
    SELECT COALESCE(MAX(sort_order), -1) AS m FROM public.service_estimate_lines
    WHERE tenant_id = ${tenantId}::uuid AND option_id = ${optionId}::uuid
  `;
  const lineId = newServiceId();
  await sql`
    INSERT INTO public.service_estimate_lines (
      id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, part_id, service_id, qty, sort_order
    ) VALUES (
      ${lineId}::uuid, ${tenantId}::uuid, ${optionId}::uuid, ${kind},
      ${input.modelId || null}::uuid,
      ${input.installedEquipmentId || null}::uuid,
      ${mode},
      ${input.partId || null}::uuid,
      ${input.serviceId || null}::uuid,
      ${qty}, ${num(maxRows[0] && maxRows[0].m) + 1}
    )
  `;
  if (kind === "assembly" && input.parts) {
    await replaceLineParts(tenantId, lineId, input.parts);
  }
  return getEstimate(tenantId, estimateId);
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
  }
): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  const sql = getServiceSql();
  const rows = await sql`
    SELECT l.*, o.estimate_id
    FROM public.service_estimate_lines l
    JOIN public.service_estimate_options o ON o.id = l.option_id AND o.tenant_id = l.tenant_id
    WHERE l.tenant_id = ${tenantId}::uuid AND l.id = ${lineId}::uuid AND o.estimate_id = ${estimateId}::uuid
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Line not found");
  const kind = asKind(rows[0].kind);
  const mode = input.mode !== undefined ? (kind === "assembly" ? asMode(input.mode) : null) : rows[0].mode;
  const qty = input.qty != null ? Number(input.qty) : num(rows[0].qty, 1);
  if (!(qty > 0)) throw serviceClientError(400, "qty must be greater than 0");
  await sql`
    UPDATE public.service_estimate_lines
    SET mode = ${mode == null ? null : String(mode)},
        qty = ${qty},
        part_id = ${input.partId !== undefined ? input.partId : rows[0].part_id}::uuid,
        service_id = ${input.serviceId !== undefined ? input.serviceId : rows[0].service_id}::uuid,
        model_id = ${input.modelId !== undefined ? input.modelId : rows[0].model_id}::uuid,
        updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${lineId}::uuid
  `;
  if (input.parts) await replaceLineParts(tenantId, lineId, input.parts);
  return getEstimate(tenantId, estimateId);
}

export async function setLineParts(
  tenantId: string,
  estimateId: string,
  lineId: string,
  parts: Record<string, number>
): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  await replaceLineParts(tenantId, lineId, parts);
  return getEstimate(tenantId, estimateId);
}

async function replaceLineParts(tenantId: string, lineId: string, parts: Record<string, number>): Promise<void> {
  const sql = getServiceSql();
  await sql`DELETE FROM public.service_estimate_line_parts WHERE tenant_id = ${tenantId}::uuid AND line_id = ${lineId}::uuid`;
  const entries = Object.entries(parts || {});
  for (let i = 0; i < entries.length; i++) {
    const qty = Number(entries[i][1]);
    if (!(qty > 0)) continue;
    await sql`
      INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty)
      VALUES (${tenantId}::uuid, ${lineId}::uuid, ${entries[i][0]}::uuid, ${qty})
    `;
  }
}

export async function deleteLine(tenantId: string, estimateId: string, lineId: string): Promise<EstimateDetailDto> {
  await requireWritableEstimate(tenantId, estimateId);
  const sql = getServiceSql();
  await sql`DELETE FROM public.service_estimate_line_parts WHERE tenant_id = ${tenantId}::uuid AND line_id = ${lineId}::uuid`;
  await sql`DELETE FROM public.service_estimate_lines WHERE tenant_id = ${tenantId}::uuid AND id = ${lineId}::uuid`;
  return getEstimate(tenantId, estimateId);
}

/**
 * Snapshot live catalog prices onto every line and option. Later pricebook
 * edits cannot change a presented or sold estimate.
 */
export async function snapshotEstimatePrices(tenantId: string, estimateId: string): Promise<void> {
  const sql = getServiceSql();
  const catalog = await loadCatalog(tenantId);
  const settings = await loadSettings(tenantId);
  const optionRows = await sql`
    SELECT * FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid
  `;
  const nowIso = new Date().toISOString();
  for (let o = 0; o < optionRows.length; o++) {
    const option = optionRows[o];
    const lineRows = await sql`
      SELECT * FROM public.service_estimate_lines
      WHERE tenant_id = ${tenantId}::uuid AND option_id = ${String(option.id)}::uuid
      ORDER BY sort_order
    `;
    const partsMap = await loadLinePartsMap(
      tenantId,
      lineRows.map(function (r) {
        return String(r.id);
      })
    );
    const pricedLines: PricedLine[] = [];
    for (let i = 0; i < lineRows.length; i++) {
      const line = lineRows[i];
      const priced = pricedFromRow(line, partsMap[String(line.id)] || {});
      pricedLines.push(priced);
      const live = linePrice(priced, catalog, settings);
      const copy = lineDescription(priced, catalog);
      await sql`
        UPDATE public.service_estimate_lines
        SET snap_title = ${copy.title},
            snap_detail = ${JSON.stringify(copy.detail)}::jsonb,
            snap_price = ${roundMoney(live.price)},
            snap_cost = ${roundMoney(live.cost)},
            snap_materials = ${roundMoney(live.materials)},
            snap_hours = ${roundMoney(live.hrs)},
            updated_at = now()
        WHERE tenant_id = ${tenantId}::uuid AND id = ${String(line.id)}::uuid
      `;
    }
    const totals = optionTotals({ lines: pricedLines, discountPct: num(option.discount_pct) }, catalog, settings);
    await sql`
      UPDATE public.service_estimate_options
      SET snap_subtotal = ${roundMoney(totals.subtotal)},
          snap_discount = ${roundMoney(totals.discount)},
          snap_tax = ${roundMoney(totals.tax)},
          snap_total = ${roundMoney(totals.total)},
          snap_cost = ${roundMoney(totals.cost)},
          snap_hours = ${roundMoney(totals.hrs)},
          snapped_at = ${nowIso}::timestamptz,
          updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid AND id = ${String(option.id)}::uuid
    `;
  }
}

export async function presentEstimate(tenantId: string, estimateId: string): Promise<EstimateDetailDto> {
  const sql = getServiceSql();
  const rows = await sql`
    SELECT status FROM public.service_estimates
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  const status = asStatus(rows[0].status);
  if (status === "sold" || status === "declined") {
    throw serviceClientError(400, "Cannot present a sold or declined estimate");
  }
  await snapshotEstimatePrices(tenantId, estimateId);
  await sql`
    UPDATE public.service_estimates
    SET status = ${"presented"}, presented_at = now(), updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid
  `;
  return getEstimate(tenantId, estimateId);
}

export async function signEstimate(
  tenantId: string,
  estimateId: string,
  input: { optionId: string; signedBy: string; agreed: boolean; ip?: string | null }
): Promise<EstimateDetailDto> {
  if (!input.agreed) throw serviceClientError(400, "Approval checkbox is required");
  const signedBy = text(input.signedBy);
  if (!signedBy) throw serviceClientError(400, "signedBy is required");
  const optionId = text(input.optionId);
  if (!optionId) throw serviceClientError(400, "optionId is required");
  const sql = getServiceSql();
  const rows = await sql`
    SELECT status FROM public.service_estimates
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  const status = asStatus(rows[0].status);
  if (status === "declined") throw serviceClientError(400, "Cannot sign a declined estimate");
  if (status === "sold") return getEstimate(tenantId, estimateId);
  const opt = await sql`
    SELECT id, snapped_at FROM public.service_estimate_options
    WHERE tenant_id = ${tenantId}::uuid AND estimate_id = ${estimateId}::uuid AND id = ${optionId}::uuid
    LIMIT 1
  `;
  if (!opt[0]) throw serviceClientError(404, "Option not found");
  if (!opt[0].snapped_at) await snapshotEstimatePrices(tenantId, estimateId);
  await sql`
    UPDATE public.service_estimates
    SET status = ${"sold"},
        sold_option_id = ${optionId}::uuid,
        signed_by = ${signedBy},
        signed_at = now(),
        signature_ip = ${input.ip || null},
        updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid
  `;
  return getEstimate(tenantId, estimateId);
}

export async function declineEstimate(tenantId: string, estimateId: string): Promise<EstimateDetailDto> {
  const sql = getServiceSql();
  const rows = await sql`
    SELECT status FROM public.service_estimates
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows[0]) throw serviceClientError(404, "Estimate not found");
  if (asStatus(rows[0].status) === "sold") throw serviceClientError(400, "Cannot edit a sold or declined estimate");
  await sql`
    UPDATE public.service_estimates
    SET status = ${"declined"}, declined_at = now(), updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND id = ${estimateId}::uuid
  `;
  return getEstimate(tenantId, estimateId);
}

export async function quickAddEstimate(
  tenantId: string,
  input: { jobId: string; installedEquipmentId: string; mode: string; createdBy?: string }
): Promise<EstimateDetailDto> {
  const jobId = text(input.jobId);
  const installedEquipmentId = text(input.installedEquipmentId);
  if (!jobId) throw serviceClientError(400, "jobId is required");
  if (!installedEquipmentId) throw serviceClientError(400, "installedEquipmentId is required");
  const mode = asMode(input.mode);
  if (!mode) throw serviceClientError(400, "mode must be full or repair");
  await requireJob(tenantId, jobId);
  const sql = getServiceSql();
  const equip = await sql`
    SELECT id, model_id FROM public.service_installed_equipment
    WHERE tenant_id = ${tenantId}::uuid AND id = ${installedEquipmentId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!equip[0]) throw serviceClientError(404, "Installed equipment not found");
  const open = await sql`
    SELECT id FROM public.service_estimates
    WHERE tenant_id = ${tenantId}::uuid AND job_id = ${jobId}::uuid AND deleted_at IS NULL
      AND status IN ('draft','presented')
    ORDER BY created_at DESC LIMIT 1
  `;
  let estimateId = open[0] ? String(open[0].id) : "";
  if (!estimateId) {
    const created = await createEstimate(tenantId, {
      jobId: jobId,
      name: mode === "full" ? "Replace" : "Repair",
      createdBy: input.createdBy,
    });
    estimateId = created.id;
  } else {
    await requireWritableEstimate(tenantId, estimateId);
  }
  const detail = await getEstimate(tenantId, estimateId);
  const optionId = detail.options[0] && detail.options[0].id;
  if (!optionId) throw serviceClientError(400, "optionId is required");
  return addLine(tenantId, estimateId, optionId, {
    kind: "assembly",
    modelId: equip[0].model_id ? String(equip[0].model_id) : null,
    installedEquipmentId: installedEquipmentId,
    mode: mode,
    qty: 1,
    parts: {},
  });
}

export { invoiceLinesFromOption, ymd };
