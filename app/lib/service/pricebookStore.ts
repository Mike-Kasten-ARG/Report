/**
 * AskMike Service pricebook: parts (components), services, equipment models + BOM.
 * Display math for replace / all-parts-repaired uses A's partLaborHours for lb vs each.
 */

import { likeEscape, parseHours, parseMoney, parseQty, parseWarrantyMonths } from "./b/parse";
import { partLaborHours } from "./pricing";
import {
  isServiceMissingRelation,
  isServiceUniqueViolation,
  requireUuid,
  runServiceSql,
  serviceClientError,
  wrapServiceDb,
} from "./b/storeSql";
import { PART_CATEGORIES, type PartCategory } from "./types";

export { PART_CATEGORIES, type PartCategory };
export const PART_UNITS = ["lb"] as const;

export type ServicePricingSettings = {
  laborRate: number;
  laborCost: number;
  taxRate: number;
  targetMargin: number;
};

export type ServicePart = {
  id: string;
  sku: string;
  name: string;
  category: PartCategory;
  unit: "lb" | null;
  cost: number;
  price: number;
  laborHours: number;
  warrantyMonths: number;
  active: boolean;
  externalRef: string | null;
  usedIn: string[];
  installedPrice: number;
  margin: number;
};

export type ServiceServiceItem = {
  id: string;
  sku: string;
  name: string;
  cost: number;
  price: number;
  laborHours: number;
  isMembership: boolean;
  active: boolean;
  externalRef: string | null;
};

export type ServiceBomLine = {
  partId: string;
  sku: string;
  name: string;
  qty: number;
  partPrice: number;
  laborHours: number;
  unit: "lb" | null;
  repairPrice: number;
  sortOrder: number;
};

export type ServiceEquipmentModel = {
  id: string;
  sku: string;
  brand: string | null;
  name: string;
  category: string | null;
  cost: number;
  price: number;
  installHours: number;
  warrantyText: string | null;
  active: boolean;
  externalRef: string | null;
  componentCount: number;
  replaceTotal: number;
  allPartsRepaired: number;
  allPartsPctOfReplace: number | null;
  margin: number;
  bom: ServiceBomLine[];
};

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function textOrNull(value: unknown, max = 500): string | null {
  const out = String(value == null ? "" : value).trim().slice(0, max);
  return out || null;
}

function money(value: unknown): number {
  return parseMoney(value);
}

function hours(value: unknown): number {
  return parseHours(value);
}

function boolish(value: unknown, fallback = true): boolean {
  if (value === true || value === 1 || value === "t" || value === "true") return true;
  if (value === false || value === 0 || value === "f" || value === "false") return false;
  if (value == null || value === "") return fallback;
  const s = String(value).trim().toLowerCase();
  if (s === "1" || s === "yes" || s === "y") return true;
  if (s === "0" || s === "no" || s === "n") return false;
  return fallback;
}

function requireSku(value: unknown): string {
  const sku = text(value).slice(0, 40).toUpperCase();
  if (!sku) throw serviceClientError(400, "SKU is required");
  return sku;
}

function requireName(value: unknown): string {
  const name = text(value).slice(0, 200);
  if (!name) throw serviceClientError(400, "Name is required");
  return name;
}

function parseCategory(value: unknown): PartCategory {
  const raw = text(value, "Other");
  for (let i = 0; i < PART_CATEGORIES.length; i++) {
    if (PART_CATEGORIES[i].toLowerCase() === raw.toLowerCase()) return PART_CATEGORIES[i];
  }
  if (raw && raw.toLowerCase() !== "other") throw serviceClientError(400, "Invalid category");
  return "Other";
}

function parseUnit(value: unknown): "lb" | null {
  if (value == null || value === "") return null;
  const raw = String(value).trim().toLowerCase();
  if (raw === "lb" || raw === "pound" || raw === "pounds" || raw === "lbs") return "lb";
  if (raw === "each" || raw === "ea" || raw === "unit") return null;
  throw serviceClientError(400, "Invalid unit");
}

function marginPct(price: number, cost: number): number {
  if (price <= 0) return 0;
  return Math.round(((price - cost) / price) * 10000) / 10000;
}

/** Refrigerant (lb): labor hours are flat per line, not × qty. */
export function partLinePrice(
  part: { price: number; laborHours: number; unit: "lb" | null; cost?: number },
  qty: number,
  laborRate: number,
  laborCost = 0
): { price: number; cost: number; hours: number } {
  const q = Number.isFinite(qty) && qty > 0 ? qty : 1;
  const laborHrs = partLaborHours(part, q);
  return {
    price: money(part.price * q + laborHrs * laborRate),
    cost: money((part.cost || 0) * q + laborHrs * laborCost),
    hours: hours(laborHrs),
  };
}

export function partInstalledPrice(part: { price: number; laborHours: number; unit: "lb" | null }, laborRate: number, qty = 1): number {
  return partLinePrice(part, qty, laborRate).price;
}

