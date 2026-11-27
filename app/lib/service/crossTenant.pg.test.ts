import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ServiceClientError } from "./db";
import { assertServiceSqlBinds, runServiceSql, setServiceQueryForTests } from "./b/storeSql";
import {
  createCustomer,
  createEquipment,
  createLocation,
  deleteCustomer,
  deleteCustomerQuery,
  deleteEquipment,
  deleteEquipmentQuery,
  deleteLocation,
  deleteLocationQuery,
  findCustomerByExternalRef,
  findCustomerByNameContact,
  findDeletedCustomerByExternalRef,
  findEquipmentByExternalRef,
  findEquipmentBySerial,
  findLocationByAddress,
  findLocationByExternalRef,
  getCustomer,
  getEquipment,
  getLocation,
  updateCustomer,
  updateCustomerQuery,
  updateEquipment,
  updateEquipmentQuery,
  updateLocation,
  updateLocationQuery,
} from "./customersStore";
import {
  addBomLine,
  createModel,
  createPart,
  createServiceItem,
  deleteModel,
  deleteModelQuery,
  deletePart,
  deletePartQuery,
  deleteServiceItem,
  deleteServiceQuery,
  findModelBySku,
  findPartBySku,
  findServiceBySku,
  getModel,
  getPart,
  getServiceItem,
  listParts,
  listPartsQuery,
  swapBomPart,
  updateModel,
  updateModelQuery,
  updatePart,
  updatePartQuery,
  updateServiceItem,
  updateServiceQuery,
} from "./pricebookStore";
import {
  commitFromCsv,
  customerByNameQuery,
  listImportBatches,
  locationByCustomerExternalRefQuery,
  recordImportBatch,
  setImportAuditForTests,
} from "./importServiceTitan";

const here = dirname(fileURLToPath(import.meta.url));
const OWNER_SETUP_SQL = readFileSync(join(here, "owner-setup.sql"), "utf8");
const TENANT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

async function withPglite(run: (db: { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<void>) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE authenticator; CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text);");
    await db.exec(OWNER_SETUP_SQL);
    await db.query("INSERT INTO public.tenants (id, name) VALUES ($1::uuid, $2::text), ($3::uuid, $4::text)", [TENANT, "AskMike Shop", OTHER, "Other Shop"]);
    await db.query(
      "INSERT INTO public.service_settings (tenant_id, labor_rate, labor_cost, tax_rate, target_margin) VALUES ($1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric)",
      [TENANT, 145, 52, 0.07, 0.5]
    );
    await db.query(
      "INSERT INTO public.service_settings (tenant_id, labor_rate, labor_cost, tax_rate, target_margin) VALUES ($1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric)",
      [OTHER, 145, 52, 0.07, 0.5]
    );
    setServiceQueryForTests(async function (text, values) {
      assertServiceSqlBinds(text, values);
      const result = await db.query(text, values);
      return result.rows as Record<string, unknown>[];
    });
    setImportAuditForTests(async function () {});
    await run(db);
  } finally {
    setImportAuditForTests(null);
    setServiceQueryForTests(null);
    await db.close();
  }
}

async function rejectStatus(fn: () => Promise<unknown>, status: number) {
  try {
    await fn();
  } catch (e) {
    assert.ok(e instanceof ServiceClientError, String(e));
    assert.equal((e as ServiceClientError).status, status);
    return;
  }
  assert.fail("expected status " + status);
}

async function n(db: { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }, sql: string, values: unknown[]) {
  const res = await db.query(sql, values);
  return Number((res.rows[0] as { n?: number }).n || 0);
}

