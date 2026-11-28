/**
 * PGlite adapter for stream D tests. Applies A's owner-setup.sql after a stub
 * tenants table (FK target). Never talks to Neon / DATABASE_URL.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ServiceSql } from "./db";
import { applyFieldPermissionsSchema } from "./testHarness";

type PgLiteLike = {
  exec: (sql: string) => Promise<unknown>;
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

export function neonSqlFromPglite(db: PgLiteLike): ServiceSql {
  return async function sql(query: string, params?: unknown[]) {
    const result = await db.query(query, params || []);
    return result.rows || [];
  };
}

function ownerSetupSql(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return readFileSync(join(here, "owner-setup.sql"), "utf8");
}

export async function openServicePglite(): Promise<{ db: PgLiteLike; sql: ServiceSql }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite() as unknown as PgLiteLike;
  await db.exec("CREATE ROLE authenticator; CREATE TABLE IF NOT EXISTS public.tenants (id uuid PRIMARY KEY, name text);");
  await db.exec("CREATE TABLE IF NOT EXISTS public.users (id uuid PRIMARY KEY)");
  await db.exec(ownerSetupSql());
  await applyFieldPermissionsSchema(db);
  await db.query("INSERT INTO public.users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING", [
    "11111111-1111-1111-1111-111111111111",
  ]);
  return { db: db, sql: neonSqlFromPglite(db) };
}

let shared: { db: PgLiteLike; sql: ServiceSql } | null = null;
let resetChain: Promise<ServiceSql> = Promise.resolve(null as unknown as ServiceSql);

function sleep(ms: number): Promise<void> {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

/** Reuse one PGlite and wipe service_* rows. Speeds dGuards / mutant loops. Serial + retry under load. */
export async function resetServicePglite(): Promise<ServiceSql> {
  const run = resetChain.then(async function () {
    let last: unknown = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        if (!shared) shared = await openServicePglite();
        await shared.db.exec(
          "TRUNCATE TABLE\n public.membership_field_permissions,\n public.service_payments,\n public.service_invoice_lines,\n public.service_invoices,\n public.service_estimate_line_parts,\n public.service_estimate_lines,\n public.service_estimate_options,\n public.service_estimates,\n public.service_job_events,\n public.service_job_attachments,\n public.service_jobs,\n public.service_installed_equipment,\n public.service_model_bom,\n public.service_parts,\n public.service_services,\n public.service_equipment_models,\n public.service_locations,\n public.service_contacts,\n public.service_customers,\n public.service_technicians,\n public.service_memberships,\n public.service_membership_plans,\n public.service_import_batches,\n public.service_notifications,\n public.service_settings,\n public.service_sequences,\n public.service_tenant_access\n RESTART IDENTITY CASCADE"
        );
        await shared.sql("DELETE FROM public.tenants WHERE id = ANY($1::uuid[])", [[D_IDS.tenant, D_IDS.otherTenant]]);
        return shared.sql;
      } catch (err) {
        last = err;
        shared = null;
        await sleep(150 * (attempt + 1));
      }
    }
    throw last instanceof Error ? last : new Error("PGlite reset failed");
  });
  resetChain = run.then(
    function (sql) {
      return sql;
    },
    function () {
      return null as unknown as ServiceSql;
    }
  );
  return run;
}

