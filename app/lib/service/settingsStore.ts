/**
 * service_settings + service_technicians (A). Tenant-scoped. No DDL.
 */

import { DEFAULT_PRICING_SETTINGS, roundMoney } from "./pricing";
import {
  bool,
  isoOrNull,
  num,
  numOrNull,
  serviceClientError,
  serviceSqlState,
  serviceTenantSql,
  strOrNull,
  type ServiceSql,
} from "./db";
import { DEFAULT_SERVICE_TIMEZONE, normalizeServiceTimezone } from "./calendar";
import {
  SERVICE_ROLES,
  type ServiceRole,
  type ServiceSettingsInput,
  type ServiceSettingsResponse,
  type ServiceSettingsRow,
  type ServiceTechnicianInput,
  type ServiceTechnicianRow,
} from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function defaultServiceSettings(tenantId: string, tenantName?: string | null): ServiceSettingsRow {
  return {
    tenantId: tenantId,
    companyName: tenantName ? String(tenantName) : null,
    companyPhone: null,
    companyEmail: null,
    companyAddress: null,
    logoUrl: null,
    laborRate: DEFAULT_PRICING_SETTINGS.laborRate,
    laborCost: DEFAULT_PRICING_SETTINGS.laborCost,
    taxRate: DEFAULT_PRICING_SETTINGS.taxRate,
    targetMargin: DEFAULT_PRICING_SETTINGS.targetMargin,
    financeApr: DEFAULT_PRICING_SETTINGS.financeApr ?? 0.0999,
    financeTermMonths: DEFAULT_PRICING_SETTINGS.financeTermMonths ?? 60,
    dayStartHour: 7,
    dayEndHour: 19,
    timezone: DEFAULT_SERVICE_TIMEZONE,
    estimateTerms: null,
    invoiceTerms: null,
    updatedAt: new Date(0).toISOString(),
  };
}

export function mapSettingsRow(row: Record<string, unknown>, tenantId: string): ServiceSettingsRow {
  return {
    tenantId: tenantId,
    companyName: strOrNull(row.company_name),
    companyPhone: strOrNull(row.company_phone),
    companyEmail: strOrNull(row.company_email),
    companyAddress: strOrNull(row.company_address),
    logoUrl: strOrNull(row.logo_url),
    laborRate: roundMoney(num(row.labor_rate)),
    laborCost: roundMoney(num(row.labor_cost)),
    taxRate: num(row.tax_rate),
    targetMargin: num(row.target_margin),
    financeApr: numOrNull(row.finance_apr),
    financeTermMonths: numOrNull(row.finance_term_months),
    dayStartHour: num(row.day_start_hour),
    dayEndHour: num(row.day_end_hour),
    timezone: normalizeServiceTimezone(row.timezone),
    estimateTerms: strOrNull(row.estimate_terms),
    invoiceTerms: strOrNull(row.invoice_terms),
    updatedAt: isoOrNull(row.updated_at) || new Date(0).toISOString(),
  };
}

export function mapTechnicianRow(row: Record<string, unknown>): ServiceTechnicianRow {
  const roleRaw = String(row.service_role || "technician");
  let serviceRole: ServiceRole = "technician";
  for (let i = 0; i < SERVICE_ROLES.length; i++) if (SERVICE_ROLES[i] === roleRaw) serviceRole = SERVICE_ROLES[i];
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    userId: strOrNull(row.user_id),
    name: String(row.name || ""),
    initials: strOrNull(row.initials),
    trade: strOrNull(row.trade),
    serviceRole: serviceRole,
    colorHue: numOrNull(row.color_hue),
    phone: strOrNull(row.phone),
    email: strOrNull(row.email),
    active: bool(row.active),
    sortOrder: num(row.sort_order),
    externalRef: strOrNull(row.external_ref),
    createdAt: isoOrNull(row.created_at) || new Date(0).toISOString(),
    updatedAt: isoOrNull(row.updated_at) || new Date(0).toISOString(),
    deletedAt: isoOrNull(row.deleted_at),
  };
}

export async function loadServiceSettings(
  sql: ServiceSql,
  tenantId: string,
  tenantName?: string | null
): Promise<ServiceSettingsResponse> {
  const rows = await sql(
    "SELECT tenant_id, company_name, company_phone, company_email, company_address, logo_url, " +
      "labor_rate, labor_cost, tax_rate, target_margin, finance_apr, finance_term_months, " +
      "day_start_hour, day_end_hour, timezone, estimate_terms, invoice_terms, updated_at " +
      "FROM public.service_settings WHERE " +
      serviceTenantSql("service_settings", "$1") +
      " LIMIT 1",
    [tenantId]
  );
  if (!rows[0]) {
    return { settings: defaultServiceSettings(tenantId, tenantName), persisted: false };
  }
  return { settings: mapSettingsRow(rows[0], tenantId), persisted: true };
}

