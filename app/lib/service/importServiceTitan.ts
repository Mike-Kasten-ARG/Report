/**
 * ServiceTitan CSV import: column mapping (not fixed headers), preview, then commit.
 * Idempotent on external_ref / SKU. Excel .xlsx is rejected with a CSV instruction.
 */

import {
  runServiceSql,
  serviceClientError,
  wrapServiceDb,
} from "./_b_contract_shim";
import {
  createCustomer,
  createEquipment,
  createLocation,
  findCustomerByExternalRef,
  findEquipmentByExternalRef,
  findLocationByExternalRef,
  updateCustomer,
  updateEquipment,
  updateLocation,
} from "./customersStore";
import {
  createModel,
  createPart,
  createServiceItem,
  findModelBySku,
  findPartBySku,
  findServiceBySku,
  updateModel,
  updatePart,
  updateServiceItem,
} from "./pricebookStore";

export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_PREVIEW_ROWS = 25;

export const IMPORT_ENTITIES = [
  "customers",
  "locations",
  "equipment",
  "pricebook_parts",
  "pricebook_services",
  "equipment_models",
] as const;
export type ImportEntity = (typeof IMPORT_ENTITIES)[number];

export type ImportFieldDef = {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
};

export type ImportMapping = Record<string, string | null | undefined>;

export type ImportRowError = { row: number; message: string };

export type ImportPreviewRow = {
  row: number;
  action: "insert" | "update" | "skip" | "error";
  values: Record<string, string>;
  message?: string;
};

export type ImportParseResult = {
  headers: string[];
  rows: string[][];
  suggestedMapping: ImportMapping;
};

export type ImportPreviewResult = {
  entity: ImportEntity;
  filename: string;
  headers: string[];
  mapping: ImportMapping;
  rowCount: number;
  preview: ImportPreviewRow[];
  wouldInsert: number;
  wouldUpdate: number;
  wouldSkip: number;
  errors: ImportRowError[];
};

export type ImportCommitResult = {
  entity: ImportEntity;
  filename: string;
  rowCount: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: ImportRowError[];
  batchId: string;
};

