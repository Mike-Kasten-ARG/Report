/**
 * AskMike Service customers, locations, and installed equipment.
 * Every statement is $n-bound and tenant-scoped. Never trust tenant_id from the body.
 */

import { AUDIT_ACTIONS, writeAuditEvent } from "../audit";
import { nextNumber } from "./db";
import { likeEscape, parseDateOrNull, parseYearOrNull, phoneDigits } from "./b/parse";
import {
  isServiceMissingRelation,
  isServiceUniqueViolation,
  isServiceUuid,
  requireUuid,
  runServiceSql,
  runServiceTxn,
  serviceClientError,
  serviceSql,
  uniqueConstraintName,
  wrapServiceDb,
} from "./b/storeSql";
import { CUSTOMER_TYPES, type CustomerType } from "./types";

export { CUSTOMER_TYPES, type CustomerType };

export type ServiceCustomerListRow = {
  id: string;
  number: number | null;
  name: string;
  customerType: CustomerType;
  phone: string | null;
  email: string | null;
  member: boolean;
  customerSince: number | null;
  doNotService: boolean;
  primaryAddress: string | null;
  locationCount: number;
  equipmentCount: number;
  balance: number;
  externalRef: string | null;
};

export type ServiceLocation = {
  id: string;
  customerId: string;
  label: string;
  address: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  accessNotes: string | null;
  isPrimary: boolean;
  externalRef: string | null;
  equipmentCount: number;
};

export type ServiceEquipmentHistoryJob = {
  id: string;
  number: number;
  jobType: string;
  summary: string;
  status: string;
};

export type ServiceEquipmentHistoryEstimate = {
  id: string;
  number: number;
  name: string;
  status: string;
  jobId: string;
};

export type ServiceInstalledEquipment = {
  id: string;
  locationId: string;
  customerId: string | null;
  modelId: string | null;
  brand: string | null;
  modelName: string | null;
  modelSku: string | null;
  replacePrice: number | null;
  description: string | null;
  installYear: number | null;
  ageYears: number | null;
  serial: string | null;
  whereInstalled: string | null;
  warrantyExpires: string | null;
  notes: string | null;
  externalRef: string | null;
  jobs: ServiceEquipmentHistoryJob[];
  locationJobs: ServiceEquipmentHistoryJob[];
  estimates: ServiceEquipmentHistoryEstimate[];
};

export type ServiceCustomerDetail = ServiceCustomerListRow & {
  billingAddress: string | null;
  billingCity: string | null;
  billingState: string | null;
  billingZip: string | null;
  notes: string | null;
  locations: ServiceLocation[];
  jobs: ServiceEquipmentHistoryJob[];
  invoices: { id: string; number: number; invoiceDate: string | null; total: number; status: string }[];
};

export type CustomerWriteResult = ServiceCustomerDetail & { restored?: boolean };

export type CustomerWriteInput = {
  name?: unknown;
  customerType?: unknown;
  phone?: unknown;
  email?: unknown;
  billingAddress?: unknown;
  billingCity?: unknown;
  billingState?: unknown;
  billingZip?: unknown;
  customerSince?: unknown;
  notes?: unknown;
  doNotService?: unknown;
  externalRef?: unknown;
};

export type LocationWriteInput = {
  customerId?: unknown;
  label?: unknown;
  address?: unknown;
  city?: unknown;
  state?: unknown;
  zip?: unknown;
  accessNotes?: unknown;
  isPrimary?: unknown;
  externalRef?: unknown;
};

export type EquipmentWriteInput = {
  locationId?: unknown;
  modelId?: unknown;
  description?: unknown;
  installYear?: unknown;
  serial?: unknown;
  whereInstalled?: unknown;
  warrantyExpires?: unknown;
  notes?: unknown;
  externalRef?: unknown;
};

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function textOrNull(value: unknown, max = 500): string | null {
  const out = String(value == null ? "" : value).trim().slice(0, max);
  return out || null;
}

function boolish(value: unknown, fallback = false): boolean {
  if (value === true || value === 1 || value === "t" || value === "true") return true;
  if (value === false || value === 0 || value === "f" || value === "false") return false;
  if (value == null || value === "") return fallback;
  const s = String(value).trim().toLowerCase();
  if (s === "1" || s === "yes" || s === "y") return true;
  if (s === "0" || s === "no" || s === "n") return false;
  return fallback;
}

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function intOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseCustomerType(value: unknown, fallback: CustomerType = "Residential"): CustomerType {
  const raw = String(value == null ? "" : value).trim();
  for (let i = 0; i < CUSTOMER_TYPES.length; i++) {
    if (CUSTOMER_TYPES[i].toLowerCase() === raw.toLowerCase()) return CUSTOMER_TYPES[i];
  }
  if (raw) throw serviceClientError(400, "Invalid customer type");
  return fallback;
}

function requireName(value: unknown): string {
  const name = text(value).slice(0, 200);
  if (!name) throw serviceClientError(400, "Name is required");
  return name;
}

function requireAddress(value: unknown): string {
  const address = text(value).slice(0, 300);
  if (!address) throw serviceClientError(400, "Address is required");
  return address;
}

function isoDate(value: unknown): string | null {
  return parseDateOrNull(value);
}

function currentYear(): number {
  return new Date().getFullYear();
}

function ageYears(installYear: number | null): number | null {
  if (installYear == null) return null;
  return Math.max(0, currentYear() - installYear);
}