export function modelReplaceTotal(model: { price: number; installHours: number }, laborRate: number): number {
  return money(model.price + model.installHours * laborRate);
}

export const DEFAULT_PRICING_SETTINGS: ServicePricingSettings = {
  laborRate: 145,
  laborCost: 52,
  taxRate: 0.07,
  targetMargin: 0.5,
};

export function getPricingSettingsQuery(tenantId: string): { text: string; values: unknown[] } {
  return {
    text: "SELECT labor_rate, labor_cost, tax_rate, target_margin FROM public.service_settings WHERE tenant_id = $1::uuid",
    values: [tenantId],
  };
}

export async function getPricingSettings(tenantId: string): Promise<ServicePricingSettings> {
  try {
    const q = getPricingSettingsQuery(tenantId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) return { ...DEFAULT_PRICING_SETTINGS };
    return {
      laborRate: money(rows[0].labor_rate) || DEFAULT_PRICING_SETTINGS.laborRate,
      laborCost: money(rows[0].labor_cost) || DEFAULT_PRICING_SETTINGS.laborCost,
      taxRate: Number(rows[0].tax_rate) || DEFAULT_PRICING_SETTINGS.taxRate,
      targetMargin: Number(rows[0].target_margin) || DEFAULT_PRICING_SETTINGS.targetMargin,
    };
  } catch (e) {
    if (isServiceMissingRelation(e)) return { ...DEFAULT_PRICING_SETTINGS };
    throw e;
  }
}

export function listPartsQuery(tenantId: string, q?: string): { text: string; values: unknown[] } {
  const search = likeEscape(text(q).slice(0, 120));
  return {
    text:
      "SELECT p.id, p.sku, p.name, p.category, p.unit, p.cost, p.price, p.labor_hours, p.warranty_months, p.active, p.external_ref, " +
      "COALESCE((SELECT string_agg(m.sku, ',' ORDER BY m.sku) FROM public.service_model_bom b JOIN public.service_equipment_models m ON m.id = b.model_id AND m.tenant_id = b.tenant_id WHERE b.tenant_id = p.tenant_id AND b.part_id = p.id AND m.deleted_at IS NULL), '') AS used_in " +
      "FROM public.service_parts p WHERE p.tenant_id = $1::uuid AND p.deleted_at IS NULL " +
      "AND ($2::text = '' OR lower(p.name) LIKE '%' || lower($2::text) || '%' ESCAPE '\\' OR upper(p.sku) LIKE '%' || upper($2::text) || '%' ESCAPE '\\') " +
      "ORDER BY lower(p.name) ASC",
    values: [tenantId, search],
  };
}

function mapPart(row: Record<string, unknown>, laborRate: number, laborCost: number): ServicePart {
  const unit = String(row.unit || "") === "lb" ? "lb" : null;
  const price = money(row.price);
  const cost = money(row.cost);
  const laborHours = hours(row.labor_hours);
  const installed = partInstalledPrice({ price: price, laborHours: laborHours, unit: unit }, laborRate, 1);
  const used = text(row.used_in)
    .split(",")
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
  return {
    id: String(row.id),
    sku: text(row.sku),
    name: text(row.name),
    category: parseCategory(row.category),
    unit: unit,
    cost: cost,
    price: price,
    laborHours: laborHours,
    warrantyMonths: Number(row.warranty_months) || 0,
    active: boolish(row.active, true),
    externalRef: textOrNull(row.external_ref, 80),
    usedIn: used,
    installedPrice: installed,
    margin: marginPct(installed, cost + laborHours * laborCost),
  };
}

export async function listParts(tenantId: string, q?: string): Promise<ServicePart[]> {
  return wrapServiceDb(async function () {
    const settings = await getPricingSettings(tenantId);
    const query = listPartsQuery(tenantId, q);
    const rows = await runServiceSql(query.text, query.values);
    return rows.map(function (row) {
      return mapPart(row, settings.laborRate, settings.laborCost);
    });
  });
}

export function createPartQuery(
  tenantId: string,
  input: {
    sku: string;
    name: string;
    category: PartCategory;
    unit: "lb" | null;
    cost: number;
    price: number;
    laborHours: number;
    warrantyMonths: number;
    active: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_parts (tenant_id, sku, name, category, unit, cost, price, labor_hours, warranty_months, active, external_ref) " +
      "VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::numeric, $7::numeric, $8::numeric, $9::int, $10::boolean, $11::text) " +
      "RETURNING id, sku, name, category, unit, cost, price, labor_hours, warranty_months, active, external_ref, '' AS used_in",
    values: [
      tenantId,
      input.sku,
      input.name,
      input.category,
      input.unit,
      input.cost,
      input.price,
      input.laborHours,
      input.warrantyMonths,
      input.active,
      input.externalRef,
    ],
  };
}