export const IMPORT_FIELDS: Record<ImportEntity, ImportFieldDef[]> = {
  customers: [
    { key: "external_ref", label: "ServiceTitan customer id", aliases: ["id", "customer id", "customerid", "customer_id", "st id", "servicetitan id", "external id", "account id"] },
    { key: "name", label: "Customer name", required: true, aliases: ["name", "customer name", "customer", "account name", "company", "company name"] },
    { key: "customer_type", label: "Type", aliases: ["type", "customer type", "account type", "customertype"] },
    { key: "phone", label: "Phone", aliases: ["phone", "phone number", "phonenumber", "mobile", "cell", "telephone"] },
    { key: "email", label: "Email", aliases: ["email", "e-mail", "email address"] },
    { key: "billing_address", label: "Billing address", aliases: ["address", "street", "street address", "billing address", "bill address"] },
    { key: "billing_city", label: "City", aliases: ["city", "billing city"] },
    { key: "billing_state", label: "State", aliases: ["state", "st", "billing state", "province"] },
    { key: "billing_zip", label: "ZIP", aliases: ["zip", "zip code", "postal", "postal code", "billing zip"] },
    { key: "customer_since", label: "Customer since (year)", aliases: ["customer since", "since", "created year", "member since"] },
    { key: "notes", label: "Notes", aliases: ["notes", "note", "comments"] },
    { key: "location_label", label: "Location name (optional)", aliases: ["location", "location name", "location label"] },
    { key: "location_address", label: "Location address (optional)", aliases: ["location address", "service address", "job address"] },
    { key: "location_city", label: "Location city", aliases: ["location city", "service city"] },
    { key: "location_state", label: "Location state", aliases: ["location state", "service state"] },
    { key: "location_zip", label: "Location ZIP", aliases: ["location zip", "service zip"] },
    { key: "location_external_ref", label: "ServiceTitan location id", aliases: ["location id", "locationid", "service location id"] },
  ],
  locations: [
    { key: "external_ref", label: "ServiceTitan location id", aliases: ["id", "location id", "locationid", "location_id", "st id"] },
    { key: "customer_external_ref", label: "ServiceTitan customer id", aliases: ["customer id", "customerid", "customer_id", "account id"] },
    { key: "customer_name", label: "Customer name", aliases: ["customer", "customer name", "account name"] },
    { key: "label", label: "Location name", aliases: ["name", "location", "location name", "label"] },
    { key: "address", label: "Address", required: true, aliases: ["address", "street", "street address", "service address"] },
    { key: "city", label: "City", aliases: ["city"] },
    { key: "state", label: "State", aliases: ["state", "st", "province"] },
    { key: "zip", label: "ZIP", aliases: ["zip", "zip code", "postal", "postal code"] },
    { key: "access_notes", label: "Access notes", aliases: ["access", "access notes", "gate code", "notes"] },
    { key: "is_primary", label: "Primary", aliases: ["primary", "is primary", "main"] },
  ],
  equipment: [
    { key: "external_ref", label: "ServiceTitan equipment id", aliases: ["id", "equipment id", "equipmentid", "installed equipment id"] },
    { key: "location_external_ref", label: "Location id", aliases: ["location id", "locationid", "location_id"] },
    { key: "customer_external_ref", label: "Customer id", aliases: ["customer id", "customerid", "customer_id"] },
    { key: "model_sku", label: "Model SKU", aliases: ["sku", "model sku", "model number", "model #", "item code"] },
    { key: "brand", label: "Brand", aliases: ["brand", "manufacturer", "make"] },
    { key: "description", label: "Description", aliases: ["name", "description", "equipment", "type", "model"] },
    { key: "install_year", label: "Install year", aliases: ["year", "install year", "installed", "install date", "installed on", "date installed"] },
    { key: "serial", label: "Serial", aliases: ["serial", "serial number", "serialnumber", "sn"] },
    { key: "where_installed", label: "Where installed", aliases: ["where", "location", "area", "where installed", "placement"] },
  ],
  pricebook_parts: [
    { key: "external_ref", label: "ServiceTitan item id", aliases: ["id", "item id", "material id"] },
    { key: "sku", label: "SKU / code", required: true, aliases: ["sku", "code", "item code", "part number", "part #"] },
    { key: "name", label: "Name", required: true, aliases: ["name", "item name", "description", "part name"] },
    { key: "category", label: "Category", aliases: ["category", "type", "class"] },
    { key: "unit", label: "Sold by", aliases: ["unit", "sold by", "uom", "unit of measure"] },
    { key: "cost", label: "Cost", aliases: ["cost", "member cost", "unit cost"] },
    { key: "price", label: "Price", aliases: ["price", "sale price", "member price", "unit price"] },
    { key: "labor_hours", label: "Labor hours", aliases: ["hours", "labor", "labor hours", "hrs", "duration"] },
    { key: "warranty_months", label: "Warranty months", aliases: ["warranty", "warranty months"] },
  ],
  pricebook_services: [
    { key: "external_ref", label: "ServiceTitan item id", aliases: ["id", "item id", "service id"] },
    { key: "sku", label: "SKU / code", required: true, aliases: ["sku", "code", "item code"] },
    { key: "name", label: "Name", required: true, aliases: ["name", "item name", "description", "service name"] },
    { key: "cost", label: "Cost", aliases: ["cost", "unit cost"] },
    { key: "price", label: "Price", aliases: ["price", "sale price", "unit price"] },
    { key: "labor_hours", label: "Labor hours", aliases: ["hours", "labor", "labor hours", "hrs"] },
    { key: "is_membership", label: "Membership", aliases: ["membership", "is membership", "member"] },
  ],
  equipment_models: [
    { key: "external_ref", label: "ServiceTitan item id", aliases: ["id", "item id", "equipment id"] },
    { key: "sku", label: "SKU / code", required: true, aliases: ["sku", "code", "item code", "model number"] },
    { key: "brand", label: "Brand", aliases: ["brand", "manufacturer", "make"] },
    { key: "name", label: "Name", required: true, aliases: ["name", "item name", "description", "model"] },
    { key: "category", label: "Category", aliases: ["category", "type", "class"] },
    { key: "cost", label: "Cost", aliases: ["cost", "unit cost"] },
    { key: "price", label: "Price", aliases: ["price", "sale price", "unit price"] },
    { key: "install_hours", label: "Install hours", aliases: ["hours", "install hours", "labor hours", "hrs"] },
    { key: "warranty_text", label: "Warranty", aliases: ["warranty", "warranty text"] },
  ],
};

