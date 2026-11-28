import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextResponse } from "next/server";
import { assertServiceSqlBinds, setServiceQueryForTests } from "./storeSql";
import { createCustomer, createEquipment, createLocation } from "../customersStore";
import { createModel, createPart, createServiceItem } from "../pricebookStore";
import type { ServiceRole } from "../types";

const TENANT = "11111111-1111-4111-8111-111111111111";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNER_SETUP_SQL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../owner-setup.sql"), "utf8");

const authBox: {
  value:
    | {
        ok: true;
        tenantId: string;
        tenantName: string;
        userId: string;
        username: string;
        isMaster: boolean;
        techId: string | null;
        serviceRole: ServiceRole;
      }
    | { ok: false; response: NextResponse };
} = {
  value: {
    ok: true,
    tenantId: TENANT,
    tenantName: "One",
    userId: USER,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager",
  },
};

mock.module(new URL("../auth.ts", import.meta.url).href, {
  namedExports: {
    requireServiceTenant: async function () {
      return authBox.value;
    },
    serviceRoleCanManage: function (role: ServiceRole) {
      return role === "manager" || role === "office" || role === "dispatcher" || role === "advisor";
    },
  },
});

mock.module(new URL("../../demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown) {
      return NextResponse.json(data);
    },
  },
});

let customersGET: (request: Request) => Promise<Response>;
let customersPOST: (request: Request) => Promise<Response>;
let customersGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let customersPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let customersDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let locationsGET: (request: Request) => Promise<Response>;
let locationsPOST: (request: Request) => Promise<Response>;
let locationsGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let locationsPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let locationsDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let equipmentGET: (request: Request) => Promise<Response>;
let equipmentGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let equipmentPOST: (request: Request) => Promise<Response>;
let equipmentPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let equipmentDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let partsGET: (request: Request) => Promise<Response>;
let partsGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let partsPOST: (request: Request) => Promise<Response>;
let partsPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let partsDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let servicesGET: (request: Request) => Promise<Response>;
let servicesGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let servicesPOST: (request: Request) => Promise<Response>;
let servicesPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let servicesDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let modelsGET: (request: Request) => Promise<Response>;
let modelsGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let modelsPOST: (request: Request) => Promise<Response>;
let modelsPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let modelsDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let bomPOST: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let bomPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let bomDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let importGET: (request: Request) => Promise<Response>;
let importPreviewPOST: (request: Request) => Promise<Response>;
let importCommitPOST: (request: Request) => Promise<Response>;

before(async function () {
  const customers = await import("../../../api/service/customers/route.ts");
  const customerId = await import("../../../api/service/customers/[id]/route.ts");
  const locations = await import("../../../api/service/locations/route.ts");
  const locationId = await import("../../../api/service/locations/[id]/route.ts");
  const equipment = await import("../../../api/service/equipment/route.ts");
  const equipmentId = await import("../../../api/service/equipment/[id]/route.ts");
  const parts = await import("../../../api/service/pricebook/parts/route.ts");
  const partId = await import("../../../api/service/pricebook/parts/[id]/route.ts");
  const services = await import("../../../api/service/pricebook/services/route.ts");
  const serviceId = await import("../../../api/service/pricebook/services/[id]/route.ts");
  const models = await import("../../../api/service/pricebook/models/route.ts");
  const modelId = await import("../../../api/service/pricebook/models/[id]/route.ts");
  const bom = await import("../../../api/service/pricebook/models/[id]/bom/route.ts");
  const importRoot = await import("../../../api/service/import/route.ts");
  customersGET = customers.GET;
  customersPOST = customers.POST;
  customersGETId = customerId.GET;
  customersPATCH = customerId.PATCH;
  customersDELETE = customerId.DELETE;
  locationsGET = locations.GET;
  locationsPOST = locations.POST;
  locationsGETId = locationId.GET;
  locationsPATCH = locationId.PATCH;
  locationsDELETE = locationId.DELETE;
  equipmentGET = equipment.GET;
  equipmentGETId = equipmentId.GET;
  equipmentPOST = equipment.POST;
  equipmentPATCH = equipmentId.PATCH;
  equipmentDELETE = equipmentId.DELETE;
  partsGET = parts.GET;
  partsGETId = partId.GET;
  partsPOST = parts.POST;
  partsPATCH = partId.PATCH;
  partsDELETE = partId.DELETE;
  servicesGET = services.GET;
  servicesGETId = serviceId.GET;
  servicesPOST = services.POST;
  servicesPATCH = serviceId.PATCH;
  servicesDELETE = serviceId.DELETE;
  modelsGET = models.GET;
  modelsGETId = modelId.GET;
  modelsPOST = models.POST;
  modelsPATCH = modelId.PATCH;
  modelsDELETE = modelId.DELETE;
  bomPOST = bom.POST;
  bomPATCH = bom.PATCH;
  bomDELETE = bom.DELETE;
  importGET = importRoot.GET;
  importPreviewPOST = (await import("../../../api/service/import/preview/route.ts")).POST;
  importCommitPOST = (await import("../../../api/service/import/commit/route.ts")).POST;
});