export async function createPart(tenantId: string, input: Record<string, unknown>): Promise<ServicePart> {
  const payload = {
    sku: requireSku(input.sku),
    name: requireName(input.name),
    category: parseCategory(input.category),
    unit: parseUnit(input.unit),
    cost: money(input.cost),
    price: money(input.price),
    laborHours: hours(input.laborHours != null ? input.laborHours : input.labor_hours),
    warrantyMonths: parseWarrantyMonths(input.warrantyMonths != null ? input.warrantyMonths : input.warranty_months),
    active: boolish(input.active, true),
    externalRef: textOrNull(input.externalRef || input.external_ref, 80),
  };
  return wrapServiceDb(async function () {
    try {
      const settings = await getPricingSettings(tenantId);
      const q = createPartQuery(tenantId, payload);
      const rows = await runServiceSql(q.text, q.values);
      if (!rows[0]) throw serviceClientError(404, "Part not found");
      return mapPart(rows[0], settings.laborRate, settings.laborCost);
    } catch (e) {
      if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That SKU is already in use");
      throw e;
    }
  });
}

export function getPartQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT p.id, p.sku, p.name, p.category, p.unit, p.cost, p.price, p.labor_hours, p.warranty_months, p.active, p.external_ref, " +
      "COALESCE((SELECT string_agg(m.sku, ',' ORDER BY m.sku) FROM public.service_model_bom b JOIN public.service_equipment_models m ON m.id = b.model_id AND m.tenant_id = b.tenant_id WHERE b.tenant_id = p.tenant_id AND b.part_id = p.id AND m.deleted_at IS NULL), '') AS used_in " +
      "FROM public.service_parts p WHERE p.tenant_id = $1::uuid AND p.id = $2::uuid AND p.deleted_at IS NULL",
    values: [tenantId, id],
  };
}

export function updatePartQuery(
  tenantId: string,
  id: string,
  input: {
    sku: string;
    name: string;
    category: PartCategory;
    unit: "lb" | null;
    cost: number;
    price: number;
    laborHours: number;
    warrantyMonths: number;
    active: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "UPDATE public.service_parts SET sku = $3::text, name = $4::text, category = $5::text, unit = $6::text, cost = $7::numeric, price = $8::numeric, labor_hours = $9::numeric, warranty_months = $10::int, active = $11::boolean, external_ref = $12::text, updated_at = now() " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id",
    values: [
      tenantId,
      id,
      input.sku,
      input.name,
      input.category,
      input.unit,
      input.cost,
      input.price,
      input.laborHours,
      input.warrantyMonths,
      input.active,
      input.externalRef,
    ],
  };
}

export async function getPart(tenantId: string, id: string): Promise<ServicePart> {
  const partId = requireUuid(id, "Part not found");
  return wrapServiceDb(async function () {
    const settings = await getPricingSettings(tenantId);
    const q = getPartQuery(tenantId, partId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Part not found");
    return mapPart(rows[0], settings.laborRate, settings.laborCost);
  });
}

export async function updatePart(tenantId: string, id: string, input: Record<string, unknown>): Promise<ServicePart> {
  const existing = await getPart(tenantId, id);
  const payload = {
    sku: input.sku != null ? requireSku(input.sku) : existing.sku,
    name: input.name != null ? requireName(input.name) : existing.name,
    category: input.category != null ? parseCategory(input.category) : existing.category,
    unit: input.unit !== undefined ? parseUnit(input.unit) : existing.unit,
    cost: input.cost !== undefined ? money(input.cost) : existing.cost,
    price: input.price !== undefined ? money(input.price) : existing.price,
    laborHours: input.laborHours !== undefined || input.labor_hours !== undefined ? hours(input.laborHours != null ? input.laborHours : input.labor_hours) : existing.laborHours,
    warrantyMonths:
      input.warrantyMonths !== undefined || input.warranty_months !== undefined
        ? parseWarrantyMonths(input.warrantyMonths != null ? input.warrantyMonths : input.warranty_months, existing.warrantyMonths)
        : existing.warrantyMonths,
    active: input.active !== undefined ? boolish(input.active, true) : existing.active,
    externalRef: input.externalRef !== undefined || input.external_ref !== undefined ? textOrNull(input.externalRef || input.external_ref, 80) : existing.externalRef,
  };
  return wrapServiceDb(async function () {
    try {
      const q = updatePartQuery(tenantId, existing.id, payload);
      const rows = await runServiceSql(q.text, q.values);
      if (!rows.length) throw serviceClientError(404, "Part not found");
      return getPart(tenantId, existing.id);
    } catch (e) {
      if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That SKU is already in use");
      throw e;
    }
  });
}

async function usageMessage(kind: "part" | "service" | "model", tenantId: string, id: string, name: string): Promise<string | null> {
  const used: string[] = [];
  try {
    if (kind === "part") {
      const bom = await runServiceSql(
        "SELECT m.sku FROM public.service_model_bom b JOIN public.service_equipment_models m ON m.id = b.model_id AND m.tenant_id = b.tenant_id WHERE b.tenant_id = $1::uuid AND b.part_id = $2::uuid AND m.deleted_at IS NULL",
        [tenantId, id]
      );
      for (let i = 0; i < bom.length; i++) used.push(text(bom[i].sku));
    }
    const col = kind === "part" ? "part_id" : kind === "service" ? "service_id" : "model_id";
    const lines = await runServiceSql(
      "SELECT 1 FROM public.service_estimate_lines WHERE tenant_id = $1::uuid AND " + col + " = $2::uuid LIMIT $3::int",
      [tenantId, id, 1]
    );
    if (lines.length) used.push("an estimate");
  } catch (e) {
    if (!isServiceMissingRelation(e)) throw e;
  }
  if (!used.length) return null;
  return name + " is used in " + used.join(", ") + ". Swap it out there first.";
}

export function deletePartQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text: "UPDATE public.service_parts SET deleted_at = now(), updated_at = now() WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id, name",
    values: [tenantId, id],
  };
}