function asFraction(value: unknown, fallback: number, label: string): number {
  if (value == null || value === "") return fallback;
  const x = num(value);
  if (!(x >= 0) || x > 1) throw serviceClientError(400, label + " must be a fraction between 0 and 1.");
  return x;
}

function asMoneyRate(value: unknown, fallback: number): number {
  if (value == null || value === "") return fallback;
  const x = num(value);
  if (!(x >= 0)) throw serviceClientError(400, "Rates cannot be negative.");
  return roundMoney(x);
}

function asHour(value: unknown, fallback: number, label: string): number {
  if (value == null || value === "") return fallback;
  const x = num(value);
  if (!(x >= 0) || x > 24) throw serviceClientError(400, label + " must be between 0 and 24.");
  return x;
}

export async function saveServiceSettings(
  sql: ServiceSql,
  tenantId: string,
  patch: Partial<ServiceSettingsInput>,
  tenantName?: string | null
): Promise<ServiceSettingsResponse> {
  const current = await loadServiceSettings(sql, tenantId, tenantName);
  const base = current.settings;
  const next: ServiceSettingsRow = {
    ...base,
    companyName: patch.companyName === undefined ? base.companyName : strOrNull(patch.companyName),
    companyPhone: patch.companyPhone === undefined ? base.companyPhone : strOrNull(patch.companyPhone),
    companyEmail: patch.companyEmail === undefined ? base.companyEmail : strOrNull(patch.companyEmail),
    companyAddress: patch.companyAddress === undefined ? base.companyAddress : strOrNull(patch.companyAddress),
    logoUrl: patch.logoUrl === undefined ? base.logoUrl : strOrNull(patch.logoUrl),
    laborRate: asMoneyRate(patch.laborRate, base.laborRate),
    laborCost: asMoneyRate(patch.laborCost, base.laborCost),
    taxRate: asFraction(patch.taxRate, base.taxRate, "Tax rate"),
    targetMargin: asFraction(patch.targetMargin, base.targetMargin, "Target margin"),
    financeApr: patch.financeApr === undefined ? base.financeApr : asFraction(patch.financeApr, base.financeApr || 0, "Finance APR"),
    financeTermMonths:
      patch.financeTermMonths === undefined
        ? base.financeTermMonths
        : (function () {
            if (patch.financeTermMonths == null) return null;
            const n = Math.round(num(patch.financeTermMonths));
            if (!(n >= 1) || n > 360) throw serviceClientError(400, "Finance term must be 1–360 months.");
            return n;
          })(),
    dayStartHour: asHour(patch.dayStartHour, base.dayStartHour, "Day start"),
    dayEndHour: asHour(patch.dayEndHour, base.dayEndHour, "Day end"),
    timezone: patch.timezone === undefined ? base.timezone : normalizeServiceTimezone(patch.timezone),
    estimateTerms: patch.estimateTerms === undefined ? base.estimateTerms : strOrNull(patch.estimateTerms),
    invoiceTerms: patch.invoiceTerms === undefined ? base.invoiceTerms : strOrNull(patch.invoiceTerms),
  };
  if (!(next.dayStartHour < next.dayEndHour)) {
    throw serviceClientError(400, "Day start must be before day end.");
  }
  const rows = await sql(
    "INSERT INTO public.service_settings (" +
      "tenant_id, company_name, company_phone, company_email, company_address, logo_url, " +
      "labor_rate, labor_cost, tax_rate, target_margin, finance_apr, finance_term_months, " +
      "day_start_hour, day_end_hour, timezone, estimate_terms, invoice_terms, updated_at" +
      ") VALUES (" +
      "$1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, now()" +
      ") ON CONFLICT (tenant_id) DO UPDATE SET " +
      "company_name = EXCLUDED.company_name, company_phone = EXCLUDED.company_phone, " +
      "company_email = EXCLUDED.company_email, company_address = EXCLUDED.company_address, " +
      "logo_url = EXCLUDED.logo_url, labor_rate = EXCLUDED.labor_rate, labor_cost = EXCLUDED.labor_cost, " +
      "tax_rate = EXCLUDED.tax_rate, target_margin = EXCLUDED.target_margin, " +
      "finance_apr = EXCLUDED.finance_apr, finance_term_months = EXCLUDED.finance_term_months, " +
      "day_start_hour = EXCLUDED.day_start_hour, day_end_hour = EXCLUDED.day_end_hour, " +
      "timezone = EXCLUDED.timezone, estimate_terms = EXCLUDED.estimate_terms, " +
      "invoice_terms = EXCLUDED.invoice_terms, updated_at = now() " +
      "RETURNING tenant_id, company_name, company_phone, company_email, company_address, logo_url, " +
      "labor_rate, labor_cost, tax_rate, target_margin, finance_apr, finance_term_months, " +
      "day_start_hour, day_end_hour, timezone, estimate_terms, invoice_terms, updated_at",
    [
      tenantId,
      next.companyName,
      next.companyPhone,
      next.companyEmail,
      next.companyAddress,
      next.logoUrl,
      next.laborRate,
      next.laborCost,
      next.taxRate,
      next.targetMargin,
      next.financeApr,
      next.financeTermMonths,
      next.dayStartHour,
      next.dayEndHour,
      next.timezone,
      next.estimateTerms,
      next.invoiceTerms,
    ]
  );
  if (!rows[0]) throw new Error("service settings save returned no row");
  return { settings: mapSettingsRow(rows[0], tenantId), persisted: true };
}

