import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertServiceSqlBinds, setServiceQueryForTests } from "./b/storeSql";
import { createCustomer, createEquipment, createLocation, getCustomer, getEquipment, getLocation, listCustomers, listEquipment } from "./customersStore";
import { createModel, createPart, getModel, getPart } from "./pricebookStore";
import {
  IMPORT_COMMIT_BUDGET_MS,
  IMPORT_EXTRA_CELLS_MESSAGE,
  commitFromCsv,
  listImportBatches,
  previewAndRecord,
  setImportAuditForTests,
  setImportNowForTests,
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
    setImportNowForTests(null);
    setImportAuditForTests(null);
    setServiceQueryForTests(null);
    await db.close();
  }
}

test("import update leaves unmapped blank parts cost alone", async function () {
  await withPglite(async function () {
    const part = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    const result = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "pricebook_parts",
      filename: "parts.csv",
      csvText: "Item Code,Item Name,Unit Cost\nCAP-455-440,Dual run capacitor,\n",
      mapping: { sku: "Item Code", name: "Item Name", cost: "Unit Cost" },
    });
    assert.equal(result.updated, 1);
    const after = await getPart(TENANT, part.id);
    assert.equal(after.cost, 14);
    assert.equal(after.price, 165);
  });
});

test("import update leaves unmapped blank parts labor alone", async function () {
  await withPglite(async function () {
    const part = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "pricebook_parts",
      filename: "parts.csv",
      csvText: "Item Code,Item Name,Hours\nCAP-455-440,Dual run capacitor,\n",
      mapping: { sku: "Item Code", name: "Item Name", labor_hours: "Hours" },
    });
    const after = await getPart(TENANT, part.id);
    assert.equal(after.laborHours, 0.5);
  });
});

test("import update leaves unmapped blank price alone", async function () {
  await withPglite(async function () {
    const part = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "pricebook_parts",
      filename: "parts.csv",
      csvText: "Item Code,Item Name,Sale Price\nCAP-455-440,Dual run capacitor,\n",
      mapping: { sku: "Item Code", name: "Item Name", price: "Sale Price" },
    });
    const after = await getPart(TENANT, part.id);
    assert.equal(after.price, 165);
  });
});

test("import update leaves unmapped blank model cost alone", async function () {
  await withPglite(async function () {
    const model = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "equipment_models",
      filename: "models.csv",
      csvText: "Item Code,Item Name,Unit Cost\nTC16-36,3-ton condenser,\n",
      mapping: { sku: "Item Code", name: "Item Name", cost: "Unit Cost" },
    });
    const after = await getModel(TENANT, model.id);
    assert.equal(after.cost, 2150);
    assert.equal(after.price, 5400);
  });
});

test("import update leaves unmapped blank model hours alone", async function () {
  await withPglite(async function () {
    const model = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "equipment_models",
      filename: "models.csv",
      csvText: "Item Code,Item Name,Hours\nTC16-36,3-ton condenser,\n",
      mapping: { sku: "Item Code", name: "Item Name", install_hours: "Hours" },
    });
    const after = await getModel(TENANT, model.id);
    assert.equal(after.installHours, 8);
  });
});

test("import update leaves unmapped blank equipment model alone", async function () {
  await withPglite(async function () {
    const customer = await createCustomer(TENANT, "mike", { name: "Rosa Alvarez", phone: "(555) 201-4410" });
    const location = await createLocation(TENANT, {
      customerId: customer.id,
      label: "Home",
      address: "418 Birchwood Ln",
      zip: "10001",
      isPrimary: true,
      externalRef: "ST-L1",
    });
    const model = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    const unit = await createEquipment(TENANT, { locationId: location.id, modelId: model.id, serial: "TC3614A88213", installYear: 2014 });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "equipment",
      filename: "eq.csv",
      csvText: "Location ID,Serial,Model\nST-L1,TC3614A88213,\n",
      mapping: { location_external_ref: "Location ID", serial: "Serial", model_sku: "Model" },
    });
    const after = await getEquipment(TENANT, unit.id);
    assert.equal(after.modelId, model.id);
    assert.equal(after.installYear, 2014);
  });
});