export function isImportEntity(value: unknown): value is ImportEntity {
  const raw = String(value == null ? "" : value).trim();
  for (let i = 0; i < IMPORT_ENTITIES.length; i++) {
    if (IMPORT_ENTITIES[i] === raw) return true;
  }
  return false;
}

export function normalizeHeader(value: string): string {
  return String(value || "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[_/]+/g, " ")
    .replace(/\s+/g, " ");
}

export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const src = String(text || "").replace(/^\uFEFF/, "");
  if (!src.trim()) return { headers: [], rows: [] };
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (src.charAt(i + 1) === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === "," || ch === "\t") {
      row.push(field);
      field = "";
      continue;
    }
    if (ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      continue;
    }
    if (ch === "\r") {
      continue;
    }
    field += ch;
  }
  if (inQuotes) {
    throw serviceClientError(400, "CSV has no header row");
  }
  row.push(field);
  if (row.length > 1 || (row.length === 1 && row[0] !== "")) rows.push(row);
  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map(function (h) {
    return String(h || "").replace(/^\uFEFF/, "").trim();
  });
  const data: string[][] = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const empty = cells.every(function (c) {
      return !String(c || "").trim();
    });
    if (empty) continue;
    const padded = cells.slice();
    while (padded.length < headers.length) padded.push("");
    data.push(padded.slice(0, headers.length));
  }
  return { headers: headers, rows: data };
}

export function detectSpreadsheetKind(bytes: Uint8Array, filename?: string): "csv" | "xlsx" | "empty" {
  if (!bytes || !bytes.length) return "empty";
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) return "xlsx";
  const name = String(filename || "").toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) return "xlsx";
  return "csv";
}

export function bytesToCsvText(bytes: Uint8Array, filename?: string): string {
  if (bytes.length > IMPORT_MAX_BYTES) throw serviceClientError(400, "File is too large");
  const kind = detectSpreadsheetKind(bytes, filename);
  if (kind === "empty") throw serviceClientError(400, "File is required");
  if (kind === "xlsx") throw serviceClientError(400, "Save the ServiceTitan export as CSV and upload that");
  let text = "";
  if (typeof TextDecoder !== "undefined") {
    text = new TextDecoder("utf-8").decode(bytes);
  } else {
    text = Buffer.from(bytes).toString("utf8");
  }
  return text;
}

export function suggestMapping(headers: string[], entity: ImportEntity): ImportMapping {
  const fields = IMPORT_FIELDS[entity];
  const mapping: ImportMapping = {};
  const taken: Record<string, boolean> = {};
  const normalized = headers.map(normalizeHeader);
  for (let f = 0; f < fields.length; f++) mapping[fields[f].key] = null;

  function takeExact(field: ImportFieldDef): string | null {
    for (let a = 0; a < field.aliases.length; a++) {
      const alias = normalizeHeader(field.aliases[a]);
      for (let h = 0; h < headers.length; h++) {
        if (taken[headers[h]]) continue;
        if (normalized[h] === alias) return headers[h];
      }
    }
    return null;
  }

  function takeFuzzy(field: ImportFieldDef): string | null {
    for (let a = 0; a < field.aliases.length; a++) {
      const alias = normalizeHeader(field.aliases[a]);
      if (alias.length < 4) continue;
      for (let h = 0; h < headers.length; h++) {
        if (taken[headers[h]]) continue;
        const header = normalized[h];
        if (header.indexOf(alias) >= 0 || alias.indexOf(header) >= 0) return headers[h];
      }
    }
    return null;
  }

  for (let f = 0; f < fields.length; f++) {
    const match = takeExact(fields[f]);
    if (match) {
      mapping[fields[f].key] = match;
      taken[match] = true;
    }
  }
  for (let f = 0; f < fields.length; f++) {
    if (mapping[fields[f].key]) continue;
    const match = takeFuzzy(fields[f]);
    if (match) {
      mapping[fields[f].key] = match;
      taken[match] = true;
    }
  }
  return mapping;
}

