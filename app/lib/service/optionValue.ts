/**
 * Open-estimate option totals (A). Presented/sold options use snap_total.
 * Drafts have null snaps, so their total is priced live via optionTotals.
 * The dashboard tile and waiting min/max use Math.max / Math.min across options
 * (prototype top option), not the first row by sort_order.
 */

import {
  optionTotals,
  roundMoney,
  type EstimateLineInput,
  type Pricebook,
  type PricingSettings,
  type RepairSelection,
} from "./pricing";
import { num, numOrNull, serviceTenantSql, strOrNull, type ServiceSql } from "./db";

export function maxOptionTotal(totals: number[]): number {
  let max = 0;
  for (let i = 0; i < totals.length; i++) if (totals[i] > max) max = totals[i];
  return roundMoney(max);
}

export function minOptionTotal(totals: number[]): number {
  if (!totals.length) return 0;
  let min = totals[0];
  for (let i = 1; i < totals.length; i++) if (totals[i] < min) min = totals[i];
  return roundMoney(min);
}

function uuidIn(ids: string[], startIndex: number) {
  const ph: string[] = [];
  for (let i = 0; i < ids.length; i++) ph.push("$" + (startIndex + i) + "::uuid");
  return ph.join(", ");
}

async function loadTenantPricebook(sql: ServiceSql, tenantId: string): Promise<Pricebook> {
  const [partRows, serviceRows, modelRows] = await Promise.all([
    sql(
      "SELECT id, name, sku, cost, price, labor_hours, unit FROM public.service_parts WHERE " +
        serviceTenantSql("service_parts", "$1") +
        " AND deleted_at IS NULL",
      [tenantId]
    ),
    sql(
      "SELECT id, name, sku, cost, price, labor_hours FROM public.service_services WHERE " +
        serviceTenantSql("service_services", "$1") +
        " AND deleted_at IS NULL",
      [tenantId]
    ),
    sql(
      "SELECT id, name, brand, sku, cost, price, install_hours FROM public.service_equipment_models WHERE " +
        serviceTenantSql("service_equipment_models", "$1") +
        " AND deleted_at IS NULL",
      [tenantId]
    ),
  ]);
  const pb: Pricebook = { parts: {}, services: {}, models: {} };
  for (let i = 0; i < partRows.length; i++) {
    const r = partRows[i];
    const id = String(r.id);
    pb.parts[id] = {
      id: id,
      name: String(r.name || ""),
      sku: strOrNull(r.sku) || undefined,
      cost: num(r.cost),
      price: num(r.price),
      laborHours: num(r.labor_hours),
      unit: r.unit === "lb" ? "lb" : null,
    };
  }
  for (let i = 0; i < serviceRows.length; i++) {
    const r = serviceRows[i];
    const id = String(r.id);
    pb.services[id] = {
      id: id,
      name: String(r.name || ""),
      sku: strOrNull(r.sku) || undefined,
      cost: num(r.cost),
      price: num(r.price),
      laborHours: num(r.labor_hours),
    };
  }
  for (let i = 0; i < modelRows.length; i++) {
    const r = modelRows[i];
    const id = String(r.id);
    pb.models[id] = {
      id: id,
      name: String(r.name || ""),
      brand: strOrNull(r.brand),
      sku: strOrNull(r.sku) || undefined,
      cost: num(r.cost),
      price: num(r.price),
      installHours: num(r.install_hours),
    };
  }
  return pb;
}

function asLine(row: Record<string, unknown>, parts: RepairSelection): EstimateLineInput | null {
  const kind = String(row.kind || "");
  if (kind === "assembly") {
    const mode = String(row.mode) === "repair" ? "repair" : "full";
    return { kind: "assembly", modelId: String(row.model_id || ""), mode: mode, parts: parts };
  }
  if (kind === "part") {
    const partId = strOrNull(row.part_id);
    if (!partId) return null;
    return { kind: "part", partId: partId, qty: num(row.qty) || 1 };
  }
  if (kind === "service") {
    const serviceId = strOrNull(row.service_id);
    if (!serviceId) return null;
    return { kind: "service", serviceId: serviceId, qty: num(row.qty) || 1 };
  }
  return null;
}

/** Live optionTotals for options whose snap_total is null (drafts). */
export async function loadLiveOptionTotals(
  sql: ServiceSql,
  tenantId: string,
  options: { optionId: string; discountPct: unknown }[],
  settings: PricingSettings
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!options.length) return out;
  const optionIds = options.map(function (o) {
    return o.optionId;
  });
  const inSql = uuidIn(optionIds, 2);
  const params: unknown[] = [tenantId].concat(optionIds);
  const [pb, lineRows] = await Promise.all([
    loadTenantPricebook(sql, tenantId),
    sql(
      "SELECT el.id, el.option_id, el.kind, el.model_id, el.mode, el.part_id, el.service_id, el.qty " +
        "FROM public.service_estimate_lines el WHERE " +
        serviceTenantSql("el", "$1") +
        " AND el.option_id IN (" +
        inSql +
        ") ORDER BY el.sort_order ASC, el.created_at ASC",
      params
    ),
  ]);
  const lineIds: string[] = [];
  for (let i = 0; i < lineRows.length; i++) lineIds.push(String(lineRows[i].id));
  const partsByLine = new Map<string, RepairSelection>();
  if (lineIds.length) {
    const partParams: unknown[] = [tenantId].concat(lineIds);
    const partRows = await sql(
      "SELECT elp.line_id, elp.part_id, elp.qty FROM public.service_estimate_line_parts elp WHERE " +
        serviceTenantSql("elp", "$1") +
        " AND elp.line_id IN (" +
        uuidIn(lineIds, 2) +
        ")",
      partParams
    );
    for (let i = 0; i < partRows.length; i++) {
      const r = partRows[i];
      const lineId = String(r.line_id);
      let sel = partsByLine.get(lineId);
      if (!sel) {
        sel = {};
        partsByLine.set(lineId, sel);
      }
      sel[String(r.part_id)] = num(r.qty);
    }
  }
  const linesByOption = new Map<string, EstimateLineInput[]>();
  for (let i = 0; i < lineRows.length; i++) {
    const r = lineRows[i];
    const optionId = String(r.option_id);
    const line = asLine(r, partsByLine.get(String(r.id)) || {});
    if (!line) continue;
    let list = linesByOption.get(optionId);
    if (!list) {
      list = [];
      linesByOption.set(optionId, list);
    }
    list.push(line);
  }
  for (let i = 0; i < options.length; i++) {
    const opt = options[i];
    const totals = optionTotals(linesByOption.get(opt.optionId) || [], opt.discountPct, pb, settings);
    out.set(opt.optionId, totals.total);
  }
  return out;
}

export function optionTotalFromSnapOrLive(snapTotal: unknown, liveTotal: number | undefined): number {
  const snap = numOrNull(snapTotal);
  if (snap != null) return roundMoney(snap);
  return roundMoney(liveTotal || 0);
}