function formatPrimaryAddress(row: Record<string, unknown>): string | null {
  const parts = [text(row.primary_address), text(row.primary_city)].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

const CUSTOMER_LIST_SQL =
  "SELECT c.id, c.number, c.name, c.customer_type, c.phone, c.email, c.customer_since, c.do_not_service, " +
  "c.external_ref, " +
  "EXISTS (SELECT 1 FROM public.service_memberships m WHERE m.tenant_id = c.tenant_id AND m.customer_id = c.id AND m.status = 'active') AS member, " +
  "(SELECT loc.address FROM public.service_locations loc WHERE loc.tenant_id = c.tenant_id AND loc.customer_id = c.id AND loc.deleted_at IS NULL ORDER BY loc.is_primary DESC, loc.created_at ASC LIMIT 1) AS primary_address, " +
  "(SELECT loc.city FROM public.service_locations loc WHERE loc.tenant_id = c.tenant_id AND loc.customer_id = c.id AND loc.deleted_at IS NULL ORDER BY loc.is_primary DESC, loc.created_at ASC LIMIT 1) AS primary_city, " +
  "(SELECT COUNT(*)::int FROM public.service_locations loc WHERE loc.tenant_id = c.tenant_id AND loc.customer_id = c.id AND loc.deleted_at IS NULL) AS location_count, " +
  "(SELECT COUNT(*)::int FROM public.service_installed_equipment e JOIN public.service_locations loc ON loc.id = e.location_id AND loc.tenant_id = e.tenant_id WHERE e.tenant_id = c.tenant_id AND loc.customer_id = c.id AND e.deleted_at IS NULL AND loc.deleted_at IS NULL) AS equipment_count, " +
  "COALESCE((SELECT SUM(inv.total - inv.paid_total) FROM public.service_invoices inv WHERE inv.tenant_id = c.tenant_id AND inv.customer_id = c.id AND inv.voided_at IS NULL AND inv.status IN ('unpaid','partial')), 0) AS balance " +
  "FROM public.service_customers c " +
  "WHERE c.tenant_id = $1::uuid AND c.deleted_at IS NULL " +
  "AND ($2::text = '' OR c.customer_type = $2::text) " +
  "AND ($3::text = '' OR lower(c.name) LIKE '%' || lower($3::text) || '%' ESCAPE '\\' OR coalesce(c.phone,'') LIKE '%' || $3::text || '%' ESCAPE '\\' OR coalesce(c.email,'') LIKE '%' || lower($3::text) || '%' ESCAPE '\\' OR EXISTS (SELECT 1 FROM public.service_locations loc WHERE loc.tenant_id = c.tenant_id AND loc.customer_id = c.id AND loc.deleted_at IS NULL AND (lower(loc.address) LIKE '%' || lower($3::text) || '%' ESCAPE '\\' OR lower(coalesce(loc.city,'')) LIKE '%' || lower($3::text) || '%' ESCAPE '\\'))) " +
  "ORDER BY lower(c.name) ASC LIMIT $4::int";

export function listCustomersQuery(tenantId: string, opts?: { q?: string; type?: string; limit?: number }): { text: string; values: unknown[] } {
  const typeFilter = String((opts && opts.type) || "").trim();
  const type = typeFilter && typeFilter.toLowerCase() !== "all" ? parseCustomerType(typeFilter) : "";
  const q = likeEscape(text(opts && opts.q).slice(0, 120));
  let limit = Number(opts && opts.limit);
  if (!Number.isFinite(limit) || limit < 1) limit = 200;
  if (limit > 500) limit = 500;
  return { text: CUSTOMER_LIST_SQL, values: [tenantId, type, q, limit] };
}

function mapListRow(row: Record<string, unknown>): ServiceCustomerListRow {
  return {
    id: String(row.id),
    number: intOrNull(row.number),
    name: text(row.name),
    customerType: parseCustomerType(row.customer_type),
    phone: textOrNull(row.phone, 40),
    email: textOrNull(row.email, 120),
    member: boolish(row.member),
    customerSince: intOrNull(row.customer_since),
    doNotService: boolish(row.do_not_service),
    primaryAddress: formatPrimaryAddress(row),
    locationCount: Number(row.location_count) || 0,
    equipmentCount: Number(row.equipment_count) || 0,
    balance: money(row.balance),
    externalRef: textOrNull(row.external_ref, 80),
  };
}

export async function listCustomers(
  tenantId: string,
  opts?: { q?: string; type?: string; limit?: number }
): Promise<ServiceCustomerListRow[]> {
  return wrapServiceDb(async function () {
    const q = listCustomersQuery(tenantId, opts);
    const rows = await runServiceSql(q.text, q.values);
    return rows.map(mapListRow);
  });
}

export function getCustomerQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT c.id, c.number, c.name, c.customer_type, c.phone, c.email, c.billing_address, c.billing_city, c.billing_state, c.billing_zip, " +
      "c.customer_since, c.notes, c.do_not_service, c.external_ref, " +
      "EXISTS (SELECT 1 FROM public.service_memberships m WHERE m.tenant_id = c.tenant_id AND m.customer_id = c.id AND m.status = 'active') AS member, " +
      "(SELECT loc.address FROM public.service_locations loc WHERE loc.tenant_id = c.tenant_id AND loc.customer_id = c.id AND loc.deleted_at IS NULL ORDER BY loc.is_primary DESC, loc.created_at ASC LIMIT 1) AS primary_address, " +
      "(SELECT loc.city FROM public.service_locations loc WHERE loc.tenant_id = c.tenant_id AND loc.customer_id = c.id AND loc.deleted_at IS NULL ORDER BY loc.is_primary DESC, loc.created_at ASC LIMIT 1) AS primary_city, " +
      "(SELECT COUNT(*)::int FROM public.service_locations loc WHERE loc.tenant_id = c.tenant_id AND loc.customer_id = c.id AND loc.deleted_at IS NULL) AS location_count, " +
      "(SELECT COUNT(*)::int FROM public.service_installed_equipment e JOIN public.service_locations loc ON loc.id = e.location_id AND loc.tenant_id = e.tenant_id WHERE e.tenant_id = c.tenant_id AND loc.customer_id = c.id AND e.deleted_at IS NULL AND loc.deleted_at IS NULL) AS equipment_count, " +
      "COALESCE((SELECT SUM(inv.total - inv.paid_total) FROM public.service_invoices inv WHERE inv.tenant_id = c.tenant_id AND inv.customer_id = c.id AND inv.voided_at IS NULL AND inv.status IN ('unpaid','partial')), 0) AS balance " +
      "FROM public.service_customers c WHERE c.tenant_id = $1::uuid AND c.id = $2::uuid AND c.deleted_at IS NULL",
    values: [tenantId, id],
  };
}

export function listLocationsQuery(tenantId: string, customerId: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT loc.id, loc.customer_id, loc.label, loc.address, loc.city, loc.state, loc.zip, loc.access_notes, loc.is_primary, loc.external_ref, " +
      "(SELECT COUNT(*)::int FROM public.service_installed_equipment e WHERE e.tenant_id = loc.tenant_id AND e.location_id = loc.id AND e.deleted_at IS NULL) AS equipment_count " +
      "FROM public.service_locations loc WHERE loc.tenant_id = $1::uuid AND loc.customer_id = $2::uuid AND loc.deleted_at IS NULL " +
      "ORDER BY loc.is_primary DESC, lower(loc.label) ASC",
    values: [tenantId, customerId],
  };
}

function mapLocation(row: Record<string, unknown>): ServiceLocation {
  return {
    id: String(row.id),
    customerId: String(row.customer_id),
    label: text(row.label, "Home"),
    address: text(row.address),
    city: textOrNull(row.city, 80),
    state: textOrNull(row.state, 40),
    zip: textOrNull(row.zip, 20),
    accessNotes: textOrNull(row.access_notes, 2000),
    isPrimary: boolish(row.is_primary),
    externalRef: textOrNull(row.external_ref, 80),
    equipmentCount: Number(row.equipment_count) || 0,
  };
}