test("store tenant predicates and pre-checks reject the other tenant and change 0 rows", async function () {
  await withPglite(async function (db) {
    const t1 = await createCustomer(TENANT, "mike", { name: "Rosa Alvarez", phone: "(555) 201-4410", externalRef: "ST-C1" });
    const t2 = await createCustomer(OTHER, "mike", { name: "Harbor View Dental", phone: "(555) 340-7720", customerType: "Commercial", externalRef: "ST-C1" });
    const loc1 = await createLocation(TENANT, { customerId: t1.id, label: "Home", address: "418 Birchwood Ln", zip: "10001", isPrimary: true, externalRef: "ST-L1" });
    const loc2 = await createLocation(OTHER, { customerId: t2.id, label: "Office", address: "90 Quay St", zip: "10002", isPrimary: true, externalRef: "ST-L1" });
    const part1 = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    const part2 = await createPart(OTHER, { sku: "CAP-455-440", name: "Other cap", cost: 20, price: 200, laborHours: 1 });
    const svc2 = await createServiceItem(OTHER, { sku: "SVC-DIAG", name: "Diagnostic", price: 89, laborHours: 1 });
    const model1 = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    const model2 = await createModel(OTHER, { sku: "TC16-36", name: "Other condenser", cost: 3000, price: 7000, installHours: 10 });
    const eq1 = await createEquipment(TENANT, { locationId: loc1.id, modelId: model1.id, serial: "TC3614A88213", installYear: 2014, externalRef: "ST-E1" });
    const eq2 = await createEquipment(OTHER, { locationId: loc2.id, modelId: model2.id, serial: "TC3614A88213", installYear: 2018, externalRef: "ST-E1" });

    await rejectStatus(function () { return getCustomer(TENANT, t2.id); }, 404);
    await rejectStatus(function () { return updateCustomer(TENANT, t2.id, { name: "Hacked" }); }, 404);
    await rejectStatus(function () { return deleteCustomer(TENANT, t2.id); }, 404);
    const qCust = updateCustomerQuery(TENANT, t2.id, {
      name: "Hacked",
      customerType: "Residential",
      phone: t2.phone,
      email: null,
      billingAddress: null,
      billingCity: null,
      billingState: null,
      billingZip: null,
      customerSince: null,
      notes: null,
      doNotService: false,
      externalRef: "ST-C1",
    });
    const updatedCust = await runServiceSql(qCust.text, qCust.values);
    assert.equal(updatedCust.length, 0);
    const delCust = await runServiceSql(deleteCustomerQuery(TENANT, t2.id).text, deleteCustomerQuery(TENANT, t2.id).values);
    assert.equal(delCust.length, 0);
    assert.equal((await getCustomer(OTHER, t2.id)).name, "Harbor View Dental");

    await rejectStatus(function () { return getLocation(TENANT, loc2.id); }, 404);
    await rejectStatus(function () { return updateLocation(TENANT, loc2.id, { label: "Hacked" }); }, 404);
    await rejectStatus(function () { return deleteLocation(TENANT, loc2.id); }, 404);
    const qLoc = updateLocationQuery(TENANT, loc2.id, {
      label: "Hacked",
      address: "90 Quay St",
      city: null,
      state: null,
      zip: "10002",
      accessNotes: null,
      isPrimary: false,
      externalRef: "ST-L1",
    });
    assert.equal((await runServiceSql(qLoc.text, qLoc.values)).length, 0);
    assert.equal((await runServiceSql(deleteLocationQuery(TENANT, loc2.id).text, deleteLocationQuery(TENANT, loc2.id).values)).length, 0);
    assert.equal((await getLocation(OTHER, loc2.id)).label, "Office");

    await rejectStatus(function () { return getEquipment(TENANT, eq2.id); }, 404);
    await rejectStatus(function () { return updateEquipment(TENANT, eq2.id, { serial: "HACKED" }); }, 404);
    await rejectStatus(function () { return deleteEquipment(TENANT, eq2.id); }, 404);
    const qEq = updateEquipmentQuery(TENANT, eq2.id, {
      locationId: loc2.id,
      modelId: model2.id,
      description: "Hacked",
      installYear: 1999,
      serial: "HACKED",
      whereInstalled: null,
      warrantyExpires: null,
      notes: null,
      externalRef: "ST-E1",
    });
    assert.equal((await runServiceSql(qEq.text, qEq.values)).length, 0);
    assert.equal((await runServiceSql(deleteEquipmentQuery(TENANT, eq2.id).text, deleteEquipmentQuery(TENANT, eq2.id).values)).length, 0);
    assert.equal((await getEquipment(OTHER, eq2.id)).serial, "TC3614A88213");

    await rejectStatus(function () { return getPart(TENANT, part2.id); }, 404);
    await rejectStatus(function () { return updatePart(TENANT, part2.id, { price: 1 }); }, 404);
    await rejectStatus(function () { return deletePart(TENANT, part2.id); }, 404);
    const qPart = updatePartQuery(TENANT, part2.id, {
      sku: "HACK",
      name: "Hacked",
      category: "Electrical",
      unit: null,
      cost: 1,
      price: 1,
      laborHours: 0,
      warrantyMonths: 1,
      active: true,
      externalRef: null,
    });
    assert.equal((await runServiceSql(qPart.text, qPart.values)).length, 0);
    assert.equal((await runServiceSql(deletePartQuery(TENANT, part2.id).text, deletePartQuery(TENANT, part2.id).values)).length, 0);
    assert.equal((await getPart(OTHER, part2.id)).price, 200);

    await rejectStatus(function () { return getServiceItem(TENANT, svc2.id); }, 404);
    await rejectStatus(function () { return updateServiceItem(TENANT, svc2.id, { price: 1 }); }, 404);
    await rejectStatus(function () { return deleteServiceItem(TENANT, svc2.id); }, 404);
    const qSvc = updateServiceQuery(TENANT, svc2.id, {
      sku: "HACK",
      name: "Hacked",
      cost: 0,
      price: 1,
      laborHours: 0,
      isMembership: false,
      active: true,
      externalRef: null,
    });
    assert.equal((await runServiceSql(qSvc.text, qSvc.values)).length, 0);
    assert.equal((await runServiceSql(deleteServiceQuery(TENANT, svc2.id).text, deleteServiceQuery(TENANT, svc2.id).values)).length, 0);
    assert.equal((await getServiceItem(OTHER, svc2.id)).price, 89);

    await rejectStatus(function () { return getModel(TENANT, model2.id); }, 404);
    await rejectStatus(function () { return updateModel(TENANT, model2.id, { price: 1 }); }, 404);
    await rejectStatus(function () { return deleteModel(TENANT, model2.id); }, 404);
    const qModel = updateModelQuery(TENANT, model2.id, {
      sku: "HACK",
      brand: null,
      name: "Hacked",
      category: null,
      cost: 1,
      price: 1,
      installHours: 0,
      warrantyText: null,
      active: true,
      externalRef: null,
    });
    assert.equal((await runServiceSql(qModel.text, qModel.values)).length, 0);
    assert.equal((await runServiceSql(deleteModelQuery(TENANT, model2.id).text, deleteModelQuery(TENANT, model2.id).values)).length, 0);
    assert.equal((await getModel(OTHER, model2.id)).price, 7000);

    await rejectStatus(function () { return createLocation(TENANT, { customerId: t2.id, address: "Leak St" }); }, 404);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_locations WHERE address = $1::text", ["Leak St"]), 0);
    await rejectStatus(function () { return createEquipment(TENANT, { locationId: loc2.id, serial: "LEAK" }); }, 404);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_installed_equipment WHERE serial = $1::text", ["LEAK"]), 0);
    await rejectStatus(function () { return createEquipment(TENANT, { locationId: loc1.id, modelId: model2.id, serial: "LEAK-MODEL" }); }, 400);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_installed_equipment WHERE serial = $1::text", ["LEAK-MODEL"]), 0);
    await rejectStatus(function () { return addBomLine(TENANT, model1.id, part2.id, 1); }, 400);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_model_bom WHERE part_id = $1::uuid", [part2.id]), 0);
    await rejectStatus(function () { return addBomLine(TENANT, model2.id, part1.id, 1); }, 404);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_model_bom WHERE model_id = $1::uuid", [model2.id]), 0);

    await rejectStatus(function () { return updateEquipment(TENANT, eq1.id, { modelId: model2.id }); }, 400);
    assert.equal((await getEquipment(TENANT, eq1.id)).modelId, model1.id);
    await rejectStatus(function () { return updateEquipment(TENANT, eq1.id, { locationId: loc2.id }); }, 404);
    assert.equal((await getEquipment(TENANT, eq1.id)).locationId, loc1.id);
    const qEqLeak = updateEquipmentQuery(TENANT, eq1.id, {
      locationId: loc2.id,
      modelId: model1.id,
      description: eq1.description,
      installYear: eq1.installYear,
      serial: eq1.serial,
      whereInstalled: eq1.whereInstalled,
      warrantyExpires: eq1.warrantyExpires,
      notes: eq1.notes,
      externalRef: eq1.externalRef,
    });
    assert.equal((await runServiceSql(qEqLeak.text, qEqLeak.values)).length, 0);
    assert.equal((await getEquipment(TENANT, eq1.id)).locationId, loc1.id);

    await addBomLine(TENANT, model1.id, part1.id, 1);
    await rejectStatus(function () { return swapBomPart(TENANT, model1.id, part1.id, part2.id); }, 400);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_model_bom WHERE model_id = $1::uuid AND part_id = $2::uuid", [model1.id, part1.id]), 1);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_model_bom WHERE part_id = $1::uuid", [part2.id]), 0);

    const listedParts = await listParts(TENANT);
    assert.equal(listedParts.length, 1);
    assert.equal(listedParts[0].id, part1.id);
    const partQ = listPartsQuery(TENANT);
    const partRows = await runServiceSql(partQ.text, partQ.values);
    assert.equal(partRows.filter(function (row) { return String(row.id) === part2.id; }).length, 0);

    const t1ByRef = await findCustomerByExternalRef(TENANT, "ST-C1");
    assert.equal(t1ByRef && t1ByRef.id, t1.id);
    const t1Loc = await findLocationByExternalRef(TENANT, "ST-L1");
    assert.equal(t1Loc && t1Loc.id, loc1.id);
    const t1Eq = await findEquipmentByExternalRef(TENANT, "ST-E1");
    assert.equal(t1Eq && t1Eq.id, eq1.id);
    const t1Part = await findPartBySku(TENANT, "CAP-455-440");
    assert.equal(t1Part && t1Part.id, part1.id);
    const t1Model = await findModelBySku(TENANT, "TC16-36");
    assert.equal(t1Model && t1Model.id, model1.id);
    assert.equal(await findServiceBySku(TENANT, "SVC-DIAG"), null);
    assert.equal(await findCustomerByNameContact(TENANT, "Harbor View Dental", "(555) 340-7720", null), null);
    assert.equal(await findLocationByAddress(TENANT, t1.id, "90 Quay St", "10002"), null);
    const t1Serial = await findEquipmentBySerial(TENANT, loc1.id, "TC3614A88213");
    assert.equal(t1Serial && t1Serial.id, eq1.id);
    assert.equal(await findEquipmentBySerial(TENANT, loc2.id, "TC3614A88213"), null);
  });
});