afterEach(function () {
  setServiceQueryForTests(null);
  authBox.value = {
    ok: true,
    tenantId: TENANT,
    tenantName: "One",
    userId: USER,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager",
  };
});

function asTechnician() {
  authBox.value = {
    ok: true,
    tenantId: TENANT,
    tenantName: "One",
    userId: USER,
    username: "tech",
    isMaster: false,
    techId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    serviceRole: "technician",
  };
}

async function withPglite(run: (db: { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<void>) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE authenticator; CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text);");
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
    await run(db);
  } finally {
    setServiceQueryForTests(null);
    await db.close();
  }
}

async function count(db: { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }, sql: string, values: unknown[]) {
  const res = await db.query(sql, values);
  return Number((res.rows[0] as { n?: number }).n || 0);
}

test("technician gets 403 on GET customers, pricebook writes, import, and deletes with 0 rows changed", async function () {
  await withPglite(async function (db) {
    const customer = await createCustomer(TENANT, "mike", { name: "Rosa Alvarez", phone: "(555) 201-4410", externalRef: "ST-C1" });
    const location = await createLocation(TENANT, {
      customerId: customer.id,
      label: "Home",
      address: "418 Birchwood Ln",
      zip: "10001",
      isPrimary: true,
    });
    const part = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    const service = await createServiceItem(TENANT, { sku: "SVC-DIAG", name: "Diagnostic", price: 89, laborHours: 1 });
    const model = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    const unit = await createEquipment(TENANT, { locationId: location.id, serial: "TC3614A88213" });

    asTechnician();
    async function assertDenied(res: Response) {
      assert.equal(res.status, 403);
      assert.deepEqual(await res.json(), { error: "You cannot manage this." });
    }

    const list = await customersGET(new Request("http://local.test/api/service/customers"));
    assert.equal(list.status, 403);
    assert.deepEqual(await list.json(), { error: "You cannot manage this." });

    const delCustomer = await customersDELETE(new Request("http://local.test/api/service/customers/" + customer.id, { method: "DELETE" }), {
      params: { id: customer.id },
    });
    assert.equal(delCustomer.status, 403);
    assert.equal(
      await count(db, "SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL", [
        TENANT,
        customer.id,
      ]),
      1
    );

    const delLocation = await locationsDELETE(new Request("http://local.test/api/service/locations/" + location.id, { method: "DELETE" }), {
      params: { id: location.id },
    });
    assert.equal(delLocation.status, 403);
    assert.equal(
      await count(db, "SELECT COUNT(*)::int AS n FROM public.service_locations WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL", [
        TENANT,
        location.id,
      ]),
      1
    );

    const delEq = await equipmentDELETE(new Request("http://local.test/api/service/equipment/" + unit.id, { method: "DELETE" }), {
      params: { id: unit.id },
    });
    assert.equal(delEq.status, 403);
    assert.equal(
      await count(db, "SELECT COUNT(*)::int AS n FROM public.service_installed_equipment WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL", [
        TENANT,
        unit.id,
      ]),
      1
    );

    const postPart = await partsPOST(
      new Request("http://local.test/api/service/pricebook/parts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "NEW-SKU", name: "Should not insert", price: 10 }),
      })
    );
    assert.equal(postPart.status, 403);
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_parts WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);

    const patchPart = await partsPATCH(
      new Request("http://local.test/api/service/pricebook/parts/" + part.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: 1 }),
      }),
      { params: { id: part.id } }
    );
    assert.equal(patchPart.status, 403);
    const partPrice = await db.query("SELECT price::float AS price FROM public.service_parts WHERE id = $1::uuid", [part.id]);
    assert.equal(Number((partPrice.rows[0] as { price?: number }).price), 165);

    const delPart = await partsDELETE(new Request("http://local.test/api/service/pricebook/parts/" + part.id, { method: "DELETE" }), {
      params: { id: part.id },
    });
    assert.equal(delPart.status, 403);
    assert.equal(
      await count(db, "SELECT COUNT(*)::int AS n FROM public.service_parts WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL", [TENANT, part.id]),
      1
    );

    const postSvc = await servicesPOST(
      new Request("http://local.test/api/service/pricebook/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "SVC-X", name: "Nope", price: 89 }),
      })
    );
    assert.equal(postSvc.status, 403);
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_services WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_services WHERE tenant_id = $1::uuid AND sku = $2::text", [TENANT, "SVC-X"]), 0);

    const postModel = await modelsPOST(
      new Request("http://local.test/api/service/pricebook/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "MDL-X", name: "Nope", price: 100 }),
      })
    );
    assert.equal(postModel.status, 403);
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_equipment_models WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);

    const delModel = await modelsDELETE(new Request("http://local.test/api/service/pricebook/models/" + model.id, { method: "DELETE" }), {
      params: { id: model.id },
    });
    assert.equal(delModel.status, 403);
    assert.equal(
      await count(db, "SELECT COUNT(*)::int AS n FROM public.service_equipment_models WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL", [
        TENANT,
        model.id,
      ]),
      1
    );

    const bom = await bomPOST(
      new Request("http://local.test/api/service/pricebook/models/" + model.id + "/bom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partId: part.id, qty: 1 }),
      }),
      { params: { id: model.id } }
    );
    assert.equal(bom.status, 403);
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_model_bom WHERE tenant_id = $1::uuid", [TENANT]), 0);

    const csvBody = JSON.stringify({
      entity: "customers",
      filename: "c.csv",
      csvText: "Customer ID,Customer Name\nST-NEW,Harbor View Dental\n",
      mapping: { external_ref: "Customer ID", name: "Customer Name" },
    });
    const preview = await importPreviewPOST(
      new Request("http://local.test/api/service/import/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: csvBody,
      })
    );
    assert.equal(preview.status, 403);
    const commit = await importCommitPOST(
      new Request("http://local.test/api/service/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: csvBody,
      })
    );
    assert.equal(commit.status, 403);
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_import_batches WHERE tenant_id = $1::uuid", [TENANT]), 0);

    await assertDenied(await customersGETId(new Request("http://local.test/api/service/customers/" + customer.id), { params: { id: customer.id } }));
    await assertDenied(
      await customersPATCH(
        new Request("http://local.test/api/service/customers/" + customer.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ doNotService: true }),
        }),
        { params: { id: customer.id } }
      )
    );
    const dns = await db.query("SELECT do_not_service FROM public.service_customers WHERE id = $1::uuid", [customer.id]);
    assert.equal((dns.rows[0] as { do_not_service?: boolean }).do_not_service, false);
    await assertDenied(
      await customersPOST(
        new Request("http://local.test/api/service/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Should Not Insert", phone: "(555) 000-0000" }),
        })
      )
    );
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_customers WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);

    await assertDenied(await locationsGET(new Request("http://local.test/api/service/locations?customerId=" + customer.id)));
    await assertDenied(await locationsGETId(new Request("http://local.test/api/service/locations/" + location.id), { params: { id: location.id } }));
    await assertDenied(
      await locationsPOST(
        new Request("http://local.test/api/service/locations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ customerId: customer.id, address: "Leak St" }),
        })
      )
    );
    await assertDenied(
      await locationsPATCH(
        new Request("http://local.test/api/service/locations/" + location.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: "Hacked" }),
        }),
        { params: { id: location.id } }
      )
    );
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_locations WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);
    const locLabel = await db.query("SELECT label FROM public.service_locations WHERE id = $1::uuid", [location.id]);
    assert.equal(String((locLabel.rows[0] as { label?: string }).label), "Home");

    await assertDenied(await equipmentGET(new Request("http://local.test/api/service/equipment")));
    await assertDenied(await equipmentGETId(new Request("http://local.test/api/service/equipment/" + unit.id), { params: { id: unit.id } }));
    await assertDenied(
      await equipmentPOST(
        new Request("http://local.test/api/service/equipment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locationId: location.id, serial: "LEAK-SN" }),
        })
      )
    );
    await assertDenied(
      await equipmentPATCH(
        new Request("http://local.test/api/service/equipment/" + unit.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ serial: "HACKED" }),
        }),
        { params: { id: unit.id } }
      )
    );
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_installed_equipment WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 1);
    const serial = await db.query("SELECT serial FROM public.service_installed_equipment WHERE id = $1::uuid", [unit.id]);
    assert.equal(String((serial.rows[0] as { serial?: string }).serial), "TC3614A88213");

    await assertDenied(await importGET(new Request("http://local.test/api/service/import")));

    await assertDenied(
      await servicesPATCH(
        new Request("http://local.test/api/service/pricebook/services/" + service.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ price: 1 }),
        }),
        { params: { id: service.id } }
      )
    );
    const svcPrice = await db.query("SELECT price::float AS price FROM public.service_services WHERE id = $1::uuid", [service.id]);
    assert.equal(Number((svcPrice.rows[0] as { price?: number }).price), 89);
    await assertDenied(await servicesDELETE(new Request("http://local.test/api/service/pricebook/services/" + service.id, { method: "DELETE" }), { params: { id: service.id } }));
    assert.equal(
      await count(db, "SELECT COUNT(*)::int AS n FROM public.service_services WHERE tenant_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL", [TENANT, service.id]),
      1
    );

    await assertDenied(
      await modelsPATCH(
        new Request("http://local.test/api/service/pricebook/models/" + model.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ price: 1 }),
        }),
        { params: { id: model.id } }
      )
    );
    const modelPrice = await db.query("SELECT price::float AS price FROM public.service_equipment_models WHERE id = $1::uuid", [model.id]);
    assert.equal(Number((modelPrice.rows[0] as { price?: number }).price), 5400);

    await assertDenied(
      await bomPATCH(
        new Request("http://local.test/api/service/pricebook/models/" + model.id + "/bom", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ partId: part.id, qty: 9 }),
        }),
        { params: { id: model.id } }
      )
    );
    await assertDenied(
      await bomDELETE(new Request("http://local.test/api/service/pricebook/models/" + model.id + "/bom?partId=" + part.id, { method: "DELETE" }), {
        params: { id: model.id },
      })
    );
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_model_bom WHERE tenant_id = $1::uuid", [TENANT]), 0);
  });
});