export function parseImportFile(csvText: string, entity: ImportEntity): ImportParseResult {
  const parsed = parseCsv(csvText);
  if (!parsed.headers.length) throw serviceClientError(400, "CSV has no header row");
  if (parsed.rows.length > IMPORT_MAX_ROWS) throw serviceClientError(400, "Too many rows");
  return {
    headers: parsed.headers,
    rows: parsed.rows,
    suggestedMapping: suggestMapping(parsed.headers, entity),
  };
}

export function mappedValues(headers: string[], cells: string[], mapping: ImportMapping): Record<string, string> {
  const index: Record<string, number> = {};
  for (let i = 0; i < headers.length; i++) index[headers[i]] = i;
  const out: Record<string, string> = {};
  const keys = Object.keys(mapping);
  for (let k = 0; k < keys.length; k++) {
    const header = mapping[keys[k]];
    if (!header) continue;
    const idx = index[header];
    out[keys[k]] = idx == null ? "" : String(cells[idx] == null ? "" : cells[idx]).trim();
  }
  return out;
}

export function validateMapping(entity: ImportEntity, mapping: ImportMapping): void {
  const fields = IMPORT_FIELDS[entity];
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].required && !mapping[fields[i].key]) {
      throw serviceClientError(400, "Required column is not mapped");
    }
  }
}

function yearFromValue(raw: string): number | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  const yearOnly = s.match(/^(\d{4})$/);
  if (yearOnly) return Number(yearOnly[1]);
  const iso = s.match(/^(\d{4})[-/]/);
  if (iso) return Number(iso[1]);
  const us = s.match(/(\d{4})/);
  if (us) return Number(us[1]);
  return null;
}

function boolFromValue(raw: string): boolean {
  const s = String(raw || "").trim().toLowerCase();
  return s === "1" || s === "true" || s === "yes" || s === "y" || s === "primary";
}

export function requireEntity(value: unknown): ImportEntity {
  if (!isImportEntity(value)) throw serviceClientError(400, "Unknown import entity");
  return value;
}

type LookupFns = {
  customerByRef: (ref: string) => Promise<{ id: string } | null>;
  customerByName: (name: string) => Promise<{ id: string } | null>;
  locationByRef: (ref: string) => Promise<{ id: string; customerId: string } | null>;
  equipmentByRef: (ref: string) => Promise<{ id: string } | null>;
  partBySku: (sku: string) => Promise<{ id: string } | null>;
  serviceBySku: (sku: string) => Promise<{ id: string } | null>;
  modelBySku: (sku: string) => Promise<{ id: string } | null>;
};