export async function deletePart(tenantId: string, id: string): Promise<{ id: string }> {
  const part = await getPart(tenantId, id);
  return wrapServiceDb(async function () {
    const blocked = await usageMessage("part", tenantId, part.id, part.name);
    if (blocked) throw serviceClientError(409, "Cannot delete an item that is still used");
    const q = deletePartQuery(tenantId, part.id);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Part not found");
    return { id: String(rows[0].id) };
  });
}

export function listServicesQuery(tenantId: string, q?: string): { text: string; values: unknown[] } {
  const search = likeEscape(text(q).slice(0, 120));
  return {
    text:
      "SELECT id, sku, name, cost, price, labor_hours, is_membership, active, external_ref FROM public.service_services " +
      "WHERE tenant_id = $1::uuid AND deleted_at IS NULL " +
      "AND ($2::text = '' OR lower(name) LIKE '%' || lower($2::text) || '%' ESCAPE '\\' OR upper(sku) LIKE '%' || upper($2::text) || '%' ESCAPE '\\') " +
      "ORDER BY lower(name) ASC",
    values: [tenantId, search],
  };
}

function mapService(row: Record<string, unknown>): ServiceServiceItem {
  return {
    id: String(row.id),
    sku: text(row.sku),
    name: text(row.name),
    cost: money(row.cost),
    price: money(row.price),
    laborHours: hours(row.labor_hours),
    isMembership: boolish(row.is_membership, false),
    active: boolish(row.active, true),
    externalRef: textOrNull(row.external_ref, 80),
  };
}

export async function listServices(tenantId: string, q?: string): Promise<ServiceServiceItem[]> {
  return wrapServiceDb(async function () {
    const query = listServicesQuery(tenantId, q);
    const rows = await runServiceSql(query.text, query.values);
    return rows.map(mapService);
  });
}

export function createServiceQuery(
  tenantId: string,
  input: {
    sku: string;
    name: string;
    cost: number;
    price: number;
    laborHours: number;
    isMembership: boolean;
    active: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_services (tenant_id, sku, name, cost, price, labor_hours, is_membership, active, external_ref) " +
      "VALUES ($1::uuid, $2::text, $3::text, $4::numeric, $5::numeric, $6::numeric, $7::boolean, $8::boolean, $9::text) " +
      "RETURNING id, sku, name, cost, price, labor_hours, is_membership, active, external_ref",
    values: [tenantId, input.sku, input.name, input.cost, input.price, input.laborHours, input.isMembership, input.active, input.externalRef],
  };
}

export async function createServiceItem(tenantId: string, input: Record<string, unknown>): Promise<ServiceServiceItem> {
  const payload = {
    sku: requireSku(input.sku),
    name: requireName(input.name),
    cost: money(input.cost),
    price: money(input.price),
    laborHours: hours(input.laborHours != null ? input.laborHours : input.labor_hours),
    isMembership: boolish(input.isMembership != null ? input.isMembership : input.is_membership, false),
    active: boolish(input.active, true),
    externalRef: textOrNull(input.externalRef || input.external_ref, 80),
  };
  return wrapServiceDb(async function () {
    try {
      const q = createServiceQuery(tenantId, payload);
      const rows = await runServiceSql(q.text, q.values);
      if (!rows[0]) throw serviceClientError(404, "Service not found");
      return mapService(rows[0]);
    } catch (e) {
      if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That SKU is already in use");
      throw e;
    }
  });
}

export function updateServiceQuery(
  tenantId: string,
  id: string,
  input: {
    sku: string;
    name: string;
    cost: number;
    price: number;
    laborHours: number;
    isMembership: boolean;
    active: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "UPDATE public.service_services SET sku = $3::text, name = $4::text, cost = $5::numeric, price = $6::numeric, labor_hours = $7::numeric, is_membership = $8::boolean, active = $9::boolean, external_ref = $10::text, updated_at = now() " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id",
    values: [tenantId, id, input.sku, input.name, input.cost, input.price, input.laborHours, input.isMembership, input.active, input.externalRef],
  };
}

