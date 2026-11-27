/**
 * PGlite adapter for stream D tests. Never talks to Neon / DATABASE_URL.
 */

import { SERVICE_D_TEST_DDL } from "./_d_ddl";
import type { ServiceSql } from "./_d_server";

type PgLiteLike = {
  exec: (sql: string) => Promise<unknown>;
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

export function neonSqlFromPglite(db: PgLiteLike): ServiceSql {
  return async function sql(strings: TemplateStringsArray, ...values: unknown[]) {
    let text = "";
    const params: unknown[] = [];
    for (let i = 0; i < strings.length; i++) {
      text += strings[i];
      if (i < values.length) {
        params.push(values[i]);
        text += "$" + params.length;
      }
    }
    const result = await db.query(text, params);
    return result.rows || [];
  };
}

export async function openServicePglite(): Promise<{ db: PgLiteLike; sql: ServiceSql }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite() as unknown as PgLiteLike;
  await db.exec(SERVICE_D_TEST_DDL);
  return { db: db, sql: neonSqlFromPglite(db) };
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
  await sql`INSERT INTO public.tenants (id, name) VALUES (${tenantId}::uuid, ${"Maple Grove Comfort"}) ON CONFLICT (id) DO NOTHING`;
  await sql`
    INSERT INTO public.service_settings (
      tenant_id, company_name, labor_rate, labor_cost, tax_rate, target_margin, finance_apr, finance_term_months
    ) VALUES (
      ${tenantId}::uuid, ${"Maple Grove Comfort"}, ${145}, ${52}, ${0.07}, ${0.5}, ${0.0999}, ${60}
    ) ON CONFLICT (tenant_id) DO NOTHING
  `;
  await sql`
    INSERT INTO public.service_sequences (tenant_id, kind, next_value)
    VALUES (${tenantId}::uuid, ${"estimate"}, ${3102}), (${tenantId}::uuid, ${"invoice"}, ${5519})
    ON CONFLICT DO NOTHING
  `;
  await sql`
    INSERT INTO public.service_customers (id, tenant_id, number, name, phone, email)
    VALUES (${D_IDS.customer}::uuid, ${tenantId}::uuid, ${1}, ${"Rosa Alvarez"}, ${"(555) 201-4410"}, ${"rosa.alvarez@example.com"})
  `;
  await sql`
    INSERT INTO public.service_locations (id, tenant_id, customer_id, label, address, city, state, zip, is_primary)
    VALUES (${D_IDS.location}::uuid, ${tenantId}::uuid, ${D_IDS.customer}::uuid, ${"Home"}, ${"418 Birchwood Ln"}, ${"Maple Grove"}, ${"NY"}, ${"14120"}, ${true})
  `;
  await sql`
    INSERT INTO public.service_equipment_models (id, tenant_id, sku, brand, name, category, cost, price, install_hours, warranty_text)
    VALUES (
      ${D_IDS.modelAc}::uuid, ${tenantId}::uuid, ${"TC16-36"}, ${"ThermaCore"}, ${"3-ton 16 SEER2 condenser"},
      ${"Air conditioning"}, ${2150}, ${5400}, ${8}, ${"10-yr parts, 2-yr labor"}
    )
  `;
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
    await sql`
      INSERT INTO public.service_parts (id, tenant_id, sku, name, cost, price, labor_hours, unit, category)
      VALUES (${p[0]}::uuid, ${tenantId}::uuid, ${p[1]}, ${p[2]}, ${p[3]}, ${p[4]}, ${p[5]}, ${p[6]}, ${"Cooling"})
    `;
  }
  await sql`
    INSERT INTO public.service_services (id, tenant_id, sku, name, cost, price, labor_hours)
    VALUES
      (${D_IDS.svcDiag}::uuid, ${tenantId}::uuid, ${"SVC-DIAG"}, ${"Diagnostic service call"}, ${0}, ${89}, ${1}),
      (${D_IDS.svcPermit}::uuid, ${tenantId}::uuid, ${"SVC-PRMT"}, ${"Permit and inspection"}, ${95}, ${150}, ${0}),
      (${D_IDS.svcHaul}::uuid, ${tenantId}::uuid, ${"SVC-HAUL"}, ${"Remove and dispose of old equipment"}, ${30}, ${125}, ${0.5})
  `;
  await sql`
    INSERT INTO public.service_installed_equipment (id, tenant_id, location_id, model_id, description, install_year, serial, where_installed)
    VALUES (${D_IDS.equipE1}::uuid, ${tenantId}::uuid, ${D_IDS.location}::uuid, ${D_IDS.modelAc}::uuid, ${"ThermaCore 3-ton 16 SEER2 condenser"}, ${2014}, ${"TC3614A88213"}, ${"Side yard"})
  `;
  await sql`
    INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status)
    VALUES (${D_IDS.job}::uuid, ${tenantId}::uuid, ${1042}, ${D_IDS.customer}::uuid, ${D_IDS.location}::uuid, ${"Repair"}, ${"AC not cooling, outdoor fan not spinning"}, ${"done"})
  `;
}