export const D_IDS = {
  tenant: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  otherTenant: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  customer: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  location: "dddddddd-dddd-dddd-dddd-dddddddddddd",
  job: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
  estimate: "ffffffff-ffff-ffff-ffff-fffffffffff1",
  optionRepair: "ffffffff-ffff-ffff-ffff-fffffffffff2",
  optionMajor: "ffffffff-ffff-ffff-ffff-fffffffffff3",
  optionReplace: "ffffffff-ffff-ffff-ffff-fffffffffff4",
  lineDiag: "ffffffff-ffff-ffff-ffff-fffffffffff5",
  lineRepairAsm: "ffffffff-ffff-ffff-ffff-fffffffffff6",
  lineMajorDiag: "ffffffff-ffff-ffff-ffff-fffffffffff7",
  lineMajorAsm: "ffffffff-ffff-ffff-ffff-fffffffffff8",
  lineReplaceAsm: "ffffffff-ffff-ffff-ffff-fffffffffff9",
  linePermit: "ffffffff-ffff-ffff-ffff-ffffffffff10",
  lineHaul: "ffffffff-ffff-ffff-ffff-ffffffffff11",
  modelAc: "11111111-aaaa-aaaa-aaaa-aaaaaaaaaaa1",
  partCap: "22222222-aaaa-aaaa-aaaa-aaaaaaaaaaa1",
  partCon: "22222222-aaaa-aaaa-aaaa-aaaaaaaaaaa2",
  partCfm: "22222222-aaaa-aaaa-aaaa-aaaaaaaaaaa3",
  partR410: "22222222-aaaa-aaaa-aaaa-aaaaaaaaaaa4",
  partCmp: "22222222-aaaa-aaaa-aaaa-aaaaaaaaaaa5",
  partFd: "22222222-aaaa-aaaa-aaaa-aaaaaaaaaaa6",
  svcDiag: "33333333-aaaa-aaaa-aaaa-aaaaaaaaaaa1",
  svcPermit: "33333333-aaaa-aaaa-aaaa-aaaaaaaaaaa2",
  svcHaul: "33333333-aaaa-aaaa-aaaa-aaaaaaaaaaa3",
  equipE1: "44444444-aaaa-aaaa-aaaa-aaaaaaaaaaa1",
};