export function getServiceQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT id, sku, name, cost, price, labor_hours, is_membership, active, external_ref FROM public.service_services " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL",
    values: [tenantId, id],
  };
}

export async function getServiceItem(tenantId: string, id: string): Promise<ServiceServiceItem> {
  const serviceId = requireUuid(id, "Service not found");
  return wrapServiceDb(async function () {
    const q = getServiceQuery(tenantId, serviceId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Service not found");
    return mapService(rows[0]);
  });
}

export async function updateServiceItem(tenantId: string, id: string, input: Record<string, unknown>): Promise<ServiceServiceItem> {
  const existing = await getServiceItem(tenantId, id);
  const payload = {
    sku: input.sku != null ? requireSku(input.sku) : existing.sku,
    name: input.name != null ? requireName(input.name) : existing.name,
    cost: input.cost !== undefined ? money(input.cost) : existing.cost,
    price: input.price !== undefined ? money(input.price) : existing.price,
    laborHours: input.laborHours !== undefined || input.labor_hours !== undefined ? hours(input.laborHours != null ? input.laborHours : input.labor_hours) : existing.laborHours,
    isMembership:
      input.isMembership !== undefined || input.is_membership !== undefined
        ? boolish(input.isMembership != null ? input.isMembership : input.is_membership, false)
        : existing.isMembership,
    active: input.active !== undefined ? boolish(input.active, true) : existing.active,
    externalRef: input.externalRef !== undefined || input.external_ref !== undefined ? textOrNull(input.externalRef || input.external_ref, 80) : existing.externalRef,
  };
  return wrapServiceDb(async function () {
    try {
      const q = updateServiceQuery(tenantId, existing.id, payload);
      const rows = await runServiceSql(q.text, q.values);
      if (!rows.length) throw serviceClientError(404, "Service not found");
      return getServiceItem(tenantId, existing.id);
    } catch (e) {
      if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That SKU is already in use");
      throw e;
    }
  });
}

export function deleteServiceQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text: "UPDATE public.service_services SET deleted_at = now(), updated_at = now() WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id",
    values: [tenantId, id],
  };
}

export async function deleteServiceItem(tenantId: string, id: string): Promise<{ id: string }> {
  const item = await getServiceItem(tenantId, id);
  return wrapServiceDb(async function () {
    const blocked = await usageMessage("service", tenantId, item.id, item.name);
    if (blocked) throw serviceClientError(409, "Cannot delete an item that is still used");
    const q = deleteServiceQuery(tenantId, item.id);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Service not found");
    return { id: String(rows[0].id) };
  });
}

export function listModelsQuery(tenantId: string, q?: string): { text: string; values: unknown[] } {
  const search = likeEscape(text(q).slice(0, 120));
  return {
    text:
      "SELECT m.id, m.sku, m.brand, m.name, m.category, m.cost, m.price, m.install_hours, m.warranty_text, m.active, m.external_ref, " +
      "(SELECT COUNT(*)::int FROM public.service_model_bom b WHERE b.tenant_id = m.tenant_id AND b.model_id = m.id) AS component_count " +
      "FROM public.service_equipment_models m WHERE m.tenant_id = $1::uuid AND m.deleted_at IS NULL " +
      "AND ($2::text = '' OR lower(m.name) LIKE '%' || lower($2::text) || '%' ESCAPE '\\' OR upper(m.sku) LIKE '%' || upper($2::text) || '%' ESCAPE '\\' OR lower(coalesce(m.brand,'')) LIKE '%' || lower($2::text) || '%' ESCAPE '\\') " +
      "ORDER BY lower(m.name) ASC",
    values: [tenantId, search],
  };
}

export function listBomQuery(tenantId: string, modelId: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT b.part_id, b.qty, b.sort_order, p.sku, p.name, p.price, p.labor_hours, p.unit " +
      "FROM public.service_model_bom b JOIN public.service_parts p ON p.id = b.part_id AND p.tenant_id = b.tenant_id " +
      "WHERE b.tenant_id = $1::uuid AND b.model_id = $2::uuid AND p.deleted_at IS NULL ORDER BY b.sort_order ASC, p.sku ASC",
    values: [tenantId, modelId],
  };
}

export function listBomForTenantQuery(tenantId: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT b.model_id, b.part_id, b.qty, b.sort_order, p.sku, p.name, p.price, p.labor_hours, p.unit " +
      "FROM public.service_model_bom b JOIN public.service_parts p ON p.id = b.part_id AND p.tenant_id = b.tenant_id " +
      "WHERE b.tenant_id = $1::uuid AND p.deleted_at IS NULL ORDER BY b.model_id ASC, b.sort_order ASC, p.sku ASC",
    values: [tenantId],
  };
}