export async function seedEst3101Draft(sql: ServiceSql, tenantId = D_IDS.tenant): Promise<void> {
  await sql`
    INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status, created_by)
    VALUES (${D_IDS.estimate}::uuid, ${tenantId}::uuid, ${3101}, ${D_IDS.job}::uuid, ${"AC not cooling"}, ${"draft"}, ${"dana"})
  `;
  await sql`
    INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name, discount_pct, sort_order)
    VALUES
      (${D_IDS.optionRepair}::uuid, ${tenantId}::uuid, ${D_IDS.estimate}::uuid, ${"Repair"}, ${0}, ${0}),
      (${D_IDS.optionMajor}::uuid, ${tenantId}::uuid, ${D_IDS.estimate}::uuid, ${"Major repair"}, ${0}, ${1}),
      (${D_IDS.optionReplace}::uuid, ${tenantId}::uuid, ${D_IDS.estimate}::uuid, ${"Replace"}, ${5}, ${2})
  `;
  await sql`
    INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, service_id, qty, sort_order)
    VALUES (${D_IDS.lineDiag}::uuid, ${tenantId}::uuid, ${D_IDS.optionRepair}::uuid, ${"service"}, ${D_IDS.svcDiag}::uuid, ${1}, ${0})
  `;
  await sql`
    INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, qty, sort_order)
    VALUES (${D_IDS.lineRepairAsm}::uuid, ${tenantId}::uuid, ${D_IDS.optionRepair}::uuid, ${"assembly"}, ${D_IDS.modelAc}::uuid, ${D_IDS.equipE1}::uuid, ${"repair"}, ${1}, ${1})
  `;
  await sql`
    INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty) VALUES
      (${tenantId}::uuid, ${D_IDS.lineRepairAsm}::uuid, ${D_IDS.partCap}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineRepairAsm}::uuid, ${D_IDS.partCon}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineRepairAsm}::uuid, ${D_IDS.partCfm}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineRepairAsm}::uuid, ${D_IDS.partR410}::uuid, ${2})
  `;
  await sql`
    INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, service_id, qty, sort_order)
    VALUES (${D_IDS.lineMajorDiag}::uuid, ${tenantId}::uuid, ${D_IDS.optionMajor}::uuid, ${"service"}, ${D_IDS.svcDiag}::uuid, ${1}, ${0})
  `;
  await sql`
    INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, qty, sort_order)
    VALUES (${D_IDS.lineMajorAsm}::uuid, ${tenantId}::uuid, ${D_IDS.optionMajor}::uuid, ${"assembly"}, ${D_IDS.modelAc}::uuid, ${D_IDS.equipE1}::uuid, ${"repair"}, ${1}, ${1})
  `;
  await sql`
    INSERT INTO public.service_estimate_line_parts (tenant_id, line_id, part_id, qty) VALUES
      (${tenantId}::uuid, ${D_IDS.lineMajorAsm}::uuid, ${D_IDS.partCmp}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineMajorAsm}::uuid, ${D_IDS.partCap}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineMajorAsm}::uuid, ${D_IDS.partCon}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineMajorAsm}::uuid, ${D_IDS.partCfm}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineMajorAsm}::uuid, ${D_IDS.partFd}::uuid, ${1}),
      (${tenantId}::uuid, ${D_IDS.lineMajorAsm}::uuid, ${D_IDS.partR410}::uuid, ${8})
  `;
  await sql`
    INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, model_id, installed_equipment_id, mode, qty, sort_order)
    VALUES (${D_IDS.lineReplaceAsm}::uuid, ${tenantId}::uuid, ${D_IDS.optionReplace}::uuid, ${"assembly"}, ${D_IDS.modelAc}::uuid, ${D_IDS.equipE1}::uuid, ${"full"}, ${1}, ${0})
  `;
  await sql`
    INSERT INTO public.service_estimate_lines (id, tenant_id, option_id, kind, service_id, qty, sort_order)
    VALUES
      (${D_IDS.linePermit}::uuid, ${tenantId}::uuid, ${D_IDS.optionReplace}::uuid, ${"service"}, ${D_IDS.svcPermit}::uuid, ${1}, ${1}),
      (${D_IDS.lineHaul}::uuid, ${tenantId}::uuid, ${D_IDS.optionReplace}::uuid, ${"service"}, ${D_IDS.svcHaul}::uuid, ${1}, ${2})
  `;
}