test("import update leaves unmapped blank equipment year alone", async function () {
  await withPglite(async function () {
    const customer = await createCustomer(TENANT, "mike", { name: "Rosa Alvarez", phone: "(555) 201-4410" });
    const location = await createLocation(TENANT, {
      customerId: customer.id,
      label: "Home",
      address: "418 Birchwood Ln",
      zip: "10001",
      isPrimary: true,
      externalRef: "ST-L1",
    });
    const unit = await createEquipment(TENANT, { locationId: location.id, serial: "TC3614A88213", installYear: 2014 });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "equipment",
      filename: "eq.csv",
      csvText: "Location ID,Serial,Year\nST-L1,TC3614A88213,\n",
      mapping: { location_external_ref: "Location ID", serial: "Serial", install_year: "Year" },
    });
    const after = await getEquipment(TENANT, unit.id);
    assert.equal(after.installYear, 2014);
  });
});

test("import update leaves unmapped blank customer type alone", async function () {
  await withPglite(async function () {
    const customer = await createCustomer(TENANT, "mike", {
      name: "Harbor View Dental",
      phone: "(555) 340-7720",
      customerType: "Commercial",
      externalRef: "ST-C2",
    });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "c.csv",
      csvText: "Customer ID,Customer Name,Type\nST-C2,Harbor View Dental,\n",
      mapping: { external_ref: "Customer ID", name: "Customer Name", customer_type: "Type" },
    });
    const after = await getCustomer(TENANT, customer.id);
    assert.equal(after.customerType, "Commercial");
  });
});

test("contact-match update does not blank an existing ServiceTitan id", async function () {
  await withPglite(async function () {
    const customer = await createCustomer(TENANT, "mike", {
      name: "Rosa Alvarez",
      phone: "(555) 201-4410",
      email: "rosa.alvarez@example.com",
      externalRef: "ST-C1",
    });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "c.csv",
      csvText: "Customer Name,Phone,E-mail\nRosa Alvarez,(555) 201-4410,rosa.alvarez@example.com\n",
      mapping: { name: "Customer Name", phone: "Phone", email: "E-mail" },
    });
    const after = await getCustomer(TENANT, customer.id);
    assert.equal(after.externalRef, "ST-C1");
    assert.equal((await listCustomers(TENANT, {})).length, 1);
  });
});

test("import update leaves primary location set when is_primary is blank", async function () {
  await withPglite(async function () {
    const customer = await createCustomer(TENANT, "mike", { name: "Rosa Alvarez", phone: "(555) 201-4410", externalRef: "ST-C1" });
    const location = await createLocation(TENANT, {
      customerId: customer.id,
      label: "Home",
      address: "418 Birchwood Ln",
      zip: "10001",
      isPrimary: true,
      externalRef: "ST-L1",
    });
    await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "locations",
      filename: "loc.csv",
      csvText: "Location ID,Customer ID,Address,ZIP,Primary\nST-L1,ST-C1,418 Birchwood Ln,10001,\n",
      mapping: {
        external_ref: "Location ID",
        customer_external_ref: "Customer ID",
        address: "Address",
        zip: "ZIP",
        is_primary: "Primary",
      },
    });
    const after = await getLocation(TENANT, location.id);
    assert.equal(after.isPrimary, true);
  });
});

test("equipment with no id and no serial is skipped", async function () {
  await withPglite(async function (db) {
    const customer = await createCustomer(TENANT, "mike", { name: "Rosa Alvarez", phone: "(555) 201-4410" });
    await createLocation(TENANT, {
      customerId: customer.id,
      label: "Home",
      address: "418 Birchwood Ln",
      zip: "10001",
      isPrimary: true,
      externalRef: "ST-L1",
    });
    const result = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "equipment",
      filename: "eq.csv",
      csvText: "Location ID,Description\nST-L1,Condenser\n",
      mapping: { location_external_ref: "Location ID", description: "Description" },
    });
    assert.equal(result.inserted, 0);
    assert.equal(result.skipped, 1);
    const n = await db.query("SELECT COUNT(*)::int AS n FROM public.service_installed_equipment WHERE tenant_id = $1::uuid", [TENANT]);
    assert.equal(Number((n.rows[0] as { n?: number }).n || 0), 0);
    assert.equal((await listEquipment(TENANT, {})).length, 0);
  });
});