export async function classifyRow(
  entity: ImportEntity,
  values: Record<string, string>,
  lookups: LookupFns
): Promise<{ action: ImportPreviewRow["action"]; message?: string }> {
  try {
    if (entity === "customers") {
      if (!values.name) return { action: "error", message: "Name is required" };
      if (values.external_ref) {
        const existing = await lookups.customerByRef(values.external_ref);
        return existing ? { action: "update" } : { action: "insert" };
      }
      return { action: "insert" };
    }
    if (entity === "locations") {
      if (!values.address) return { action: "error", message: "Address is required" };
      if (!values.customer_external_ref && !values.customer_name) {
        return { action: "error", message: "Customer is required" };
      }
      if (values.external_ref) {
        const existing = await lookups.locationByRef(values.external_ref);
        return existing ? { action: "update" } : { action: "insert" };
      }
      return { action: "insert" };
    }
    if (entity === "equipment") {
      if (!values.location_external_ref && !values.customer_external_ref) {
        return { action: "error", message: "Location is required" };
      }
      if (values.external_ref) {
        const existing = await lookups.equipmentByRef(values.external_ref);
        return existing ? { action: "update" } : { action: "insert" };
      }
      return { action: "insert" };
    }
    if (entity === "pricebook_parts" || entity === "pricebook_services" || entity === "equipment_models") {
      if (!values.sku) return { action: "error", message: "SKU is required" };
      if (!values.name) return { action: "error", message: "Name is required" };
      const finder =
        entity === "pricebook_parts" ? lookups.partBySku : entity === "pricebook_services" ? lookups.serviceBySku : lookups.modelBySku;
      const existing = await finder(values.sku);
      return existing ? { action: "update" } : { action: "insert" };
    }
    return { action: "skip", message: "Unknown import entity" };
  } catch (e) {
    return { action: "error", message: e instanceof Error ? e.message : "Bad row" };
  }
}

function liveLookups(tenantId: string): LookupFns {
  const nameCache: Record<string, { id: string } | null> = {};
  return {
    customerByRef: function (ref) {
      return findCustomerByExternalRef(tenantId, ref);
    },
    customerByName: async function (name) {
      const key = name.trim().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(nameCache, key)) return nameCache[key];
      const rows = await runServiceSql(
        "SELECT id FROM public.service_customers WHERE tenant_id = $1::uuid AND lower(name) = lower($2::text) AND deleted_at IS NULL ORDER BY created_at ASC LIMIT $3::int",
        [tenantId, name, 1]
      );
      const hit = rows[0] ? { id: String(rows[0].id) } : null;
      nameCache[key] = hit;
      return hit;
    },
    locationByRef: function (ref) {
      return findLocationByExternalRef(tenantId, ref);
    },
    equipmentByRef: function (ref) {
      return findEquipmentByExternalRef(tenantId, ref);
    },
    partBySku: function (sku) {
      return findPartBySku(tenantId, sku);
    },
    serviceBySku: function (sku) {
      return findServiceBySku(tenantId, sku);
    },
    modelBySku: function (sku) {
      return findModelBySku(tenantId, sku);
    },
  };
}

export async function previewImport(opts: {
  tenantId: string;
  entity: ImportEntity;
  filename: string;
  headers: string[];
  rows: string[][];
  mapping: ImportMapping;
}): Promise<ImportPreviewResult> {
  validateMapping(opts.entity, opts.mapping);
  if (opts.rows.length > IMPORT_MAX_ROWS) throw serviceClientError(400, "Too many rows");
  const lookups = liveLookups(opts.tenantId);
  const preview: ImportPreviewRow[] = [];
  const errors: ImportRowError[] = [];
  let wouldInsert = 0;
  let wouldUpdate = 0;
  let wouldSkip = 0;
  for (let i = 0; i < opts.rows.length; i++) {
    const values = mappedValues(opts.headers, opts.rows[i], opts.mapping);
    const classified = await classifyRow(opts.entity, values, lookups);
    const rowNum = i + 2;
    if (classified.action === "insert") wouldInsert += 1;
    else if (classified.action === "update") wouldUpdate += 1;
    else if (classified.action === "skip") wouldSkip += 1;
    else {
      wouldSkip += 1;
      errors.push({ row: rowNum, message: classified.message || "Bad row" });
    }
    if (preview.length < IMPORT_PREVIEW_ROWS) {
      preview.push({
        row: rowNum,
        action: classified.action,
        values: values,
        message: classified.message,
      });
    }
  }
  return {
    entity: opts.entity,
    filename: opts.filename,
    headers: opts.headers,
    mapping: opts.mapping,
    rowCount: opts.rows.length,
    preview: preview,
    wouldInsert: wouldInsert,
    wouldUpdate: wouldUpdate,
    wouldSkip: wouldSkip,
    errors: errors,
  };
}