test("delete-used 409s leave the part, service, and model in place", async function () {
  await withPglite(async function (db) {
    const customer = await createCustomer(TENANT, "mike", { name: "Rosa Alvarez", phone: "(555) 201-4410" });
    const location = await createLocation(TENANT, { customerId: customer.id, label: "Home", address: "418 Birchwood Ln", zip: "10001", isPrimary: true });
    const part = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    const model = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    const service = await createServiceItem(TENANT, { sku: "SVC-DIAG", name: "Diagnostic", price: 89, laborHours: 1 });
    await addBomLine(TENANT, model.id, part.id, 1);
    await rejectStatus(function () { return deletePart(TENANT, part.id); }, 409);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_parts WHERE id = $1::uuid AND deleted_at IS NULL", [part.id]), 1);

    const jobId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
    const estId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
    const optId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
    await db.query(
      "INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status) VALUES ($1::uuid, $2::uuid, $3::bigint, $4::uuid, $5::uuid, $6::text, $7::text, $8::text)",
      [jobId, TENANT, 1042, customer.id, location.id, "Repair", "Replace", "done"]
    );
    await db.query(
      "INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status) VALUES ($1::uuid, $2::uuid, $3::bigint, $4::uuid, $5::text, $6::text)",
      [estId, TENANT, 3101, jobId, "Capacitor repair", "sold"]
    );
    await db.query(
      "INSERT INTO public.service_estimate_options (id, tenant_id, estimate_id, name) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::text)",
      [optId, TENANT, estId, "Good"]
    );
    await db.query(
      "INSERT INTO public.service_estimate_lines (tenant_id, option_id, kind, model_id, qty) VALUES ($1::uuid, $2::uuid, $3::text, $4::uuid, $5::numeric)",
      [TENANT, optId, "assembly", model.id, 1]
    );
    await db.query(
      "INSERT INTO public.service_estimate_lines (tenant_id, option_id, kind, service_id, qty) VALUES ($1::uuid, $2::uuid, $3::text, $4::uuid, $5::numeric)",
      [TENANT, optId, "service", service.id, 1]
    );
    await rejectStatus(function () { return deleteModel(TENANT, model.id); }, 409);
    await rejectStatus(function () { return deleteServiceItem(TENANT, service.id); }, 409);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_equipment_models WHERE id = $1::uuid AND deleted_at IS NULL", [model.id]), 1);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_services WHERE id = $1::uuid AND deleted_at IS NULL", [service.id]), 1);
  });
});