export async function listLocations(tenantId: string, customerId: string): Promise<ServiceLocation[]> {
  requireUuid(customerId, "Customer is required");
  return wrapServiceDb(async function () {
    const q = listLocationsQuery(tenantId, customerId);
    const rows = await runServiceSql(q.text, q.values);
    return rows.map(mapLocation);
  });
}

export function listEquipmentQuery(
  tenantId: string,
  opts: { locationId?: string | null; customerId?: string | null }
): { text: string; values: unknown[] } {
  const locationId = opts.locationId ? String(opts.locationId).trim() : "";
  const customerId = opts.customerId ? String(opts.customerId).trim() : "";
  if (locationId && !isServiceUuid(locationId)) throw serviceClientError(400, "Location is required");
  if (customerId && !isServiceUuid(customerId)) throw serviceClientError(400, "Customer is required");
  return {
    text:
      "SELECT e.id, e.location_id, loc.customer_id, e.model_id, e.description, e.install_year, e.serial, e.where_installed, e.warranty_expires, e.notes, e.external_ref, " +
      "m.brand, m.name AS model_name, m.sku AS model_sku, m.price AS replace_price " +
      "FROM public.service_installed_equipment e " +
      "JOIN public.service_locations loc ON loc.id = e.location_id AND loc.tenant_id = e.tenant_id " +
      "LEFT JOIN public.service_equipment_models m ON m.id = e.model_id AND m.tenant_id = e.tenant_id AND m.deleted_at IS NULL " +
      "WHERE e.tenant_id = $1::uuid AND e.deleted_at IS NULL AND loc.deleted_at IS NULL " +
      "AND ($2::uuid IS NULL OR e.location_id = $2::uuid) " +
      "AND ($3::uuid IS NULL OR loc.customer_id = $3::uuid) " +
      "ORDER BY loc.label ASC, e.created_at ASC",
    values: [tenantId, locationId || null, customerId || null],
  };
}

function mapEquipment(
  row: Record<string, unknown>,
  jobs: ServiceEquipmentHistoryJob[],
  estimates: ServiceEquipmentHistoryEstimate[],
  locationJobs: ServiceEquipmentHistoryJob[] = []
): ServiceInstalledEquipment {
  const year = intOrNull(row.install_year);
  return {
    id: String(row.id),
    locationId: String(row.location_id),
    customerId: row.customer_id ? String(row.customer_id) : null,
    modelId: row.model_id ? String(row.model_id) : null,
    brand: textOrNull(row.brand, 80),
    modelName: textOrNull(row.model_name, 200),
    modelSku: textOrNull(row.model_sku, 80),
    replacePrice: row.replace_price == null ? null : money(row.replace_price),
    description: textOrNull(row.description, 300),
    installYear: year,
    ageYears: ageYears(year),
    serial: textOrNull(row.serial, 80),
    whereInstalled: textOrNull(row.where_installed, 120),
    warrantyExpires: isoDate(row.warranty_expires),
    notes: textOrNull(row.notes, 2000),
    externalRef: textOrNull(row.external_ref, 80),
    jobs: jobs,
    locationJobs: locationJobs,
    estimates: estimates,
  };
}

export function equipmentJobsQuery(tenantId: string, equipmentId: string, _locationId?: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT DISTINCT j.id, j.number, j.job_type, j.summary, j.status " +
      "FROM public.service_estimate_lines ln " +
      "JOIN public.service_estimate_options opt ON opt.id = ln.option_id AND opt.tenant_id = ln.tenant_id " +
      "JOIN public.service_estimates est ON est.id = opt.estimate_id AND est.tenant_id = ln.tenant_id AND est.deleted_at IS NULL " +
      "JOIN public.service_jobs j ON j.id = est.job_id AND j.tenant_id = ln.tenant_id AND j.deleted_at IS NULL " +
      "WHERE ln.tenant_id = $1::uuid AND ln.installed_equipment_id = $2::uuid " +
      "ORDER BY j.number DESC LIMIT $3::int",
    values: [tenantId, equipmentId, 50],
  };
}

export function equipmentLocationJobsQuery(tenantId: string, locationId: string, equipmentId: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT DISTINCT j.id, j.number, j.job_type, j.summary, j.status " +
      "FROM public.service_jobs j " +
      "WHERE j.tenant_id = $1::uuid AND j.deleted_at IS NULL AND j.location_id = $2::uuid " +
      "AND NOT EXISTS ( " +
      "SELECT 1 FROM public.service_estimate_lines ln " +
      "JOIN public.service_estimate_options opt ON opt.id = ln.option_id AND opt.tenant_id = ln.tenant_id " +
      "JOIN public.service_estimates est ON est.id = opt.estimate_id AND est.tenant_id = ln.tenant_id AND est.deleted_at IS NULL " +
      "WHERE ln.tenant_id = j.tenant_id AND est.job_id = j.id AND ln.installed_equipment_id = $3::uuid" +
      ") " +
      "ORDER BY j.number DESC LIMIT $4::int",
    values: [tenantId, locationId, equipmentId, 50],
  };
}

export function equipmentEstimatesQuery(tenantId: string, equipmentId: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT DISTINCT est.id, est.number, est.name, est.status, est.job_id " +
      "FROM public.service_estimates est " +
      "JOIN public.service_estimate_options opt ON opt.estimate_id = est.id AND opt.tenant_id = est.tenant_id " +
      "JOIN public.service_estimate_lines ln ON ln.option_id = opt.id AND ln.tenant_id = est.tenant_id " +
      "WHERE est.tenant_id = $1::uuid AND est.deleted_at IS NULL AND ln.installed_equipment_id = $2::uuid " +
      "ORDER BY est.number DESC LIMIT $3::int",
    values: [tenantId, equipmentId, 50],
  };
}

function mapHistoryJob(row: Record<string, unknown>): ServiceEquipmentHistoryJob {
  return {
    id: String(row.id),
    number: Number(row.number) || 0,
    jobType: text(row.job_type, "Repair"),
    summary: text(row.summary),
    status: text(row.status, "unassigned"),
  };
}

async function loadEquipmentHistory(
  tenantId: string,
  equipmentId: string,
  locationId: string
): Promise<{
  jobs: ServiceEquipmentHistoryJob[];
  estimates: ServiceEquipmentHistoryEstimate[];
  locationJobs: ServiceEquipmentHistoryJob[];
}> {
  let jobs: ServiceEquipmentHistoryJob[] = [];
  let estimates: ServiceEquipmentHistoryEstimate[] = [];
  let locationJobs: ServiceEquipmentHistoryJob[] = [];
  try {
    const jq = equipmentJobsQuery(tenantId, equipmentId);
    const jrows = await runServiceSql(jq.text, jq.values);
    jobs = jrows.map(mapHistoryJob);
  } catch (e) {
    if (!isServiceMissingRelation(e)) throw e;
  }
  try {
    const lq = equipmentLocationJobsQuery(tenantId, locationId, equipmentId);
    const lrows = await runServiceSql(lq.text, lq.values);
    locationJobs = lrows.map(mapHistoryJob);
  } catch (e) {
    if (!isServiceMissingRelation(e)) throw e;
  }
  try {
    const eq = equipmentEstimatesQuery(tenantId, equipmentId);
    const erows = await runServiceSql(eq.text, eq.values);
    estimates = erows.map(function (row) {
      return {
        id: String(row.id),
        number: Number(row.number) || 0,
        name: text(row.name),
        status: text(row.status, "draft"),
        jobId: String(row.job_id),
      };
    });
  } catch (e) {
    if (!isServiceMissingRelation(e)) throw e;
  }
  return { jobs: jobs, estimates: estimates, locationJobs: locationJobs };
}