export function insertImportBatchQuery(input: {
  tenantId: string;
  entity: string;
  filename: string;
  rowCount: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: ImportRowError[];
  status: "preview" | "committed" | "failed";
  createdBy: string;
}): { text: string; values: unknown[] } {
  return {
    text:
      "INSERT INTO public.service_import_batches (tenant_id, entity, filename, row_count, inserted, updated, skipped, errors, status, created_by, committed_at) " +
      "VALUES ($1::uuid, $2::text, $3::text, $4::int, $5::int, $6::int, $7::int, $8::jsonb, $9::text, $10::text, CASE WHEN $9::text = 'committed' THEN now() ELSE NULL END) RETURNING id",
    values: [
      input.tenantId,
      input.entity,
      input.filename,
      input.rowCount,
      input.inserted,
      input.updated,
      input.skipped,
      JSON.stringify(input.errors.slice(0, 200)),
      input.status,
      input.createdBy,
    ],
  };
}

export async function recordImportBatch(input: {
  tenantId: string;
  entity: string;
  filename: string;
  rowCount: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: ImportRowError[];
  status: "preview" | "committed" | "failed";
  createdBy: string;
}): Promise<string> {
  return wrapServiceDb(async function () {
    const q = insertImportBatchQuery(input);
    const rows = await runServiceSql(q.text, q.values);
    return String(rows[0] && rows[0].id);
  });
}

async function commitCustomerRow(tenantId: string, createdBy: string, values: Record<string, string>, lookups: LookupFns): Promise<"insert" | "update"> {
  const existing = values.external_ref ? await lookups.customerByRef(values.external_ref) : null;
  const payload = {
    name: values.name,
    customerType: values.customer_type || "Residential",
    phone: values.phone,
    email: values.email,
    billingAddress: values.billing_address,
    billingCity: values.billing_city,
    billingState: values.billing_state,
    billingZip: values.billing_zip,
    customerSince: yearFromValue(values.customer_since),
    notes: values.notes,
    externalRef: values.external_ref || null,
  };
  let customerId: string;
  let action: "insert" | "update";
  if (existing) {
    await updateCustomer(tenantId, existing.id, payload);
    customerId = existing.id;
    action = "update";
  } else {
    const created = await createCustomer(tenantId, createdBy, payload);
    customerId = created.id;
    action = "insert";
  }
  const locAddress = values.location_address || "";
  if (locAddress) {
    const locRef = values.location_external_ref || "";
    const locExisting = locRef ? await lookups.locationByRef(locRef) : null;
    const locPayload = {
      customerId: customerId,
      label: values.location_label || "Home",
      address: locAddress,
      city: values.location_city,
      state: values.location_state,
      zip: values.location_zip,
      externalRef: locRef || null,
    };
    if (locExisting) await updateLocation(tenantId, locExisting.id, locPayload);
    else await createLocation(tenantId, locPayload);
  }
  return action;
}

async function commitLocationRow(tenantId: string, values: Record<string, string>, lookups: LookupFns): Promise<"insert" | "update" | "skip"> {
  let customerId: string | null = null;
  if (values.customer_external_ref) {
    const c = await lookups.customerByRef(values.customer_external_ref);
    customerId = c ? c.id : null;
  }
  if (!customerId && values.customer_name) {
    const c = await lookups.customerByName(values.customer_name);
    customerId = c ? c.id : null;
  }
  if (!customerId) return "skip";
  const existing = values.external_ref ? await lookups.locationByRef(values.external_ref) : null;
  const payload = {
    customerId: customerId,
    label: values.label || "Home",
    address: values.address,
    city: values.city,
    state: values.state,
    zip: values.zip,
    accessNotes: values.access_notes,
    isPrimary: boolFromValue(values.is_primary),
    externalRef: values.external_ref || null,
  };
  if (existing) {
    await updateLocation(tenantId, existing.id, payload);
    return "update";
  }
  await createLocation(tenantId, payload);
  return "insert";
}