test("import tenant predicates do not update the other tenant (G12/G13/G14/G16)", async function () {
  await withPglite(async function (db) {
    const g12 = await createCustomer(OTHER, "mike", {
      name: "Deleted Other",
      phone: "(555) 999-0000",
      externalRef: "ST-G12",
    });
    await deleteCustomer(OTHER, g12.id);
    const created = await createCustomer(TENANT, "mike", { name: "Local Shop", phone: "(555) 111-0000", externalRef: "ST-G12" });
    assert.notEqual(created.id, g12.id);
    assert.equal(created.restored, undefined);
    assert.equal(await findDeletedCustomerByExternalRef(TENANT, "ST-G12"), null);
    const stillDead = await findDeletedCustomerByExternalRef(OTHER, "ST-G12");
    assert.equal(stillDead && stillDead.id, g12.id);

    const t2 = await createCustomer(OTHER, "mike", {
      name: "Rosa Alvarez",
      phone: "(555) 201-4410",
      email: "rosa.alvarez@example.com",
      customerType: "Commercial",
      externalRef: "ST-SHARED",
    });
    const loc2 = await createLocation(OTHER, {
      customerId: t2.id,
      label: "Office",
      address: "418 Birchwood Ln",
      zip: "10001",
      isPrimary: true,
      externalRef: "ST-L-SHARED",
    });
    const part2 = await createPart(OTHER, { sku: "CAP-SHARED", name: "Other cap", cost: 20, price: 200, laborHours: 1 });
    const model2 = await createModel(OTHER, { sku: "MDL-SHARED", name: "Other model", cost: 3000, price: 7000, installHours: 10 });
    await createEquipment(OTHER, { locationId: loc2.id, serial: "SN-SHARED", externalRef: "ST-E-SHARED", installYear: 2018 });

    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "c.csv",
      csvText: "Customer ID,Customer Name,Type,Phone\nST-SHARED,Rosa Alvarez,Residential,(555) 201-4410\n",
      mapping: { external_ref: "Customer ID", name: "Customer Name", customer_type: "Type", phone: "Phone" },
    });
    assert.equal((await getCustomer(OTHER, t2.id)).customerType, "Commercial");
    assert.equal((await getCustomer(OTHER, t2.id)).name, "Rosa Alvarez");

    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "noref.csv",
      csvText: "Customer Name,Phone,E-mail\nRosa Alvarez,(555) 201-4410,rosa.alvarez@example.com\n",
      mapping: { name: "Customer Name", phone: "Phone", email: "E-mail" },
    });
    assert.equal((await getCustomer(OTHER, t2.id)).customerType, "Commercial");

    const t1Cust = await createCustomer(TENANT, "mike", { name: "Local", phone: "(555) 000-0001", externalRef: "ST-C-T1" });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "locations",
      filename: "loc.csv",
      csvText: "Customer ID,Address,ZIP,Location ID\nST-C-T1,418 Birchwood Ln,10001,ST-L-SHARED\n",
      mapping: { customer_external_ref: "Customer ID", address: "Address", zip: "ZIP", external_ref: "Location ID" },
    });
    assert.equal((await getLocation(OTHER, loc2.id)).label, "Office");
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_locations WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);

    await createLocation(TENANT, {
      customerId: t1Cust.id,
      label: "Home",
      address: "10 Main",
      zip: "10009",
      isPrimary: true,
      externalRef: "ST-L-T1",
    });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "equipment",
      filename: "eq.csv",
      csvText: "Location ID,Serial,Equipment ID\nST-L-T1,SN-SHARED,ST-E-SHARED\n",
      mapping: { location_external_ref: "Location ID", serial: "Serial", external_ref: "Equipment ID" },
    });
    const t2Eq = await db.query("SELECT serial, install_year FROM public.service_installed_equipment WHERE tenant_id = $1::uuid AND serial = $2::text", [OTHER, "SN-SHARED"]);
    assert.equal(String((t2Eq.rows[0] as { serial?: string }).serial), "SN-SHARED");
    assert.equal(Number((t2Eq.rows[0] as { install_year?: number }).install_year), 2018);

    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "pricebook_parts",
      filename: "parts.csv",
      csvText: "Item Code,Item Name,Sale Price\nCAP-SHARED,Local cap,50\n",
      mapping: { sku: "Item Code", name: "Item Name", price: "Sale Price" },
    });
    assert.equal((await getPart(OTHER, part2.id)).price, 200);
    assert.equal((await getPart(OTHER, part2.id)).name, "Other cap");

    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "equipment_models",
      filename: "models.csv",
      csvText: "Item Code,Item Name,Sale Price\nMDL-SHARED,Local model,50\n",
      mapping: { sku: "Item Code", name: "Item Name", price: "Sale Price" },
    });
    assert.equal((await getModel(OTHER, model2.id)).price, 7000);

    const locDedupe = await createLocation(TENANT, {
      customerId: t1Cust.id,
      label: "Shop",
      address: "12 Pine",
      zip: "10011",
      externalRef: "ST-L-D",
    });
    const locCsv = "Customer ID,Address,ZIP\nST-C-T1,12 Pine,10011\n";
    const locMap = { customer_external_ref: "Customer ID", address: "Address", zip: "ZIP" };
    const locFirst = await commitFromCsv({ tenantId: TENANT, createdBy: "mike", entity: "locations", filename: "g14.csv", csvText: locCsv, mapping: locMap });
    const locSecond = await commitFromCsv({ tenantId: TENANT, createdBy: "mike", entity: "locations", filename: "g14.csv", csvText: locCsv, mapping: locMap });
    assert.equal(locFirst.inserted, 0);
    assert.equal(locFirst.updated, 1);
    assert.equal(locSecond.inserted, 0);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_locations WHERE tenant_id = $1::uuid AND customer_id = $2::uuid AND deleted_at IS NULL AND lower(address) = lower($3::text)", [TENANT, t1Cust.id, "12 Pine"]), 1);
    assert.equal((await getLocation(TENANT, locDedupe.id)).address, "12 Pine");

    const eqCsv = "Location ID,Serial,Description\nST-L-T1,SN-T1,Condenser\n";
    const eqMap = { location_external_ref: "Location ID", serial: "Serial", description: "Description" };
    const eqFirst = await commitFromCsv({ tenantId: TENANT, createdBy: "mike", entity: "equipment", filename: "g13.csv", csvText: eqCsv, mapping: eqMap });
    const eqSecond = await commitFromCsv({ tenantId: TENANT, createdBy: "mike", entity: "equipment", filename: "g13.csv", csvText: eqCsv, mapping: eqMap });
    assert.equal(eqFirst.inserted, 1);
    assert.equal(eqSecond.inserted, 0);
    assert.equal(eqSecond.updated, 1);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_installed_equipment WHERE tenant_id = $1::uuid AND deleted_at IS NULL AND serial = $2::text", [TENANT, "SN-T1"]), 1);

    const skuCsv = "Item Code,Item Name,Sale Price\nSKU-G16,Gasket,12\n";
    const skuMap = { sku: "Item Code", name: "Item Name", price: "Sale Price" };
    const skuFirst = await commitFromCsv({ tenantId: TENANT, createdBy: "mike", entity: "pricebook_parts", filename: "g16.csv", csvText: skuCsv, mapping: skuMap });
    const skuSecond = await commitFromCsv({ tenantId: TENANT, createdBy: "mike", entity: "pricebook_parts", filename: "g16.csv", csvText: skuCsv, mapping: skuMap });
    assert.equal(skuFirst.inserted, 1);
    assert.equal(skuSecond.inserted, 0);
    assert.equal(skuSecond.updated, 1);
    assert.equal(await n(db, "SELECT COUNT(*)::int AS n FROM public.service_parts WHERE tenant_id = $1::uuid AND deleted_at IS NULL AND sku = $2::text", [TENANT, "SKU-G16"]), 1);
  });
});