export async function listEquipment(
  tenantId: string,
  opts?: { locationId?: string | null; customerId?: string | null; withHistory?: boolean }
): Promise<ServiceInstalledEquipment[]> {
  return wrapServiceDb(async function () {
    const q = listEquipmentQuery(tenantId, { locationId: opts && opts.locationId, customerId: opts && opts.customerId });
    const rows = await runServiceSql(q.text, q.values);
    const out: ServiceInstalledEquipment[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let jobs: ServiceEquipmentHistoryJob[] = [];
      let estimates: ServiceEquipmentHistoryEstimate[] = [];
      let locationJobs: ServiceEquipmentHistoryJob[] = [];
      if (opts && opts.withHistory) {
        const hist = await loadEquipmentHistory(tenantId, String(row.id), String(row.location_id));
        jobs = hist.jobs;
        estimates = hist.estimates;
        locationJobs = hist.locationJobs;
      }
      out.push(mapEquipment(row, jobs, estimates, locationJobs));
    }
    return out;
  });
}

export async function getCustomer(tenantId: string, id: string): Promise<ServiceCustomerDetail> {
  const customerId = requireUuid(id, "Customer is required");
  return wrapServiceDb(async function () {
    const q = getCustomerQuery(tenantId, customerId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Customer not found");
    const base = mapListRow(rows[0]);
    const locations = (await runServiceSql(listLocationsQuery(tenantId, customerId).text, listLocationsQuery(tenantId, customerId).values)).map(mapLocation);
    let jobs: ServiceEquipmentHistoryJob[] = [];
    let invoices: ServiceCustomerDetail["invoices"] = [];
    try {
      const jobRows = await runServiceSql(
        "SELECT id, number, job_type, summary, status FROM public.service_jobs WHERE tenant_id = $1::uuid AND customer_id = $2::uuid AND deleted_at IS NULL ORDER BY number DESC LIMIT $3::int",
        [tenantId, customerId, 50]
      );
      jobs = jobRows.map(function (row) {
        return {
          id: String(row.id),
          number: Number(row.number) || 0,
          jobType: text(row.job_type, "Repair"),
          summary: text(row.summary),
          status: text(row.status, "unassigned"),
        };
      });
    } catch (e) {
      if (!isServiceMissingRelation(e)) throw e;
    }
    try {
      const invRows = await runServiceSql(
        "SELECT id, number, invoice_date, total, status FROM public.service_invoices WHERE tenant_id = $1::uuid AND customer_id = $2::uuid AND voided_at IS NULL ORDER BY invoice_date DESC NULLS LAST LIMIT $3::int",
        [tenantId, customerId, 50]
      );
      invoices = invRows.map(function (row) {
        return {
          id: String(row.id),
          number: Number(row.number) || 0,
          invoiceDate: isoDate(row.invoice_date),
          total: money(row.total),
          status: text(row.status, "unpaid"),
        };
      });
    } catch (e) {
      if (!isServiceMissingRelation(e)) throw e;
    }
    return {
      ...base,
      billingAddress: textOrNull(rows[0].billing_address, 300),
      billingCity: textOrNull(rows[0].billing_city, 80),
      billingState: textOrNull(rows[0].billing_state, 40),
      billingZip: textOrNull(rows[0].billing_zip, 20),
      notes: textOrNull(rows[0].notes, 8000),
      locations: locations,
      jobs: jobs,
      invoices: invoices,
    };
  });
}

export function createCustomerQuery(
  tenantId: string,
  input: {
    number: number;
    name: string;
    customerType: CustomerType;
    phone: string | null;
    email: string | null;
    billingAddress: string | null;
    billingCity: string | null;
    billingState: string | null;
    billingZip: string | null;
    customerSince: number | null;
    notes: string | null;
    doNotService: boolean;
    externalRef: string | null;
    createdBy: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_customers (tenant_id, number, name, customer_type, phone, email, billing_address, billing_city, billing_state, billing_zip, customer_since, notes, do_not_service, external_ref, created_by) " +
      "VALUES ($1::uuid, $2::bigint, $3::text, $4::text, $5::text, $6::text, $7::text, $8::text, $9::text, $10::text, $11::int, $12::text, $13::boolean, $14::text, $15::text) " +
      "RETURNING id",
    values: [
      tenantId,
      input.number,
      input.name,
      input.customerType,
      input.phone,
      input.email,
      input.billingAddress,
      input.billingCity,
      input.billingState,
      input.billingZip,
      input.customerSince,
      input.notes,
      input.doNotService,
      input.externalRef,
      input.createdBy,
    ],
  };
}

export function restoreCustomerQuery(
  tenantId: string,
  id: string,
  input: {
    name: string;
    customerType: CustomerType;
    phone: string | null;
    email: string | null;
    billingAddress: string | null;
    billingCity: string | null;
    billingState: string | null;
    billingZip: string | null;
    customerSince: number | null;
    notes: string | null;
    doNotService: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "WITH prior AS (SELECT id, deleted_at FROM public.service_customers WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NOT NULL), " +
      "restored AS (UPDATE public.service_customers c SET deleted_at = NULL, name = $3::text, customer_type = $4::text, phone = $5::text, email = $6::text, billing_address = $7::text, billing_city = $8::text, billing_state = $9::text, billing_zip = $10::text, customer_since = $11::int, notes = $12::text, do_not_service = $13::boolean, external_ref = $14::text, updated_at = now() " +
      "FROM prior WHERE c.tenant_id = $1::uuid AND c.id = prior.id RETURNING c.id), " +
      "locs AS (UPDATE public.service_locations loc SET deleted_at = NULL, updated_at = now() FROM prior " +
      "WHERE loc.tenant_id = $1::uuid AND loc.customer_id = prior.id AND loc.deleted_at IS NOT NULL AND loc.deleted_at = prior.deleted_at), " +
      "eq AS (UPDATE public.service_installed_equipment e SET deleted_at = NULL, updated_at = now() FROM prior, public.service_locations loc " +
      "WHERE loc.tenant_id = $1::uuid AND loc.customer_id = prior.id AND e.tenant_id = $1::uuid AND e.location_id = loc.id AND e.deleted_at IS NOT NULL AND e.deleted_at = prior.deleted_at) " +
      "SELECT id FROM restored",
    values: [
      tenantId,
      id,
      input.name,
      input.customerType,
      input.phone,
      input.email,
      input.billingAddress,
      input.billingCity,
      input.billingState,
      input.billingZip,
      input.customerSince,
      input.notes,
      input.doNotService,
      input.externalRef,
    ],
  };
}

async function restoreSameTenantCustomer(
  tenantId: string,
  createdBy: string,
  id: string,
  payload: {
    name: string;
    customerType: CustomerType;
    phone: string | null;
    email: string | null;
    billingAddress: string | null;
    billingCity: string | null;
    billingState: string | null;
    billingZip: string | null;
    customerSince: number | null;
    notes: string | null;
    doNotService: boolean;
    externalRef: string | null;
  }
): Promise<CustomerWriteResult> {
  const q = restoreCustomerQuery(tenantId, id, payload);
  const rows = await runServiceSql(q.text, q.values);
  if (!rows.length) throw serviceClientError(409, "That record already exists");
  await writeAuditEvent({
    tenantId: tenantId,
    actorUsername: createdBy,
    action: AUDIT_ACTIONS.SERVICE_CUSTOMER_RESTORE,
    entityType: "service_customer",
    entityId: id,
    summary: "Restored service customer " + id,
    after: { id: id, externalRef: payload.externalRef },
  });
  const detail = await getCustomer(tenantId, id);
  return Object.assign(detail, { restored: true });
}

export async function createCustomer(
  tenantId: string,
  createdBy: string,
  input: CustomerWriteInput
): Promise<CustomerWriteResult> {
  const name = requireName(input.name);
  return wrapServiceDb(async function () {
    const fields = {
      name: name,
      customerType: parseCustomerType(input.customerType),
      phone: textOrNull(input.phone, 40),
      email: textOrNull(input.email, 120),
      billingAddress: textOrNull(input.billingAddress, 300),
      billingCity: textOrNull(input.billingCity, 80),
      billingState: textOrNull(input.billingState, 40),
      billingZip: textOrNull(input.billingZip, 20),
      customerSince: parseYearOrNull(input.customerSince),
      notes: textOrNull(input.notes, 8000),
      doNotService: boolish(input.doNotService),
      externalRef: textOrNull(input.externalRef, 80),
      createdBy: textOrNull(createdBy, 80),
    };
    if (fields.externalRef) {
      const live = await findCustomerByExternalRef(tenantId, fields.externalRef);
      if (live) throw serviceClientError(409, "That record already exists");
      const dead = await findDeletedCustomerByExternalRef(tenantId, fields.externalRef);
      if (dead) return restoreSameTenantCustomer(tenantId, createdBy, dead.id, fields);
    }
    const payload = {
      number: await nextNumber(serviceSql(), tenantId, "customer"),
      ...fields,
    };
    try {
      const q = createCustomerQuery(tenantId, payload);
      const rows = await runServiceSql(q.text, q.values);
      const id = String(rows[0] && rows[0].id);
      return getCustomer(tenantId, id);
    } catch (e) {
      if (isServiceUniqueViolation(e) && uniqueConstraintName(e) === "service_customers_ext_uq") {
        const dead = payload.externalRef ? await findDeletedCustomerByExternalRef(tenantId, payload.externalRef) : null;
        if (dead) return restoreSameTenantCustomer(tenantId, createdBy, dead.id, payload);
        throw serviceClientError(409, "That record already exists");
      }
      if (isServiceUniqueViolation(e)) throw serviceClientError(409, "That record already exists");
      throw e;
    }
  });
}

export function updateCustomerQuery(
  tenantId: string,
  id: string,
  input: {
    name: string;
    customerType: CustomerType;
    phone: string | null;
    email: string | null;
    billingAddress: string | null;
    billingCity: string | null;
    billingState: string | null;
    billingZip: string | null;
    customerSince: number | null;
    notes: string | null;
    doNotService: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "UPDATE public.service_customers SET name = $3::text, customer_type = $4::text, phone = $5::text, email = $6::text, billing_address = $7::text, billing_city = $8::text, billing_state = $9::text, billing_zip = $10::text, customer_since = $11::int, notes = $12::text, do_not_service = $13::boolean, external_ref = $14::text, updated_at = now() " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id",
    values: [
      tenantId,
      id,
      input.name,
      input.customerType,
      input.phone,
      input.email,
      input.billingAddress,
      input.billingCity,
      input.billingState,
      input.billingZip,
      input.customerSince,
      input.notes,
      input.doNotService,
      input.externalRef,
    ],
  };
}

export async function updateCustomer(tenantId: string, id: string, input: CustomerWriteInput): Promise<ServiceCustomerDetail> {
  const customerId = requireUuid(id, "Customer is required");
  const existing = await getCustomer(tenantId, customerId);
  const payload = {
    name: input.name != null ? requireName(input.name) : existing.name,
    customerType: input.customerType != null ? parseCustomerType(input.customerType) : existing.customerType,
    phone: input.phone !== undefined ? textOrNull(input.phone, 40) : existing.phone,
    email: input.email !== undefined ? textOrNull(input.email, 120) : existing.email,
    billingAddress: input.billingAddress !== undefined ? textOrNull(input.billingAddress, 300) : existing.billingAddress,
    billingCity: input.billingCity !== undefined ? textOrNull(input.billingCity, 80) : existing.billingCity,
    billingState: input.billingState !== undefined ? textOrNull(input.billingState, 40) : existing.billingState,
    billingZip: input.billingZip !== undefined ? textOrNull(input.billingZip, 20) : existing.billingZip,
    customerSince: input.customerSince !== undefined ? parseYearOrNull(input.customerSince) : existing.customerSince,
    notes: input.notes !== undefined ? textOrNull(input.notes, 8000) : existing.notes,
    doNotService: input.doNotService !== undefined ? boolish(input.doNotService) : existing.doNotService,
    externalRef: input.externalRef !== undefined ? textOrNull(input.externalRef, 80) : existing.externalRef,
  };
  return wrapServiceDb(async function () {
    const q = updateCustomerQuery(tenantId, customerId, payload);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Customer not found");
    return getCustomer(tenantId, customerId);
  });
}

export function deleteCustomerQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "WITH ts AS (SELECT now() AS t), " +
      "dead AS (UPDATE public.service_customers c SET deleted_at = ts.t, updated_at = ts.t FROM ts " +
      "WHERE c.tenant_id = $1::uuid AND c.id = $2::uuid AND c.deleted_at IS NULL RETURNING c.id, c.name, c.deleted_at), " +
      "locs AS (UPDATE public.service_locations loc SET deleted_at = dead.deleted_at, updated_at = dead.deleted_at FROM dead " +
      "WHERE loc.tenant_id = $1::uuid AND loc.customer_id = dead.id AND loc.deleted_at IS NULL), " +
      "eq AS (UPDATE public.service_installed_equipment e SET deleted_at = dead.deleted_at, updated_at = dead.deleted_at FROM dead, public.service_locations loc " +
      "WHERE loc.tenant_id = $1::uuid AND loc.customer_id = dead.id AND e.tenant_id = $1::uuid AND e.location_id = loc.id AND e.deleted_at IS NULL) " +
      "SELECT id, name FROM dead",
    values: [tenantId, id],
  };
}

