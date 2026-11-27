import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextResponse } from "next/server";
import { assertServiceSqlBinds, setServiceQueryForTests } from "./storeSql";
import { createCustomer, createEquipment, createLocation } from "../customersStore";
import { createModel, createPart } from "../pricebookStore";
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
let customersDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let locationsDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let equipmentDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let partsPOST: (request: Request) => Promise<Response>;
let partsPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let partsDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let servicesPOST: (request: Request) => Promise<Response>;
let modelsPOST: (request: Request) => Promise<Response>;
let modelsDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let bomPOST: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let importPreviewPOST: (request: Request) => Promise<Response>;
let importCommitPOST: (request: Request) => Promise<Response>;

before(async function () {
  customersGET = (await import("../../../api/service/customers/route.ts")).GET;
  customersDELETE = (await import("../../../api/service/customers/[id]/route.ts")).DELETE;
  locationsDELETE = (await import("../../../api/service/locations/[id]/route.ts")).DELETE;
  equipmentDELETE = (await import("../../../api/service/equipment/[id]/route.ts")).DELETE;
  partsPOST = (await import("../../../api/service/pricebook/parts/route.ts")).POST;
  partsPATCH = (await import("../../../api/service/pricebook/parts/[id]/route.ts")).PATCH;
  partsDELETE = (await import("../../../api/service/pricebook/parts/[id]/route.ts")).DELETE;
  servicesPOST = (await import("../../../api/service/pricebook/services/route.ts")).POST;
  modelsPOST = (await import("../../../api/service/pricebook/models/route.ts")).POST;
  modelsDELETE = (await import("../../../api/service/pricebook/models/[id]/route.ts")).DELETE;
  bomPOST = (await import("../../../api/service/pricebook/models/[id]/bom/route.ts")).POST;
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
    const model = await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });
    const unit = await createEquipment(TENANT, { locationId: location.id, serial: "TC3614A88213" });

    asTechnician();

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
    assert.equal(await count(db, "SELECT COUNT(*)::int AS n FROM public.service_services WHERE tenant_id = $1::uuid AND deleted_at IS NULL", [TENANT]), 0);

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
  });
});