export function getModelQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT m.id, m.sku, m.brand, m.name, m.category, m.cost, m.price, m.install_hours, m.warranty_text, m.active, m.external_ref, " +
      "(SELECT COUNT(*)::int FROM public.service_model_bom b WHERE b.tenant_id = m.tenant_id AND b.model_id = m.id) AS component_count " +
      "FROM public.service_equipment_models m WHERE m.tenant_id = $1::uuid AND m.id = $2::uuid AND m.deleted_at IS NULL",
    values: [tenantId, id],
  };
}

function mapBom(row: Record<string, unknown>, laborRate: number): ServiceBomLine {
  const unit = String(row.unit || "") === "lb" ? "lb" : null;
  const qty = hours(row.qty) || 1;
  const part = { price: money(row.price), laborHours: hours(row.labor_hours), unit: unit as "lb" | null };
  return {
    partId: String(row.part_id),
    sku: text(row.sku),
    name: text(row.name),
    qty: qty,
    partPrice: part.price,
    laborHours: part.laborHours,
    unit: unit,
    repairPrice: partInstalledPrice(part, laborRate, qty),
    sortOrder: Number(row.sort_order) || 0,
  };
}

function decorateModel(
  row: Record<string, unknown>,
  bom: ServiceBomLine[],
  laborRate: number,
  laborCost: number
): ServiceEquipmentModel {
  const price = money(row.price);
  const cost = money(row.cost);
  const installHours = hours(row.install_hours);
  const replaceTotal = modelReplaceTotal({ price: price, installHours: installHours }, laborRate);
  let allParts = 0;
  for (let i = 0; i < bom.length; i++) allParts += bom[i].repairPrice;
  allParts = money(allParts);
  return {
    id: String(row.id),
    sku: text(row.sku),
    brand: textOrNull(row.brand, 80),
    name: text(row.name),
    category: textOrNull(row.category, 80),
    cost: cost,
    price: price,
    installHours: installHours,
    warrantyText: textOrNull(row.warranty_text, 200),
    active: boolish(row.active, true),
    externalRef: textOrNull(row.external_ref, 80),
    componentCount: Number(row.component_count) || bom.length,
    replaceTotal: replaceTotal,
    allPartsRepaired: allParts,
    allPartsPctOfReplace: replaceTotal > 0 ? Math.round((allParts / replaceTotal) * 10000) / 100 : null,
    margin: marginPct(replaceTotal, cost + installHours * laborCost),
    bom: bom,
  };
}

export async function listModels(tenantId: string, q?: string): Promise<ServiceEquipmentModel[]> {
  return wrapServiceDb(async function () {
    const settings = await getPricingSettings(tenantId);
    const query = listModelsQuery(tenantId, q);
    const rows = await runServiceSql(query.text, query.values);
    const bomByModel: Record<string, ServiceBomLine[]> = {};
    if (rows.length) {
      const bq = listBomForTenantQuery(tenantId);
      const bomRows = await runServiceSql(bq.text, bq.values);
      for (let i = 0; i < bomRows.length; i++) {
        const modelId = String(bomRows[i].model_id);
        if (!bomByModel[modelId]) bomByModel[modelId] = [];
        bomByModel[modelId].push(mapBom(bomRows[i], settings.laborRate));
      }
    }
    return rows.map(function (row) {
      return decorateModel(row, bomByModel[String(row.id)] || [], settings.laborRate, settings.laborCost);
    });
  });
}