export async function deleteCustomer(tenantId: string, id: string): Promise<{ id: string; name: string }> {
  const customerId = requireUuid(id, "Customer is required");
  return wrapServiceDb(async function () {
    const q = deleteCustomerQuery(tenantId, customerId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Customer not found");
    return { id: String(rows[0].id), name: text(rows[0].name) };
  });
}

async function requireCustomerInTenant(tenantId: string, customerId: string): Promise<void> {
  const rows = await runServiceSql(
    "SELECT id FROM public.service_customers WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL",
    [tenantId, customerId]
  );
  if (!rows.length) throw serviceClientError(404, "Customer not found");
}

export function createLocationQuery(
  tenantId: string,
  input: {
    customerId: string;
    label: string;
    address: string;
    city: string | null;
    state: string | null;
    zip: string | null;
    accessNotes: string | null;
    isPrimary: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_locations (tenant_id, customer_id, label, address, city, state, zip, access_notes, is_primary, external_ref) " +
      "SELECT $1::uuid, c.id, $3::text, $4::text, $5::text, $6::text, $7::text, $8::text, $9::boolean, $10::text " +
      "FROM public.service_customers c WHERE c.tenant_id = $1::uuid AND c.id = $2::uuid AND c.deleted_at IS NULL RETURNING id",
    values: [
      tenantId,
      input.customerId,
      input.label,
      input.address,
      input.city,
      input.state,
      input.zip,
      input.accessNotes,
      input.isPrimary,
      input.externalRef,
    ],
  };
}

export async function createLocation(tenantId: string, input: LocationWriteInput): Promise<ServiceLocation> {
  const customerId = requireUuid(input.customerId, "Customer is required");
  const address = requireAddress(input.address);
  const label = text(input.label, "Home").slice(0, 80);
  return wrapServiceDb(async function () {
    await requireCustomerInTenant(tenantId, customerId);
    const existing = await runServiceSql(
      "SELECT COUNT(*)::int AS n FROM public.service_locations WHERE tenant_id = $1::uuid AND customer_id = $2::uuid AND deleted_at IS NULL",
      [tenantId, customerId]
    );
    const isFirst = Number(existing[0] && existing[0].n) === 0;
    const isPrimary = isFirst || boolish(input.isPrimary);
    const loc = createLocationQuery(tenantId, {
      customerId: customerId,
      label: label,
      address: address,
      city: textOrNull(input.city, 80),
      state: textOrNull(input.state, 40),
      zip: textOrNull(input.zip, 20),
      accessNotes: textOrNull(input.accessNotes, 2000),
      isPrimary: isPrimary,
      externalRef: textOrNull(input.externalRef, 80),
    });
    const stmts: { text: string; values: unknown[] }[] = [];
    if (isPrimary) {
      stmts.push({
        text: "UPDATE public.service_locations SET is_primary = FALSE, updated_at = now() WHERE tenant_id = $1::uuid AND customer_id = $2::uuid AND deleted_at IS NULL",
        values: [tenantId, customerId],
      });
    }
    stmts.push(loc);
    const txn = await runServiceTxn(stmts);
    const rows = txn[txn.length - 1];
    if (!rows.length) throw serviceClientError(404, "Customer not found");
    const list = await listLocations(tenantId, customerId);
    const found = list.find(function (row) {
      return row.id === String(rows[0].id);
    });
    if (!found) throw serviceClientError(404, "Location not found");
    return found;
  });
}

export function updateLocationQuery(
  tenantId: string,
  id: string,
  input: {
    label: string;
    address: string;
    city: string | null;
    state: string | null;
    zip: string | null;
    accessNotes: string | null;
    isPrimary: boolean;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "UPDATE public.service_locations SET label = $3::text, address = $4::text, city = $5::text, state = $6::text, zip = $7::text, access_notes = $8::text, is_primary = $9::boolean, external_ref = $10::text, updated_at = now() " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id, customer_id",
    values: [
      tenantId,
      id,
      input.label,
      input.address,
      input.city,
      input.state,
      input.zip,
      input.accessNotes,
      input.isPrimary,
      input.externalRef,
    ],
  };
}

export async function getLocation(tenantId: string, id: string): Promise<ServiceLocation> {
  const locationId = requireUuid(id, "Location is required");
  return wrapServiceDb(async function () {
    const rows = await runServiceSql(
      "SELECT loc.id, loc.customer_id, loc.label, loc.address, loc.city, loc.state, loc.zip, loc.access_notes, loc.is_primary, loc.external_ref, " +
        "(SELECT COUNT(*)::int FROM public.service_installed_equipment e WHERE e.tenant_id = loc.tenant_id AND e.location_id = loc.id AND e.deleted_at IS NULL) AS equipment_count " +
        "FROM public.service_locations loc WHERE loc.tenant_id = $1::uuid AND loc.id = $2::uuid AND loc.deleted_at IS NULL",
      [tenantId, locationId]
    );
    if (!rows.length) throw serviceClientError(404, "Location not found");
    return mapLocation(rows[0]);
  });
}

export async function updateLocation(tenantId: string, id: string, input: LocationWriteInput): Promise<ServiceLocation> {
  const locationId = requireUuid(id, "Location is required");
  const existing = await getLocation(tenantId, locationId);
  const payload = {
    label: input.label != null ? text(input.label, existing.label).slice(0, 80) : existing.label,
    address: input.address != null ? requireAddress(input.address) : existing.address,
    city: input.city !== undefined ? textOrNull(input.city, 80) : existing.city,
    state: input.state !== undefined ? textOrNull(input.state, 40) : existing.state,
    zip: input.zip !== undefined ? textOrNull(input.zip, 20) : existing.zip,
    accessNotes: input.accessNotes !== undefined ? textOrNull(input.accessNotes, 2000) : existing.accessNotes,
    isPrimary: input.isPrimary !== undefined ? boolish(input.isPrimary) : existing.isPrimary,
    externalRef: input.externalRef !== undefined ? textOrNull(input.externalRef, 80) : existing.externalRef,
  };
  return wrapServiceDb(async function () {
    const stmts: { text: string; values: unknown[] }[] = [];
    if (payload.isPrimary) {
      stmts.push({
        text: "UPDATE public.service_locations SET is_primary = FALSE, updated_at = now() WHERE tenant_id = $1::uuid AND customer_id = $2::uuid AND id <> $3::uuid AND deleted_at IS NULL",
        values: [tenantId, existing.customerId, locationId],
      });
    }
    stmts.push(updateLocationQuery(tenantId, locationId, payload));
    const txn = await runServiceTxn(stmts);
    const rows = txn[txn.length - 1];
    if (!rows.length) throw serviceClientError(404, "Location not found");
    return getLocation(tenantId, locationId);
  });
}

export function deleteLocationQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "WITH ts AS (SELECT now() AS t), " +
      "dead AS (UPDATE public.service_locations loc SET deleted_at = ts.t, updated_at = ts.t FROM ts " +
      "WHERE loc.tenant_id = $1::uuid AND loc.id = $2::uuid AND loc.deleted_at IS NULL RETURNING loc.id, loc.deleted_at), " +
      "eq AS (UPDATE public.service_installed_equipment e SET deleted_at = dead.deleted_at, updated_at = dead.deleted_at FROM dead " +
      "WHERE e.tenant_id = $1::uuid AND e.location_id = dead.id AND e.deleted_at IS NULL) " +
      "SELECT id FROM dead",
    values: [tenantId, id],
  };
}

