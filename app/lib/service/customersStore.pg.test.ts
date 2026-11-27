import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertServiceSqlBinds, setServiceQueryForTests } from "./b/storeSql";
import {
  createCustomer,
  createEquipment,
  createLocation,
  deleteCustomer,
  listCustomers,
  listEquipment,
  updateCustomer,
  updateEquipment,
} from "./customersStore";
import { addBomLine, createModel, createPart, listModels } from "./pricebookStore";
import { commitFromCsv, previewAndRecord } from "./importServiceTitan";

const here = dirname(fileURLToPath(import.meta.url));
const OWNER_SETUP_SQL = readFileSync(join(here, "owner-setup.sql"), "utf8");
const TENANT = "11111111-1111-4111-8111-111111111111";

test("customer, location, equipment, pricebook, and import write paths run on PGlite against owner-setup.sql", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE authenticator; CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text);");
    await db.exec(OWNER_SETUP_SQL);
    await db.exec(OWNER_SETUP_SQL);
    await db.query("INSERT INTO public.tenants (id, name) VALUES ($1::uuid, $2::text)", [TENANT, "AskMike Shop"]);
    await db.query(
      "INSERT INTO public.service_settings (tenant_id, labor_rate, labor_cost, tax_rate, target_margin) VALUES ($1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric)",
      [TENANT, 145, 52, 0.07, 0.5]
    );

    setServiceQueryForTests(async function (text, values) {
      assertServiceSqlBinds(text, values);
      const result = await db.query(text, values);
      return result.rows as Record<string, unknown>[];
    });

    const customer = await createCustomer(TENANT, "mike", {
      name: "Rosa Alvarez",
      customerType: "Residential",
      phone: "(555) 201-4410",
      email: "rosa.alvarez@example.com",
      billingAddress: "418 Birchwood Ln",
      billingCity: "Maple Grove",
      billingState: "NY",
      billingZip: "10001",
      customerSince: 2019,
      externalRef: "ST-C1",
    });
    assert.equal(customer.name, "Rosa Alvarez");
    assert.ok(customer.number);

    const renamed = await updateCustomer(TENANT, customer.id, { name: "Rosa A. Alvarez" });
    assert.equal(renamed.name, "Rosa A. Alvarez");

    const location = await createLocation(TENANT, {
      customerId: customer.id,
      label: "Home",
      address: "418 Birchwood Ln",
      city: "Maple Grove",
      zip: "10001",
      isPrimary: true,
      externalRef: "ST-L1",
    });
    assert.equal(location.isPrimary, true);

    const part = await createPart(TENANT, {
      sku: "CAP-455-440",
      name: "Dual run capacitor, 45/5 MFD 440V",
      category: "Electrical",
      cost: 14,
      price: 165,
      laborHours: 0.5,
    });
    const model = await createModel(TENANT, {
      sku: "TC16-36",
      brand: "ThermaCore",
      name: "3-ton 16 SEER2 condenser",
      category: "Air conditioning",
      cost: 2150,
      price: 5400,
      installHours: 8,
    });
    await addBomLine(TENANT, model.id, part.id, 1);
    const models = await listModels(TENANT);
    assert.equal(models[0].bom.length, 1);
    assert.equal(models[0].replaceTotal, 5400 + 8 * 145);

    const unit = await createEquipment(TENANT, {
      locationId: location.id,
      modelId: model.id,
      installYear: 2014,
      serial: "TC3614A88213",
      whereInstalled: "Side yard",
      externalRef: "ST-E1",
    });
    const withHistory = await listEquipment(TENANT, { locationId: location.id, withHistory: true });
    assert.equal(withHistory.length, 1);
    assert.equal(withHistory[0].serial, "TC3614A88213");
    assert.deepEqual(withHistory[0].jobs, []);
    assert.deepEqual(withHistory[0].locationJobs, []);
    assert.deepEqual(withHistory[0].estimates, []);

    const jobLinked = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
    const jobFallback = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
    const estId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
    const optId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
    await db.query(
      "INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status) VALUES ($1::uuid, $2::uuid, $3::bigint, $4::uuid, $5::uuid, $6::text, $7::text, $8::text)",
      [jobLinked, TENANT, 1042, customer.id, location.id, "Repair", "Replace capacitor", "done"]
    );
    await db.query(
      "INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status) VALUES ($1::uuid, $2::uuid, $3::bigint, $4::uuid, $5::uuid, $6::text, $7::text, $8::text)",
      [jobFallback, TENANT, 1043, customer.id, location.id, "Maintenance", "Tune-up", "scheduled"]
    );
    await db.query(
      "INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status) VALUES ($1::uuid, $2::uuid, $3::bigint, $4::uuid, $5::text, $6::text)",
      [estId, TENANT, 3101, jobLinked, "Capacitor repair", "sold"]
    );
    await db.query(
      "INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::text)",
      [optId, TENANT, estId, "Good"]
    );
    await db.query(
      "INSERT INTO public.service_estimate_lines (tenant_id, option_id, kind, installed_equipment_id, qty) VALUES ($1::uuid, $2::uuid, $3::text, $4::uuid, $5::numeric)",
      [TENANT, optId, "assembly", unit.id, 1]
    );
    const hist = await listEquipment(TENANT, { locationId: location.id, withHistory: true });
    assert.equal(hist[0].jobs.length, 1);
    assert.equal(hist[0].jobs[0].number, 1042);
    assert.equal(hist[0].estimates.length, 1);
    assert.equal(hist[0].locationJobs.length, 1);
    assert.equal(hist[0].locationJobs[0].number, 1043);

    await updateEquipment(TENANT, unit.id, { whereInstalled: "Back patio" });

    const listed = await listCustomers(TENANT, { q: "rosa" });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].equipmentCount, 1);

    const csv =
      "Customer ID,Customer Name,Type,Phone\n" +
      "ST-C1,Rosa Alvarez,Residential,(555) 201-4410\n" +
      "ST-C2,Harbor View Dental,Commercial,(555) 340-7720\n";
    const preview = await previewAndRecord({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "customers.csv",
      csvText: csv,
    });
    assert.equal(preview.wouldUpdate, 1);
    assert.equal(preview.wouldInsert, 1);

    const mapping = {
      external_ref: "Customer ID",
      name: "Customer Name",
      customer_type: "Type",
      phone: "Phone",
    };
    const first = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "customers.csv",
      csvText: csv,
      mapping: mapping,
    });
    assert.equal(first.inserted, 1);
    assert.equal(first.updated, 1);

    const second = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "customers.csv",
      csvText: csv,
      mapping: mapping,
    });
    assert.equal(second.inserted, 0);
    assert.equal(second.updated, 2);

    const after = await listCustomers(TENANT, {});
    assert.equal(after.length, 2);

    const locCsv =
      "Customer ID,Customer Name,Type,Phone,Location Address,Location ZIP\n" +
      "ST-C1,Rosa Alvarez,Residential,(555) 201-4410,418 Birchwood Ln,10001\n";
    const locMap = {
      external_ref: "Customer ID",
      name: "Customer Name",
      customer_type: "Type",
      phone: "Phone",
      location_address: "Location Address",
      location_zip: "Location ZIP",
    };
    const locFirst = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "loc.csv",
      csvText: locCsv,
      mapping: locMap,
    });
    const locSecond = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "loc.csv",
      csvText: locCsv,
      mapping: locMap,
    });
    const locCount = await db.query(
      "SELECT COUNT(*)::int AS n FROM public.service_locations WHERE tenant_id = $1::uuid AND deleted_at IS NULL AND customer_id = $2::uuid",
      [TENANT, customer.id]
    );
    assert.equal(Number((locCount.rows[0] as { n?: number }).n || 0), 1);
    assert.ok(locFirst.inserted + locFirst.updated >= 2);
    assert.equal(locSecond.inserted, 0);
    assert.ok(locSecond.updated >= 2);

    const dollarPart = await createPart(TENANT, {
      sku: "CAP-DOLLAR",
      name: "Priced with commas",
      category: "Electrical",
      cost: "$14.00",
      price: "$1,095.00",
      laborHours: "0.5",
    });
    assert.equal(dollarPart.price, 1095);
    let moneyErr = "";
    try {
      await createPart(TENANT, { sku: "BAD-AMT", name: "Nope", price: "abc" });
    } catch (e) {
      moneyErr = e instanceof Error ? e.message : String(e);
    }
    assert.match(moneyErr, /Invalid amount/);

    await deleteCustomer(TENANT, customer.id);
    const restoredImport = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "customers.csv",
      csvText: csv,
      mapping: mapping,
    });
    assert.equal(restoredImport.updated >= 1, true);
    const liveAfterRestore = await listCustomers(TENANT, { q: "rosa" });
    const rosa = liveAfterRestore.find(function (row) {
      return row.externalRef === "ST-C1";
    });
    if (!rosa) throw new Error("expected restored Rosa");
    assert.equal(rosa.id, customer.id);
    const liveRosaCount = await db.query(
      "SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid AND external_ref = $2::text AND deleted_at IS NULL",
      [TENANT, "ST-C1"]
    );
    assert.equal(Number((liveRosaCount.rows[0] as { n?: number }).n || 0), 1);

    await deleteCustomer(TENANT, rosa.id);
    const restoredCreate = await createCustomer(TENANT, "mike", {
      name: "Rosa Alvarez",
      customerType: "Residential",
      phone: "(555) 201-4410",
      externalRef: "ST-C1",
    });
    assert.equal(restoredCreate.restored, true);
    assert.equal(restoredCreate.id, customer.id);
    const liveCreateCount = await db.query(
      "SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid AND external_ref = $2::text AND deleted_at IS NULL",
      [TENANT, "ST-C1"]
    );
    assert.equal(Number((liveCreateCount.rows[0] as { n?: number }).n || 0), 1);

    const otherTenant = await db.query(
      "SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid",
      ["99999999-9999-4999-8999-999999999999"]
    );
    const n = Number((otherTenant.rows[0] as { n?: number }).n || 0);
    assert.equal(n, 0);
  } finally {
    setServiceQueryForTests(null);
    await db.close();
  }
});