export async function getModel(tenantId: string, id: string): Promise<ServiceEquipmentModel> {
  const modelId = requireUuid(id, "Model not found");
  return wrapServiceDb(async function () {
    const settings = await getPricingSettings(tenantId);
    const q = getModelQuery(tenantId, modelId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Model not found");
    const bq = listBomQuery(tenantId, modelId);
    const bomRows = await runServiceSql(bq.text, bq.values);
    const bom = bomRows.map(function (row) {
      return mapBom(row, settings.laborRate);
    });
    return decorateModel(rows[0], bom, settings.laborRate, settings.laborCost);
  });
}

export function createModelQuery(
  tenantId: string,
  input: {
    sku: string;
    brand: string | null;
    name: string;
    category: string | null;
    cost: number;
    price: number;
    installHours: number;
    warrantyText: string | null;
    active: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_equipment_models (tenant_id, sku, brand, name, category, cost, price, install_hours, warranty_text, active, external_ref) " +
      "VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::numeric, $7::numeric, $8::numeric, $9::text, $10::boolean, $11::text) RETURNING id",
    values: [
      tenantId,
      input.sku,
      input.brand,
      input.name,
      input.category,
      input.cost,
      input.price,
      input.installHours,
      input.warrantyText,
      input.active,
      input.externalRef,
    ],
  };
}

export async function createModel(tenantId: string, input: Record<string, unknown>): Promise<ServiceEquipmentModel> {
  const payload = {
    sku: requireSku(input.sku),
    brand: textOrNull(input.brand, 80),
    name: requireName(input.name),
    category: textOrNull(input.category, 80),
    cost: money(input.cost),
    price: money(input.price),
    installHours: hours(input.installHours != null ? input.installHours : input.install_hours),
    warrantyText: textOrNull(input.warrantyText || input.warranty_text, 200),
    active: boolish(input.active, true),
    externalRef: textOrNull(input.externalRef || input.external_ref, 80),
  };
  return wrapServiceDb(async function () {
    try {
      const q = createModelQuery(tenantId, payload);
      const rows = await runServiceSql(q.text, q.values);
      return getModel(tenantId, String(rows[0].id));
    } catch (e) {
      if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That SKU is already in use");
      throw e;
    }
  });
}

export function updateModelQuery(
  tenantId: string,
  id: string,
  input: {
    sku: string;
    brand: string | null;
    name: string;
    category: string | null;
    cost: number;
    price: number;
    installHours: number;
    warrantyText: string | null;
    active: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "UPDATE public.service_equipment_models SET sku = $3::text, brand = $4::text, name = $5::text, category = $6::text, cost = $7::numeric, price = $8::numeric, install_hours = $9::numeric, warranty_text = $10::text, active = $11::boolean, external_ref = $12::text, updated_at = now() " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id",
    values: [
      tenantId,
      id,
      input.sku,
      input.brand,
      input.name,
      input.category,
      input.cost,
      input.price,
      input.installHours,
      input.warrantyText,
      input.active,
      input.externalRef,
    ],
  };
}

export async function updateModel(tenantId: string, id: string, input: Record<string, unknown>): Promise<ServiceEquipmentModel> {
  const existing = await getModel(tenantId, id);
  const payload = {
    sku: input.sku != null ? requireSku(input.sku) : existing.sku,
    brand: input.brand !== undefined ? textOrNull(input.brand, 80) : existing.brand,
    name: input.name != null ? requireName(input.name) : existing.name,
    category: input.category !== undefined ? textOrNull(input.category, 80) : existing.category,
    cost: input.cost !== undefined ? money(input.cost) : existing.cost,
    price: input.price !== undefined ? money(input.price) : existing.price,
    installHours: input.installHours !== undefined || input.install_hours !== undefined ? hours(input.installHours != null ? input.installHours : input.install_hours) : existing.installHours,
    warrantyText: input.warrantyText !== undefined || input.warranty_text !== undefined ? textOrNull(input.warrantyText || input.warranty_text, 200) : existing.warrantyText,
    active: input.active !== undefined ? boolish(input.active, true) : existing.active,
    externalRef: input.externalRef !== undefined || input.external_ref !== undefined ? textOrNull(input.externalRef || input.external_ref, 80) : existing.externalRef,
  };
  return wrapServiceDb(async function () {
    try {
      const q = updateModelQuery(tenantId, existing.id, payload);
      const rows = await runServiceSql(q.text, q.values);
      if (!rows.length) throw serviceClientError(404, "Model not found");
      return getModel(tenantId, existing.id);
    } catch (e) {
      if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That SKU is already in use");
      throw e;
    }
  });
}

export function deleteModelQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "WITH gone AS (UPDATE public.service_equipment_models SET deleted_at = now(), updated_at = now() " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id), " +
      "bom AS (DELETE FROM public.service_model_bom WHERE tenant_id = $1::uuid AND model_id IN (SELECT id FROM gone)) " +
      "SELECT id FROM gone",
    values: [tenantId, id],
  };
}

export async function deleteModel(tenantId: string, id: string): Promise<{ id: string }> {
  const model = await getModel(tenantId, id);
  return wrapServiceDb(async function () {
    const blocked = await usageMessage("model", tenantId, model.id, model.name);
    if (blocked) throw serviceClientError(409, "Cannot delete an item that is still used");
    const q = deleteModelQuery(tenantId, model.id);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Model not found");
    return { id: String(rows[0].id) };
  });
}

export function upsertBomQuery(tenantId: string, modelId: string, partId: string, qty: number, sortOrder: number): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_model_bom (tenant_id, model_id, part_id, qty, sort_order) " +
      "SELECT $1::uuid, m.id, p.id, $4::numeric, $5::int " +
      "FROM public.service_equipment_models m " +
      "JOIN public.service_parts p ON p.tenant_id = m.tenant_id AND p.id = $3::uuid AND p.deleted_at IS NULL " +
      "WHERE m.tenant_id = $1::uuid AND m.id = $2::uuid AND m.deleted_at IS NULL " +
      "ON CONFLICT (model_id, part_id) DO UPDATE SET qty = EXCLUDED.qty, sort_order = EXCLUDED.sort_order " +
      "RETURNING model_id, part_id",
    values: [tenantId, modelId, partId, qty, sortOrder],
  };
}

export function deleteBomLineQuery(tenantId: string, modelId: string, partId: string): { text: string; values: unknown[] } {
  return {
    text: "DELETE FROM public.service_model_bom WHERE tenant_id = $1::uuid AND model_id = $2::uuid AND part_id = $3::uuid",
    values: [tenantId, modelId, partId],
  };
}