test("import name, customer-ref location, and batch list predicates stay tenant-scoped (T28/T29/T30/G15)", async function () {
  await withPglite(async function () {
    const otherCust = await createCustomer(OTHER, "mike", {
      name: "Harbor View Dental",
      phone: "(555) 340-7720",
      externalRef: "ST-T29",
    });
    const otherLoc = await createLocation(OTHER, {
      customerId: otherCust.id,
      label: "Office",
      address: "90 Quay St",
      zip: "10002",
      isPrimary: true,
    });

    const nameQ = customerByNameQuery(TENANT, "Harbor View Dental");
    assert.match(nameQ.text, /tenant_id = \$1::uuid/);
    assert.equal((await runServiceSql(nameQ.text, nameQ.values)).length, 0);
    const otherNameQ = customerByNameQuery(OTHER, "Harbor View Dental");
    const otherName = await runServiceSql(otherNameQ.text, otherNameQ.values);
    assert.equal(otherName.length, 1);
    assert.equal(String(otherName[0].id), otherCust.id);

    const locQ = locationByCustomerExternalRefQuery(TENANT, "ST-T29");
    assert.match(locQ.text, /loc\.tenant_id = \$1::uuid/);
    assert.equal((await runServiceSql(locQ.text, locQ.values)).length, 0);
    const otherLocQ = locationByCustomerExternalRefQuery(OTHER, "ST-T29");
    const otherLocRows = await runServiceSql(otherLocQ.text, otherLocQ.values);
    assert.equal(otherLocRows.length, 1);
    assert.equal(String(otherLocRows[0].id), otherLoc.id);

    await recordImportBatch({
      tenantId: OTHER,
      entity: "customers",
      filename: "other.csv",
      rowCount: 1,
      inserted: 1,
      updated: 0,
      skipped: 0,
      errors: [],
      status: "committed",
      createdBy: "mike",
    });
    await recordImportBatch({
      tenantId: TENANT,
      entity: "customers",
      filename: "preview.csv",
      rowCount: 1,
      inserted: 0,
      updated: 0,
      skipped: 0,
      errors: [],
      status: "preview",
      createdBy: "mike",
    });
    await recordImportBatch({
      tenantId: TENANT,
      entity: "customers",
      filename: "failed.csv",
      rowCount: 1,
      inserted: 0,
      updated: 0,
      skipped: 0,
      errors: [],
      status: "failed",
      createdBy: "mike",
    });
    const committedId = await recordImportBatch({
      tenantId: TENANT,
      entity: "customers",
      filename: "ok.csv",
      rowCount: 1,
      inserted: 1,
      updated: 0,
      skipped: 0,
      errors: [],
      status: "committed",
      createdBy: "mike",
    });
    const partialId = await recordImportBatch({
      tenantId: TENANT,
      entity: "customers",
      filename: "partial.csv",
      rowCount: 4,
      inserted: 2,
      updated: 0,
      skipped: 2,
      errors: [{ row: 4, message: "Import stopped because it ran too long" }],
      status: "failed",
      createdBy: "mike",
    });

    const listed = await listImportBatches(TENANT);
    assert.equal(listed.length, 2);
    const byName: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < listed.length; i++) byName[String(listed[i].filename)] = listed[i];
    assert.equal(String(byName["ok.csv"].id), committedId);
    assert.equal(String(byName["ok.csv"].status), "committed");
    assert.equal(String(byName["partial.csv"].id), partialId);
    assert.equal(String(byName["partial.csv"].status), "partial");
    assert.equal(byName["partial.csv"].imported, 2);
    assert.equal(byName["partial.csv"].total, 4);
    assert.equal(byName["partial.csv"].partial, true);
    assert.equal(byName["failed.csv"], undefined);
    assert.equal(byName["preview.csv"], undefined);
    const otherListed = await listImportBatches(OTHER);
    assert.equal(otherListed.length, 1);
    assert.equal(String(otherListed[0].filename), "other.csv");
  });
});