async function commitEquipmentRow(tenantId: string, values: Record<string, string>, lookups: LookupFns): Promise<"insert" | "update" | "skip"> {
  let locationId: string | null = null;
  if (values.location_external_ref) {
    const loc = await lookups.locationByRef(values.location_external_ref);
    locationId = loc ? loc.id : null;
  }
  if (!locationId && values.customer_external_ref) {
    const loc = await runServiceSql(
      "SELECT loc.id FROM public.service_locations loc JOIN public.service_customers c ON c.id = loc.customer_id AND c.tenant_id = loc.tenant_id " +
        "WHERE loc.tenant_id = $1::uuid AND c.external_ref = $2::text AND loc.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY loc.is_primary DESC LIMIT $3::int",
      [tenantId, values.customer_external_ref, 1]
    );
    locationId = loc[0] ? String(loc[0].id) : null;
  }
  if (!locationId) return "skip";
  let modelId: string | null = null;
  if (values.model_sku) {
    const model = await lookups.modelBySku(values.model_sku);
    modelId = model ? model.id : null;
  }
  const description = [values.brand, values.description].filter(Boolean).join(" ").trim() || values.description;
  const payload = {
    locationId: locationId,
    modelId: modelId,
    description: description,
    installYear: yearFromValue(values.install_year),
    serial: values.serial,
    whereInstalled: values.where_installed,
    externalRef: values.external_ref || null,
  };
  const existing = values.external_ref ? await lookups.equipmentByRef(values.external_ref) : null;
  if (existing) {
    await updateEquipment(tenantId, existing.id, payload);
    return "update";
  }
  await createEquipment(tenantId, payload);
  return "insert";
}

async function commitPricebookRow(
  tenantId: string,
  entity: "pricebook_parts" | "pricebook_services" | "equipment_models",
  values: Record<string, string>,
  lookups: LookupFns
): Promise<"insert" | "update"> {
  if (entity === "pricebook_parts") {
    const existing = await lookups.partBySku(values.sku);
    const payload = {
      sku: values.sku,
      name: values.name,
      category: values.category,
      unit: values.unit,
      cost: values.cost,
      price: values.price,
      laborHours: values.labor_hours,
      warrantyMonths: values.warranty_months,
      externalRef: values.external_ref || null,
    };
    if (existing) {
      await updatePart(tenantId, existing.id, payload);
      return "update";
    }
    await createPart(tenantId, payload);
    return "insert";
  }
  if (entity === "pricebook_services") {
    const existing = await lookups.serviceBySku(values.sku);
    const payload = {
      sku: values.sku,
      name: values.name,
      cost: values.cost,
      price: values.price,
      laborHours: values.labor_hours,
      isMembership: boolFromValue(values.is_membership),
      externalRef: values.external_ref || null,
    };
    if (existing) {
      await updateServiceItem(tenantId, existing.id, payload);
      return "update";
    }
    await createServiceItem(tenantId, payload);
    return "insert";
  }
  const existing = await lookups.modelBySku(values.sku);
  const payload = {
    sku: values.sku,
    brand: values.brand,
    name: values.name,
    category: values.category,
    cost: values.cost,
    price: values.price,
    installHours: values.install_hours,
    warrantyText: values.warranty_text,
    externalRef: values.external_ref || null,
  };
  if (existing) {
    await updateModel(tenantId, existing.id, payload);
    return "update";
  }
  await createModel(tenantId, payload);
  return "insert";
}