export async function deleteLocation(tenantId: string, id: string): Promise<{ id: string }> {
  const locationId = requireUuid(id, "Location is required");
  return wrapServiceDb(async function () {
    const q = deleteLocationQuery(tenantId, locationId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Location not found");
    return { id: String(rows[0].id) };
  });
}

export function createEquipmentQuery(
  tenantId: string,
  input: {
    locationId: string;
    modelId: string | null;
    description: string | null;
    installYear: number | null;
    serial: string | null;
    whereInstalled: string | null;
    warrantyExpires: string | null;
    notes: string | null;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_installed_equipment (tenant_id, location_id, model_id, description, install_year, serial, where_installed, warranty_expires, notes, external_ref) " +
      "SELECT $1::uuid, loc.id, m.id, $4::text, $5::int, $6::text, $7::text, $8::date, $9::text, $10::text " +
      "FROM public.service_locations loc " +
      "LEFT JOIN public.service_equipment_models m ON m.tenant_id = loc.tenant_id AND m.id = $3::uuid AND m.deleted_at IS NULL " +
      "WHERE loc.tenant_id = $1::uuid AND loc.id = $2::uuid AND loc.deleted_at IS NULL " +
      "AND ($3::uuid IS NULL OR m.id IS NOT NULL) RETURNING id",
    values: [
      tenantId,
      input.locationId,
      input.modelId,
      input.description,
      input.installYear,
      input.serial,
      input.whereInstalled,
      input.warrantyExpires,
      input.notes,
      input.externalRef,
    ],
  };
}

export async function createEquipment(tenantId: string, input: EquipmentWriteInput): Promise<ServiceInstalledEquipment> {
  const locationId = requireUuid(input.locationId, "Location is required");
  const modelId = input.modelId ? requireUuid(input.modelId, "Model not found") : null;
  return wrapServiceDb(async function () {
    const q = createEquipmentQuery(tenantId, {
      locationId: locationId,
      modelId: modelId,
      description: textOrNull(input.description, 300),
      installYear: parseYearOrNull(input.installYear),
      serial: textOrNull(input.serial, 80),
      whereInstalled: textOrNull(input.whereInstalled, 120),
      warrantyExpires: parseDateOrNull(input.warrantyExpires),
      notes: textOrNull(input.notes, 2000),
      externalRef: textOrNull(input.externalRef, 80),
    });
    const rows = await runServiceSql(q.text, q.values);
    if (!rows[0]) {
      const loc = await runServiceSql(
        "SELECT id FROM public.service_locations WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL",
        [tenantId, locationId]
      );
      if (!loc.length) throw serviceClientError(404, "Location not found");
      if (modelId) throw serviceClientError(400, "Model not found");
      throw serviceClientError(404, "Equipment not found");
    }
    return getEquipment(tenantId, String(rows[0].id));
  });
}

export function getEquipmentQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT e.id, e.location_id, loc.customer_id, e.model_id, e.description, e.install_year, e.serial, e.where_installed, e.warranty_expires, e.notes, e.external_ref, " +
      "m.brand, m.name AS model_name, m.sku AS model_sku, m.price AS replace_price " +
      "FROM public.service_installed_equipment e " +
      "JOIN public.service_locations loc ON loc.id = e.location_id AND loc.tenant_id = e.tenant_id " +
      "LEFT JOIN public.service_equipment_models m ON m.id = e.model_id AND m.tenant_id = e.tenant_id AND m.deleted_at IS NULL " +
      "WHERE e.tenant_id = $1::uuid AND e.id = $2::uuid AND e.deleted_at IS NULL AND loc.deleted_at IS NULL",
    values: [tenantId, id],
  };
}