test("rows with extra cells become row errors instead of being truncated", async function () {
  await withPglite(async function (db) {
    const preview = await previewAndRecord({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "c.csv",
      csvText: "Customer Name,Phone\nRosa Alvarez,(555) 201-4410,dropped-secret\n",
      mapping: { name: "Customer Name", phone: "Phone" },
    });
    assert.equal(preview.wouldInsert, 0);
    assert.equal(preview.errors[0] && preview.errors[0].message, IMPORT_EXTRA_CELLS_MESSAGE);
    const result = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "c.csv",
      csvText: "Customer Name,Phone\nRosa Alvarez,(555) 201-4410,dropped-secret\n",
      mapping: { name: "Customer Name", phone: "Phone" },
    });
    assert.equal(result.inserted, 0);
    assert.equal(result.errors[0] && result.errors[0].message, IMPORT_EXTRA_CELLS_MESSAGE);
    const n = await db.query("SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid", [TENANT]);
    assert.equal(Number((n.rows[0] as { n?: number }).n || 0), 0);
  });
});

test("commitImport stops at the 240s budget with a final status and an audit row", async function () {
  await withPglite(async function (db) {
    let nowCalls = 0;
    let audits = 0;
    let auditAfter: Record<string, unknown> | undefined;
    setImportNowForTests(function () {
      nowCalls += 1;
      return nowCalls <= 2 ? 0 : IMPORT_COMMIT_BUDGET_MS;
    });
    setImportAuditForTests(async function (evt) {
      audits += 1;
      auditAfter = evt.after as Record<string, unknown> | undefined;
    });
    const result = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "pricebook_parts",
      filename: "parts.csv",
      csvText: "Item Code,Item Name\nCAP-1,Cap one\nCAP-2,Cap two\n",
      mapping: { sku: "Item Code", name: "Item Name" },
    });
    assert.equal(result.inserted, 1);
    assert.equal(result.skipped, 1);
    assert.equal(result.status, "partial");
    assert.equal(result.imported, 1);
    assert.equal(result.total, 2);
    assert.equal(result.partial, true);
    assert.ok(result.errors.some(function (row) {
      return /too long/.test(row.message);
    }));
    assert.equal(audits, 1);
    assert.equal(auditAfter && auditAfter.status, "partial");
    assert.equal(auditAfter && auditAfter.imported, 1);
    assert.equal(auditAfter && auditAfter.total, 2);
    assert.equal(auditAfter && auditAfter.partial, true);
    const batch = await db.query("SELECT status, inserted, skipped FROM public.service_import_batches WHERE tenant_id = $1::uuid", [TENANT]);
    assert.equal(String((batch.rows[0] as { status?: string }).status), "failed");
    assert.equal(Number((batch.rows[0] as { inserted?: number }).inserted), 1);
    const listed = await listImportBatches(TENANT);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].status, "partial");
    assert.equal(listed[0].imported, 1);
    assert.equal(listed[0].total, 2);
    assert.equal(listed[0].partial, true);
    const parts = await db.query("SELECT COUNT(*)::int AS n FROM public.service_parts WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]);
    assert.equal(Number((parts.rows[0] as { n?: number }).n || 0), 1);
  });
});

test("no-ref import matching on name only does not collapse different phone and email", async function () {
  await withPglite(async function (db) {
    const result = await commitFromCsv({
      tenantId: TENANT,
      createdBy: "mike",
      entity: "customers",
      filename: "same-name.csv",
      csvText: "Customer Name,Phone,E-mail\nAcme Corp,(555) 111-0001,a@x.com\nAcme Corp,(555) 222-0002,b@x.com\n",
      mapping: { name: "Customer Name", phone: "Phone", email: "E-mail" },
    });
    assert.equal(result.inserted, 2);
    assert.equal(result.updated, 0);
    const n = await db.query("SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid AND deleted_at IS NULL AND lower(name) = lower($2::text)", [
      TENANT,
      "Acme Corp",
    ]);
    assert.equal(Number((n.rows[0] as { n?: number }).n || 0), 2);
  });
});