export async function commitImport(opts: {
  tenantId: string;
  createdBy: string;
  entity: ImportEntity;
  filename: string;
  headers: string[];
  rows: string[][];
  mapping: ImportMapping;
}): Promise<ImportCommitResult> {
  validateMapping(opts.entity, opts.mapping);
  if (opts.rows.length > IMPORT_MAX_ROWS) throw serviceClientError(400, "Too many rows");
  const lookups = liveLookups(opts.tenantId);
  const errors: ImportRowError[] = [];
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  for (let i = 0; i < opts.rows.length; i++) {
    const rowNum = i + 2;
    const values = mappedValues(opts.headers, opts.rows[i], opts.mapping);
    const classified = await classifyRow(opts.entity, values, lookups);
    if (classified.action === "error") {
      skipped += 1;
      errors.push({ row: rowNum, message: classified.message || "Bad row" });
      continue;
    }
    try {
      let action: "insert" | "update" | "skip" = "skip";
      if (opts.entity === "customers") action = await commitCustomerRow(opts.tenantId, opts.createdBy, values, lookups);
      else if (opts.entity === "locations") action = await commitLocationRow(opts.tenantId, values, lookups);
      else if (opts.entity === "equipment") action = await commitEquipmentRow(opts.tenantId, values, lookups);
      else action = await commitPricebookRow(opts.tenantId, opts.entity, values, lookups);
      if (action === "insert") inserted += 1;
      else if (action === "update") updated += 1;
      else skipped += 1;
    } catch (e) {
      skipped += 1;
      const message = e && typeof e === "object" && "message" in e ? String((e as { message?: unknown }).message || "Bad row") : "Bad row";
      const safe =
        message.indexOf("TODO(backend)") === 0 || /relation |permission denied|sql/i.test(message) ? "Bad row" : message;
      errors.push({ row: rowNum, message: safe.slice(0, 200) });
    }
  }
  const batchId = await recordImportBatch({
    tenantId: opts.tenantId,
    entity: opts.entity,
    filename: opts.filename,
    rowCount: opts.rows.length,
    inserted: inserted,
    updated: updated,
    skipped: skipped,
    errors: errors,
    status: "committed",
    createdBy: opts.createdBy,
  });
  return {
    entity: opts.entity,
    filename: opts.filename,
    rowCount: opts.rows.length,
    inserted: inserted,
    updated: updated,
    skipped: skipped,
    errors: errors,
    batchId: batchId,
  };
}

export async function previewAndRecord(opts: {
  tenantId: string;
  createdBy: string;
  entity: ImportEntity;
  filename: string;
  csvText: string;
  mapping?: ImportMapping;
}): Promise<ImportPreviewResult & { batchId: string }> {
  const parsed = parseImportFile(opts.csvText, opts.entity);
  const mapping = opts.mapping && Object.keys(opts.mapping).length ? opts.mapping : parsed.suggestedMapping;
  const preview = await previewImport({
    tenantId: opts.tenantId,
    entity: opts.entity,
    filename: opts.filename,
    headers: parsed.headers,
    rows: parsed.rows,
    mapping: mapping,
  });
  const batchId = await recordImportBatch({
    tenantId: opts.tenantId,
    entity: opts.entity,
    filename: opts.filename,
    rowCount: preview.rowCount,
    inserted: preview.wouldInsert,
    updated: preview.wouldUpdate,
    skipped: preview.wouldSkip,
    errors: preview.errors,
    status: "preview",
    createdBy: opts.createdBy,
  });
  return { ...preview, batchId: batchId };
}

export async function commitFromCsv(opts: {
  tenantId: string;
  createdBy: string;
  entity: ImportEntity;
  filename: string;
  csvText: string;
  mapping: ImportMapping;
}): Promise<ImportCommitResult> {
  const parsed = parseImportFile(opts.csvText, opts.entity);
  return commitImport({
    tenantId: opts.tenantId,
    createdBy: opts.createdBy,
    entity: opts.entity,
    filename: opts.filename,
    headers: parsed.headers,
    rows: parsed.rows,
    mapping: opts.mapping,
  });
}

export function listImportBatchesQuery(tenantId: string, limit: number): { text: string; values: unknown[] } {
  return {
    text:
      "SELECT id, entity, filename, row_count, inserted, updated, skipped, errors, status, created_by, created_at, committed_at " +
      "FROM public.service_import_batches WHERE tenant_id = $1::uuid ORDER BY created_at DESC LIMIT $2::int",
    values: [tenantId, limit],
  };
}

export async function listImportBatches(tenantId: string, limit = 50): Promise<Record<string, unknown>[]> {
  const cap = Math.min(Math.max(Number(limit) || 50, 1), 200);
  return wrapServiceDb(async function () {
    const q = listImportBatchesQuery(tenantId, cap);
    return runServiceSql(q.text, q.values);
  });
}