test("D3: technician can GET pricebook parts/services/models read-only", async function () {
  await withPglite(async function () {
    const part = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    const service = await createServiceItem(TENANT, { sku: "SVC-DIAG", name: "Diagnostic", price: 89, laborHours: 1 });
    const model = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    asTechnician();

    const partsList = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(partsList.status, 200);
    const partsBody = (await partsList.json()) as { parts: { id: string }[] };
    assert.equal(partsBody.parts.length, 1);

    const partOne = await partsGETId(new Request("http://local.test/api/service/pricebook/parts/" + part.id), {
      params: { id: part.id },
    });
    assert.equal(partOne.status, 200);

    const servicesList = await servicesGET(new Request("http://local.test/api/service/pricebook/services"));
    assert.equal(servicesList.status, 200);
    const servicesBody = (await servicesList.json()) as { services: { id: string }[] };
    assert.equal(servicesBody.services.length, 1);

    const serviceOne = await servicesGETId(new Request("http://local.test/api/service/pricebook/services/" + service.id), {
      params: { id: service.id },
    });
    assert.equal(serviceOne.status, 200);

    const modelsList = await modelsGET(new Request("http://local.test/api/service/pricebook/models"));
    assert.equal(modelsList.status, 200);
    const modelsBody = (await modelsList.json()) as { models: { id: string }[] };
    assert.equal(modelsBody.models.length, 1);

    const modelOne = await modelsGETId(new Request("http://local.test/api/service/pricebook/models/" + model.id), {
      params: { id: model.id },
    });
    assert.equal(modelOne.status, 200);
  });
});

test("PATCH part with price 0 stores 0", async function () {
  await withPglite(async function (db) {
    const part = await createPart(TENANT, { sku: "CAP-455-440", name: "Dual run capacitor", cost: 14, price: 165, laborHours: 0.5 });
    const res = await partsPATCH(
      new Request("http://local.test/api/service/pricebook/parts/" + part.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: 0 }),
      }),
      { params: { id: part.id } }
    );
    assert.equal(res.status, 200);
    const row = await db.query("SELECT price::float AS price FROM public.service_parts WHERE id = $1::uuid", [part.id]);
    assert.equal(Number((row.rows[0] as { price?: number }).price), 0);
  });
});