export async function listServiceTechnicians(sql: ServiceSql, tenantId: string): Promise<ServiceTechnicianRow[]> {
  const rows = await sql(
    "SELECT id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, " +
      "active, sort_order, external_ref, created_at, updated_at, deleted_at " +
      "FROM public.service_technicians WHERE " +
      serviceTenantSql("service_technicians", "$1") +
      " AND deleted_at IS NULL ORDER BY sort_order ASC, name ASC",
    [tenantId]
  );
  const out: ServiceTechnicianRow[] = [];
  for (let i = 0; i < rows.length; i++) out.push(mapTechnicianRow(rows[i]));
  return out;
}

function asRole(value: unknown, fallback: ServiceRole): ServiceRole {
  if (value == null || value === "") return fallback;
  const s = String(value);
  for (let i = 0; i < SERVICE_ROLES.length; i++) if (SERVICE_ROLES[i] === s) return SERVICE_ROLES[i];
  throw serviceClientError(400, "Unknown service role.");
}

function asUuidOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  if (!UUID_RE.test(s)) throw serviceClientError(400, "User id must be a UUID.");
  return s;
}

async function assertUserInTenant(sql: ServiceSql, tenantId: string, userId: string | null): Promise<void> {
  if (!userId) return;
  const rows = await sql(
    "SELECT 1 FROM public.memberships WHERE tenant_id = $1::uuid AND CAST(user_id AS text) = $2 LIMIT 1",
    [tenantId, userId]
  );
  if (!rows[0]) throw serviceClientError(400, "That login is not a member of this company.");
}

export function initialsFromName(name: string): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "";
  const a = parts[0].charAt(0);
  const b = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return (a + b).toUpperCase();
}