export async function getEquipment(tenantId: string, id: string): Promise<ServiceInstalledEquipment> {
  const equipmentId = requireUuid(id, "Equipment not found");
  return wrapServiceDb(async function () {
    const q = getEquipmentQuery(tenantId, equipmentId);
    const dedicated = await runServiceSql(q.text, q.values);
    if (!dedicated.length) throw serviceClientError(404, "Equipment not found");
    const hist = await loadEquipmentHistory(tenantId, equipmentId, String(dedicated[0].location_id));
    return mapEquipment(dedicated[0], hist.jobs, hist.estimates, hist.locationJobs);
  });
}

export function updateEquipmentQuery(
  tenantId: string,
  id: string,
  input: {
    locationId: string;
    modelId: string | null;
    description: string | null;
    installYear: number | null;
    serial: string | null;
    whereInstalled: string | null;
    warrantyExpires: string | null;
    notes: string | null;
    externalRef: string | null;
  }
): { text: string; values: unknown[] } {
  return {
    text:
      "UPDATE public.service_installed_equipment SET location_id = $3::uuid, model_id = $4::uuid, description = $5::text, install_year = $6::int, serial = $7::text, where_installed = $8::text, warranty_expires = $9::date, notes = $10::text, external_ref = $11::text, updated_at = now() " +
      "WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL " +
      "AND EXISTS (SELECT 1 FROM public.service_locations loc WHERE loc.tenant_id = $1::uuid AND loc.id = $3::uuid AND loc.deleted_at IS NULL) " +
      "AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM public.service_equipment_models m WHERE m.tenant_id = $1::uuid AND m.id = $4::uuid AND m.deleted_at IS NULL)) " +
      "RETURNING id",
    values: [
      tenantId,
      id,
      input.locationId,
      input.modelId,
      input.description,
      input.installYear,
      input.serial,
      input.whereInstalled,
      input.warrantyExpires,
      input.notes,
      input.externalRef,
    ],
  };
}