export async function seedEst3101Catalog(sql: ServiceSql, tenantId = D_IDS.tenant): Promise<void> {
  await sql("INSERT INTO public.tenants (id, name) VALUES ($1::uuid, $2) ON CONFLICT (id) DO NOTHING", [tenantId, "Maple Grove Comfort"]);
  await sql(
    "INSERT INTO public.service_tenant_access (tenant_id, enabled) VALUES ($1::uuid, TRUE)\n ON CONFLICT (tenant_id) DO UPDATE SET enabled = TRUE",
    [tenantId]
  );
  await sql("INSERT INTO public.service_settings (\n tenant_id, company_name, labor_rate, labor_cost, tax_rate, target_margin, finance_apr, finance_term_months\n ) VALUES (\n $1::uuid, $2, $3, $4, $5, $6, $7, $8\n ) ON CONFLICT (tenant_id) DO NOTHING", [tenantId, "Maple Grove Comfort", 145, 52, 0.07, 0.5, 0.0999, 60]);
  await sql("INSERT INTO public.service_sequences (tenant_id, kind, next_value)\n VALUES ($1::uuid, $2, $3), ($4::uuid, $5, $6)\n ON CONFLICT DO NOTHING", [tenantId, "estimate", 3102, tenantId, "invoice", 5519]);
  await sql("INSERT INTO public.service_customers (id, tenant_id, number, name, phone, email)\n VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6)", [D_IDS.customer, tenantId, 1, "Rosa Alvarez", "(555) 201-4410", "rosa.alvarez@example.com"]);
  await sql("INSERT INTO public.service_locations (id, tenant_id, customer_id, label, address, city, state, zip, is_primary)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9)", [D_IDS.location, tenantId, D_IDS.customer, "Home", "418 Birchwood Ln", "Maple Grove", "NY", "14120", true]);
  await sql("INSERT INTO public.service_equipment_models (id, tenant_id, sku, brand, name, category, cost, price, install_hours, warranty_text)\n VALUES (\n $1::uuid, $2::uuid, $3, $4, $5,\n $6, $7, $8, $9, $10\n )", [D_IDS.modelAc, tenantId, "TC16-36", "ThermaCore", "3-ton 16 SEER2 condenser", "Air conditioning", 2150, 5400, 8, "10-yr parts, 2-yr labor"]);
  const parts: Array<[string, string, string, number, number, number, string | null]> = [
    [D_IDS.partCap, "CAP-455-440", "Dual run capacitor, 45/5 MFD 440V", 14, 165, 0.5, null],
    [D_IDS.partCon, "CON-2P-30", "Contactor, 2-pole 30A 24V coil", 18, 175, 0.5, null],
    [D_IDS.partCfm, "MTR-CF-14", "Condenser fan motor, 1/4 HP 825 RPM", 92, 285, 1, null],
    [D_IDS.partR410, "REF-410A", "R-410A refrigerant", 18, 95, 0.5, "lb"],
    [D_IDS.partCmp, "CMP-SCR-36", "Scroll compressor, 3-ton R-410A", 640, 1450, 4, null],
    [D_IDS.partFd, "FD-38-LL", "Filter drier, 3/8 in liquid line", 16, 110, 0.75, null],
  ];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    await sql("INSERT INTO public.service_parts (id, tenant_id, sku, name, cost, price, labor_hours, unit, category)\n VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9)", [p[0], tenantId, p[1], p[2], p[3], p[4], p[5], p[6], "Cooling"]);
  }
  await sql("INSERT INTO public.service_services (id, tenant_id, sku, name, cost, price, labor_hours)\n VALUES\n ($1::uuid, $2::uuid, $3, $4, $5, $6, $7),\n ($8::uuid, $9::uuid, $10, $11, $12, $13, $14),\n ($15::uuid, $16::uuid, $17, $18, $19, $20, $21)", [D_IDS.svcDiag, tenantId, "SVC-DIAG", "Diagnostic service call", 0, 89, 1, D_IDS.svcPermit, tenantId, "SVC-PRMT", "Permit and inspection", 95, 150, 0, D_IDS.svcHaul, tenantId, "SVC-HAUL", "Remove and dispose of old equipment", 30, 125, 0.5]);
  await sql("INSERT INTO public.service_installed_equipment (id, tenant_id, location_id, model_id, description, install_year, serial, where_installed)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8)", [D_IDS.equipE1, tenantId, D_IDS.location, D_IDS.modelAc, "ThermaCore 3-ton 16 SEER2 condenser", 2014, "TC3614A88213", "Side yard"]);
  await sql("INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status)\n VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6, $7, $8)", [D_IDS.job, tenantId, 1042, D_IDS.customer, D_IDS.location, "Repair", "AC not cooling, outdoor fan not spinning", "done"]);
}