function hueFromName(name: string): number {
  let h = 0;
  const s = String(name || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

function wrapUniqueUser(e: unknown): never {
  if (serviceSqlState(e) === "23505") {
    throw serviceClientError(409, "That login is already linked to a technician.");
  }
  throw e;
}

export async function createServiceTechnician(
  sql: ServiceSql,
  tenantId: string,
  input: ServiceTechnicianInput
): Promise<ServiceTechnicianRow> {
  const name = String(input.name || "").trim();
  if (!name) throw serviceClientError(400, "Name is required.");
  const initials = strOrNull(input.initials) || initialsFromName(name);
  const serviceRole = asRole(input.serviceRole, "technician");
  const userId = asUuidOrNull(input.userId);
  await assertUserInTenant(sql, tenantId, userId);
  const colorHue = input.colorHue == null ? hueFromName(name) : Math.round(num(input.colorHue));
  if (colorHue < 0 || colorHue > 359) throw serviceClientError(400, "Color hue must be 0–359.");
  const active = input.active === undefined ? true : !!input.active;
  let sortOrder = input.sortOrder;
  if (sortOrder == null) {
    const maxRows = await sql(
      "SELECT COALESCE(MAX(sort_order), -1)::int AS n FROM public.service_technicians WHERE " +
        serviceTenantSql("service_technicians", "$1") +
        " AND deleted_at IS NULL",
      [tenantId]
    );
    sortOrder = num(maxRows[0] && maxRows[0].n) + 1;
  } else {
    sortOrder = Math.round(num(sortOrder));
    if (sortOrder < 0) throw serviceClientError(400, "Sort order cannot be negative.");
  }
  let rows: Record<string, unknown>[];
  try {
    rows = await sql(
      "INSERT INTO public.service_technicians (" +
        "tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, active, sort_order" +
        ") VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11) " +
        "RETURNING id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, " +
        "active, sort_order, external_ref, created_at, updated_at, deleted_at",
      [
        tenantId,
        userId,
        name,
        initials,
        strOrNull(input.trade),
        serviceRole,
        colorHue,
        strOrNull(input.phone),
        strOrNull(input.email),
        active,
        sortOrder,
      ]
    );
  } catch (e) {
    wrapUniqueUser(e);
  }
  if (!rows[0]) throw new Error("service technician insert returned no row");
  return mapTechnicianRow(rows[0]);
}

export async function updateServiceTechnician(
  sql: ServiceSql,
  tenantId: string,
  id: string,
  patch: Partial<ServiceTechnicianInput>
): Promise<ServiceTechnicianRow> {
  if (!UUID_RE.test(String(id || ""))) throw serviceClientError(400, "Technician id must be a UUID.");
  const existing = await sql(
    "SELECT id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, " +
      "active, sort_order, external_ref, created_at, updated_at, deleted_at " +
      "FROM public.service_technicians WHERE " +
      serviceTenantSql("service_technicians", "$1") +
      " AND id = $2::uuid AND deleted_at IS NULL LIMIT 1",
    [tenantId, id]
  );
  if (!existing[0]) throw serviceClientError(404, "Technician not found.");
  const cur = mapTechnicianRow(existing[0]);
  const name = patch.name === undefined ? cur.name : String(patch.name || "").trim();
  if (!name) throw serviceClientError(400, "Name is required.");
  const next = {
    name: name,
    initials: patch.initials === undefined ? cur.initials : strOrNull(patch.initials) || initialsFromName(name),
    trade: patch.trade === undefined ? cur.trade : strOrNull(patch.trade),
    serviceRole: patch.serviceRole === undefined ? cur.serviceRole : asRole(patch.serviceRole, cur.serviceRole),
    colorHue:
      patch.colorHue === undefined
        ? cur.colorHue
        : patch.colorHue == null
          ? null
          : (function () {
              const h = Math.round(num(patch.colorHue));
              if (h < 0 || h > 359) throw serviceClientError(400, "Color hue must be 0–359.");
              return h;
            })(),
    phone: patch.phone === undefined ? cur.phone : strOrNull(patch.phone),
    email: patch.email === undefined ? cur.email : strOrNull(patch.email),
    active: patch.active === undefined ? cur.active : !!patch.active,
    sortOrder:
      patch.sortOrder === undefined
        ? cur.sortOrder
        : (function () {
            const n = Math.round(num(patch.sortOrder));
            if (n < 0) throw serviceClientError(400, "Sort order cannot be negative.");
            return n;
          })(),
    userId: patch.userId === undefined ? cur.userId : asUuidOrNull(patch.userId),
  };
  if (patch.userId !== undefined) await assertUserInTenant(sql, tenantId, next.userId);
  let rows: Record<string, unknown>[];
  try {
    rows = await sql(
      "UPDATE public.service_technicians SET user_id = $3::uuid, name = $4, initials = $5, trade = $6, " +
        "service_role = $7, color_hue = $8, phone = $9, email = $10, active = $11, sort_order = $12, updated_at = now() " +
        "WHERE " +
        serviceTenantSql("service_technicians", "$1") +
        " AND id = $2::uuid AND deleted_at IS NULL " +
        "RETURNING id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, " +
        "active, sort_order, external_ref, created_at, updated_at, deleted_at",
      [
        tenantId,
        id,
        next.userId,
        next.name,
        next.initials,
        next.trade,
        next.serviceRole,
        next.colorHue,
        next.phone,
        next.email,
        next.active,
        next.sortOrder,
      ]
    );
  } catch (e) {
    wrapUniqueUser(e);
  }
  if (!rows[0]) throw serviceClientError(404, "Technician not found.");
  return mapTechnicianRow(rows[0]);
}

export async function deactivateServiceTechnician(sql: ServiceSql, tenantId: string, id: string): Promise<{ ok: true }> {
  if (!UUID_RE.test(String(id || ""))) throw serviceClientError(404, "Technician not found.");
  const rows = await sql(
    "UPDATE public.service_technicians SET deleted_at = now(), active = FALSE, updated_at = now() " +
      "WHERE " +
      serviceTenantSql("service_technicians", "$1") +
      " AND id = $2::uuid AND deleted_at IS NULL RETURNING id",
    [tenantId, id]
  );
  if (!rows[0]) throw serviceClientError(404, "Technician not found.");
  return { ok: true };
}