async function requirePartInTenant(tenantId: string, partId: string): Promise<void> {
  const rows = await runServiceSql(
    "SELECT id FROM public.service_parts WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL",
    [tenantId, partId]
  );
  if (!rows.length) throw serviceClientError(400, "Part is required");
}

export async function addBomLine(tenantId: string, modelId: string, partId: string, qty: number): Promise<ServiceEquipmentModel> {
  const model = await getModel(tenantId, modelId);
  const pid = requireUuid(partId, "Part is required");
  const q = parseQty(qty);
  return wrapServiceDb(async function () {
    await requirePartInTenant(tenantId, pid);
    const sort = model.bom.length;
    const uq = upsertBomQuery(tenantId, model.id, pid, q, sort);
    const rows = await runServiceSql(uq.text, uq.values);
    if (!rows.length) throw serviceClientError(400, "Part is required");
    return getModel(tenantId, model.id);
  });
}

export async function updateBomLine(tenantId: string, modelId: string, partId: string, qty: number): Promise<ServiceEquipmentModel> {
  const model = await getModel(tenantId, modelId);
  const pid = requireUuid(partId, "Part is required");
  const q = parseQty(qty);
  const existing = model.bom.find(function (line) {
    return line.partId === pid;
  });
  return wrapServiceDb(async function () {
    await requirePartInTenant(tenantId, pid);
    const uq = upsertBomQuery(tenantId, model.id, pid, q, existing ? existing.sortOrder : model.bom.length);
    const rows = await runServiceSql(uq.text, uq.values);
    if (!rows.length) throw serviceClientError(400, "Part is required");
    return getModel(tenantId, model.id);
  });
}

export async function removeBomLine(tenantId: string, modelId: string, partId: string): Promise<ServiceEquipmentModel> {
  const model = await getModel(tenantId, modelId);
  const pid = requireUuid(partId, "Part is required");
  return wrapServiceDb(async function () {
    const dq = deleteBomLineQuery(tenantId, model.id, pid);
    await runServiceSql(dq.text, dq.values);
    return getModel(tenantId, model.id);
  });
}

export function swapBomPartQuery(tenantId: string, modelId: string, fromPartId: string, toPartId: string): { text: string; values: unknown[] } {
  return {
    text:
      "WITH gone AS (" +
      "DELETE FROM public.service_model_bom b WHERE b.tenant_id = $1::uuid AND b.model_id = $2::uuid AND b.part_id = $3::uuid " +
      "AND EXISTS (SELECT 1 FROM public.service_parts p WHERE p.tenant_id = $1::uuid AND p.id = $4::uuid AND p.deleted_at IS NULL) " +
      "AND EXISTS (SELECT 1 FROM public.service_equipment_models m WHERE m.tenant_id = $1::uuid AND m.id = $2::uuid AND m.deleted_at IS NULL) " +
      "RETURNING b.qty, b.sort_order) " +
      "INSERT INTO public.service_model_bom (tenant_id, model_id, part_id, qty, sort_order) " +
      "SELECT $1::uuid, $2::uuid, $4::uuid, gone.qty, gone.sort_order FROM gone " +
      "ON CONFLICT (model_id, part_id) DO UPDATE SET qty = EXCLUDED.qty, sort_order = EXCLUDED.sort_order " +
      "RETURNING model_id, part_id",
    values: [tenantId, modelId, fromPartId, toPartId],
  };
}

export async function swapBomPart(tenantId: string, modelId: string, fromPartId: string, toPartId: string): Promise<ServiceEquipmentModel> {
  const model = await getModel(tenantId, modelId);
  const fromId = requireUuid(fromPartId, "Part is required");
  const toId = requireUuid(toPartId, "Part is required");
  return wrapServiceDb(async function () {
    const q = swapBomPartQuery(tenantId, model.id, fromId, toId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(400, "Part is required");
    return getModel(tenantId, model.id);
  });
}

export async function findPartBySku(tenantId: string, sku: string): Promise<{ id: string } | null> {
  const key = text(sku).toUpperCase();
  if (!key) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_parts WHERE tenant_id = $1::uuid AND upper(sku) = $2::text AND deleted_at IS NULL",
    [tenantId, key]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}

export async function findServiceBySku(tenantId: string, sku: string): Promise<{ id: string } | null> {
  const key = text(sku).toUpperCase();
  if (!key) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_services WHERE tenant_id = $1::uuid AND upper(sku) = $2::text AND deleted_at IS NULL",
    [tenantId, key]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}

export async function findModelBySku(tenantId: string, sku: string): Promise<{ id: string } | null> {
  const key = text(sku).toUpperCase();
  if (!key) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_equipment_models WHERE tenant_id = $1::uuid AND upper(sku) = $2::text AND deleted_at IS NULL",
    [tenantId, key]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}