export async function seedEst3101Draft(sql: ServiceSql, tenantId = D_IDS.tenant): Promise<void> {
  await sql("INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status, created_by)\n VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6, $7)", [D_IDS.estimate, tenantId, 3101, D_IDS.job, "AC not cooling", "draft", "dana"]);
  await sql("INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order)\n VALUES\n ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6),\n ($7::uuid, $8::uuid, $9::uuid, $10, $11, $12),\n ($13::uuid, $14::uuid, $15::uuid, $16, $17, $18)", [D_IDS.optionRepair, tenantId, D_IDS.estimate, "Repair", 0, 0, D_IDS.optionMajor, tenantId, D_IDS.estimate, "Major repair", 0, 1, D_IDS.optionReplace, tenantId, D_IDS.estimate, "Replace", 5, 2]);
  await sql("INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, service_id, qty, sort_order)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6, $7)", [D_IDS.lineDiag, tenantId, D_IDS.optionRepair, "service", D_IDS.svcDiag, 1, 0]);
  await sql("INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, qty, sort_order)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6::uuid, $7, $8, $9)", [D_IDS.lineRepairAsm, tenantId, D_IDS.optionRepair, "assembly", D_IDS.modelAc, D_IDS.equipE1, "repair", 1, 1]);
  await sql("INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty) VALUES\n ($1::uuid, $2::uuid, $3::uuid, $4),\n ($5::uuid, $6::uuid, $7::uuid, $8),\n ($9::uuid, $10::uuid, $11::uuid, $12),\n ($13::uuid, $14::uuid, $15::uuid, $16)", [tenantId, D_IDS.lineRepairAsm, D_IDS.partCap, 1, tenantId, D_IDS.lineRepairAsm, D_IDS.partCon, 1, tenantId, D_IDS.lineRepairAsm, D_IDS.partCfm, 1, tenantId, D_IDS.lineRepairAsm, D_IDS.partR410, 2]);
  await sql("INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, service_id, qty, sort_order)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6, $7)", [D_IDS.lineMajorDiag, tenantId, D_IDS.optionMajor, "service", D_IDS.svcDiag, 1, 0]);
  await sql("INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, qty, sort_order)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6::uuid, $7, $8, $9)", [D_IDS.lineMajorAsm, tenantId, D_IDS.optionMajor, "assembly", D_IDS.modelAc, D_IDS.equipE1, "repair", 1, 1]);
  await sql("INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty) VALUES\n ($1::uuid, $2::uuid, $3::uuid, $4),\n ($5::uuid, $6::uuid, $7::uuid, $8),\n ($9::uuid, $10::uuid, $11::uuid, $12),\n ($13::uuid, $14::uuid, $15::uuid, $16),\n ($17::uuid, $18::uuid, $19::uuid, $20),\n ($21::uuid, $22::uuid, $23::uuid, $24)", [tenantId, D_IDS.lineMajorAsm, D_IDS.partCmp, 1, tenantId, D_IDS.lineMajorAsm, D_IDS.partCap, 1, tenantId, D_IDS.lineMajorAsm, D_IDS.partCon, 1, tenantId, D_IDS.lineMajorAsm, D_IDS.partCfm, 1, tenantId, D_IDS.lineMajorAsm, D_IDS.partFd, 1, tenantId, D_IDS.lineMajorAsm, D_IDS.partR410, 8]);
  await sql("INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, qty, sort_order)\n VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6::uuid, $7, $8, $9)", [D_IDS.lineReplaceAsm, tenantId, D_IDS.optionReplace, "assembly", D_IDS.modelAc, D_IDS.equipE1, "full", 1, 0]);
  await sql("INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, service_id, qty, sort_order)\n VALUES\n ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6, $7),\n ($8::uuid, $9::uuid, $10::uuid, $11, $12::uuid, $13, $14)", [D_IDS.linePermit, tenantId, D_IDS.optionReplace, "service", D_IDS.svcPermit, 1, 1, D_IDS.lineHaul, tenantId, D_IDS.optionReplace, "service", D_IDS.svcHaul, 1, 2]);
}

export async function seedOtherTenant(sql: ServiceSql): Promise<void> {
  await sql("INSERT INTO public.tenants (id, name) VALUES ($1::uuid, $2) ON CONFLICT (id) DO NOTHING", [
    D_IDS.otherTenant,
    "Other Co",
  ]);
  await sql(
    "INSERT INTO public.service_settings (tenant_id, company_name, labor_rate, labor_cost, tax_rate, target_margin)\n VALUES ($1::uuid, $2, 145, 52, 0.07, 0.5) ON CONFLICT (tenant_id) DO NOTHING",
    [D_IDS.otherTenant, "Other Co"]
  );
}

export async function presentThenSign(
  tenantId: string,
  estimateId: string,
  optionId: string,
  extra?: { signedBy?: string; ip?: string | null }
) {
  const { presentEstimate, signEstimate } = await import("./estimatesStore");
  const presented = await presentEstimate(tenantId, estimateId);
  const opt = presented.options.find(function (o) {
    return o.id === optionId;
  });
  if (!opt || !opt.snappedAt) throw new Error("presented option missing snapshot");
  return signEstimate(tenantId, estimateId, {
    optionId: optionId,
    signedBy: (extra && extra.signedBy) || "Rosa Alvarez",
    agreed: true,
    ip: extra && extra.ip,
    expectedTotal: opt.totals.total,
    snappedAt: opt.snappedAt,
  });
}