export async function updateEquipment(tenantId: string, id: string, input: EquipmentWriteInput): Promise<ServiceInstalledEquipment> {
  const equipmentId = requireUuid(id, "Equipment not found");
  const existing = await getEquipment(tenantId, equipmentId);
  const locationId = input.locationId === undefined ? existing.locationId : requireUuid(input.locationId, "Location is required");
  const modelId = input.modelId === undefined ? existing.modelId : input.modelId ? requireUuid(input.modelId, "Model not found") : null;
  return wrapServiceDb(async function () {
    const q = updateEquipmentQuery(tenantId, equipmentId, {
      locationId: locationId,
      modelId: modelId,
      description: input.description !== undefined ? textOrNull(input.description, 300) : existing.description,
      installYear: input.installYear !== undefined ? parseYearOrNull(input.installYear) : existing.installYear,
      serial: input.serial !== undefined ? textOrNull(input.serial, 80) : existing.serial,
      whereInstalled: input.whereInstalled !== undefined ? textOrNull(input.whereInstalled, 120) : existing.whereInstalled,
      warrantyExpires: input.warrantyExpires !== undefined ? parseDateOrNull(input.warrantyExpires) : existing.warrantyExpires,
      notes: input.notes !== undefined ? textOrNull(input.notes, 2000) : existing.notes,
      externalRef: input.externalRef !== undefined ? textOrNull(input.externalRef, 80) : existing.externalRef,
    });
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) {
      const loc = await runServiceSql(
        "SELECT id FROM public.service_locations WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL",
        [tenantId, locationId]
      );
      if (!loc.length) throw serviceClientError(404, "Location not found");
      if (modelId) {
        const model = await runServiceSql(
          "SELECT id FROM public.service_equipment_models WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL",
          [tenantId, modelId]
        );
        if (!model.length) throw serviceClientError(400, "Model not found");
      }
      throw serviceClientError(404, "Equipment not found");
    }
    return getEquipment(tenantId, equipmentId);
  });
}

export function deleteEquipmentQuery(tenantId: string, id: string): { text: string; values: unknown[] } {
  return {
    text: "UPDATE public.service_installed_equipment SET deleted_at = now(), updated_at = now() WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL RETURNING id",
    values: [tenantId, id],
  };
}

export async function deleteEquipment(tenantId: string, id: string): Promise<{ id: string }> {
  const equipmentId = requireUuid(id, "Equipment not found");
  return wrapServiceDb(async function () {
    const q = deleteEquipmentQuery(tenantId, equipmentId);
    const rows = await runServiceSql(q.text, q.values);
    if (!rows.length) throw serviceClientError(404, "Equipment not found");
    return { id: String(rows[0].id) };
  });
}

export async function findCustomerByExternalRef(tenantId: string, externalRef: string): Promise<{ id: string } | null> {
  const ref = textOrNull(externalRef, 80);
  if (!ref) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_customers WHERE tenant_id = $1::uuid AND external_ref = $2::text AND deleted_at IS NULL",
    [tenantId, ref]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}

export async function findDeletedCustomerByExternalRef(tenantId: string, externalRef: string): Promise<{ id: string } | null> {
  const ref = textOrNull(externalRef, 80);
  if (!ref) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_customers WHERE tenant_id = $1::uuid AND external_ref = $2::text AND deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT $3::int",
    [tenantId, ref, 1]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}

export async function findCustomerByNameContact(
  tenantId: string,
  name: string,
  phone: string | null,
  email: string | null
): Promise<{ id: string } | null> {
  const nm = text(name);
  const digits = phoneDigits(phone);
  const em = text(email).toLowerCase();
  if (!nm || (!digits && !em)) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_customers WHERE tenant_id = $1::uuid AND deleted_at IS NULL AND lower(trim(name)) = lower(trim($2::text)) " +
      "AND (($3::text <> '' AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = $3::text) OR ($4::text <> '' AND lower(coalesce(email, '')) = $4::text)) " +
      "ORDER BY created_at ASC LIMIT $5::int",
    [tenantId, nm, digits, em, 1]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}

export function findLocationByAddressQuery(
  tenantId: string,
  customerId: string,
  address: string,
  zip: string
): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT id FROM public.service_locations WHERE tenant_id = $1::uuid AND customer_id = $2::uuid AND deleted_at IS NULL " +
      "AND lower(trim(address)) = lower(trim($3::text)) " +
      "AND ($4::text = '' OR coalesce(trim(zip), '') = '' OR coalesce(trim(zip), '') = $4::text) " +
      "ORDER BY created_at ASC LIMIT $5::int",
    values: [tenantId, customerId, address, zip, 1],
  };
}

export async function findLocationByAddress(
  tenantId: string,
  customerId: string,
  address: string,
  zipInput: string | null
): Promise<{ id: string } | null> {
  const addr = text(address);
  if (!addr) return null;
  const q = findLocationByAddressQuery(tenantId, customerId, addr, text(zipInput));
  const rows = await runServiceSql(q.text, q.values);
  return rows[0] ? { id: String(rows[0].id) } : null;
}

export async function findEquipmentBySerial(
  tenantId: string,
  locationId: string,
  serial: string
): Promise<{ id: string } | null> {
  const sn = text(serial);
  if (!sn) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_installed_equipment WHERE tenant_id = $1::uuid AND location_id = $2::uuid AND deleted_at IS NULL " +
      "AND lower(trim(serial)) = lower(trim($3::text)) ORDER BY created_at ASC LIMIT $4::int",
    [tenantId, locationId, sn, 1]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}

export async function findLocationByExternalRef(tenantId: string, externalRef: string): Promise<{ id: string; customerId: string } | null> {
  const ref = textOrNull(externalRef, 80);
  if (!ref) return null;
  const rows = await runServiceSql(
    "SELECT id, customer_id FROM public.service_locations WHERE tenant_id = $1::uuid AND external_ref = $2::text AND deleted_at IS NULL",
    [tenantId, ref]
  );
  return rows[0] ? { id: String(rows[0].id), customerId: String(rows[0].customer_id) } : null;
}

export async function findEquipmentByExternalRef(tenantId: string, externalRef: string): Promise<{ id: string } | null> {
  const ref = textOrNull(externalRef, 80);
  if (!ref) return null;
  const rows = await runServiceSql(
    "SELECT id FROM public.service_installed_equipment WHERE tenant_id = $1::uuid AND external_ref = $2::text AND deleted_at IS NULL",
    [tenantId, ref]
  );
  return rows[0] ? { id: String(rows[0].id) } : null;
}
