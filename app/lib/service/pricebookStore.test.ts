import assert from "node:assert/strict";
import { test } from "node:test";
import { assertServiceSqlBinds, fakeServiceSql, setServiceQueryForTests } from "./b/storeSql";
import {
  createModelQuery,
  createPartQuery,
  createServiceQuery,
  deleteBomLineQuery,
  deleteModelQuery,
  deletePartQuery,
  deleteServiceQuery,
  getPricingSettingsQuery,
  getModel,
  getModelQuery,
  getPart,
  getPartQuery,
  listBomForTenantQuery,
  listBomQuery,
  listModels,
  listModelsQuery,
  listPartsQuery,
  listServicesQuery,
  modelReplaceTotal,
  partInstalledPrice,
  partLinePrice,
  updateModelQuery,
  updatePartQuery,
  updateServiceQuery,
  swapBomPartQuery,
  upsertBomQuery,
} from "./pricebookStore";

const TENANT = "11111111-1111-1111-1111-111111111111";
const PART = "55555555-5555-5555-5555-555555555555";
const MODEL = "66666666-6666-6666-6666-666666666666";
const SVC = "77777777-7777-7777-7777-777777777777";

function check(q: { text: string; values: unknown[] }) {
  assertServiceSqlBinds(q.text, q.values);
  if (q.values.length) assert.match(q.text, /\$1::uuid/);
}

test("refrigerant labor is flat per line, not × qty", function () {
  const lb = { price: 95, laborHours: 0.5, unit: "lb" as const, cost: 18 };
  const each = { price: 165, laborHours: 0.5, unit: null, cost: 14 };
  const rate = 145;
  assert.equal(partLinePrice(lb, 8, rate).price, 95 * 8 + 0.5 * 145);
  assert.equal(partLinePrice(lb, 2, rate).hours, 0.5);
  assert.equal(partLinePrice(each, 2, rate).hours, 1);
  assert.equal(partInstalledPrice(each, rate, 1), 165 + 0.5 * 145);
  assert.equal(modelReplaceTotal({ price: 5400, installHours: 8 }, rate), 5400 + 8 * 145);
});

test("pricebook SQL references every typed $n", function () {
  check(getPricingSettingsQuery(TENANT));
  check(listPartsQuery(TENANT, "cap"));
  check(
    createPartQuery(TENANT, {
      sku: "CAP-455-440",
      name: "Dual run capacitor",
      category: "Electrical",
      unit: null,
      cost: 14,
      price: 165,
      laborHours: 0.5,
      warrantyMonths: 12,
      active: true,
      externalRef: null,
    })
  );
  check(
    updatePartQuery(TENANT, PART, {
      sku: "CAP-455-440",
      name: "Dual run capacitor",
      category: "Electrical",
      unit: null,
      cost: 14,
      price: 165,
      laborHours: 0.5,
      warrantyMonths: 12,
      active: true,
      externalRef: null,
    })
  );
  check(deletePartQuery(TENANT, PART));
  check(listServicesQuery(TENANT, ""));
  check(
    createServiceQuery(TENANT, {
      sku: "SVC-DIAG",
      name: "Diagnostic",
      cost: 0,
      price: 89,
      laborHours: 1,
      isMembership: false,
      active: true,
      externalRef: null,
    })
  );
  check(
    updateServiceQuery(TENANT, SVC, {
      sku: "SVC-DIAG",
      name: "Diagnostic",
      cost: 0,
      price: 89,
      laborHours: 1,
      isMembership: false,
      active: true,
      externalRef: null,
    })
  );
  check(deleteServiceQuery(TENANT, SVC));
  check(listModelsQuery(TENANT, "condenser"));
  check(listBomQuery(TENANT, MODEL));
  check(listBomForTenantQuery(TENANT));
  check(getPartQuery(TENANT, PART));
  check(getModelQuery(TENANT, MODEL));
  check(
    createModelQuery(TENANT, {
      sku: "TC16-36",
      brand: "ThermaCore",
      name: "3-ton condenser",
      category: "Air conditioning",
      cost: 2150,
      price: 5400,
      installHours: 8,
      warrantyText: "10-yr parts",
      active: true,
      externalRef: null,
    })
  );
  check(
    updateModelQuery(TENANT, MODEL, {
      sku: "TC16-36",
      brand: "ThermaCore",
      name: "3-ton condenser",
      category: "Air conditioning",
      cost: 2150,
      price: 5400,
      installHours: 8,
      warrantyText: "10-yr parts",
      active: true,
      externalRef: null,
    })
  );
  const deleteModelSql = deleteModelQuery(TENANT, MODEL);
  check(deleteModelSql);
  assert.match(deleteModelSql.text, /^WITH /);
  assert.match(deleteModelSql.text, /service_model_bom/);
  const bomInsert = upsertBomQuery(TENANT, MODEL, PART, 1, 0);
  check(bomInsert);
  assert.match(bomInsert.text, /FROM public\.service_equipment_models m/);
  assert.match(bomInsert.text, /JOIN public\.service_parts p/);
  assert.match(bomInsert.text, /m\.tenant_id = \$1::uuid/);
  assert.doesNotMatch(bomInsert.text, /\bVALUES\b/);
  check(deleteBomLineQuery(TENANT, MODEL, PART));
  const swapSql = swapBomPartQuery(TENANT, MODEL, PART, SVC);
  check(swapSql);
  assert.match(swapSql.text, /^WITH gone AS \(/);
  assert.match(swapSql.text, /p\.tenant_id = \$1::uuid/);
  assert.match(swapSql.text, /m\.tenant_id = \$1::uuid/);
});

test("listModels fake sql stays tenant-scoped", async function () {
  setServiceQueryForTests(
    fakeServiceSql(function (text, values) {
      assert.equal(values[0], TENANT);
      if (/service_settings/.test(text)) {
        return [{ labor_rate: 145, labor_cost: 52, tax_rate: 0.07, target_margin: 0.5 }];
      }
      if (/service_model_bom/.test(text) && /JOIN public.service_parts/.test(text)) {
        return [
          {
            model_id: MODEL,
            part_id: PART,
            qty: 1,
            sort_order: 0,
            sku: "CAP-455-440",
            name: "Dual run capacitor",
            price: 165,
            labor_hours: 0.5,
            unit: null,
          },
        ];
      }
      return [
        {
          id: MODEL,
          sku: "TC16-36",
          brand: "ThermaCore",
          name: "3-ton 16 SEER2 condenser",
          category: "Air conditioning",
          cost: 2150,
          price: 5400,
          install_hours: 8,
          warranty_text: "10-yr parts",
          active: true,
          external_ref: null,
          component_count: 1,
        },
      ];
    })
  );
  try {
    const models = await listModels(TENANT);
    assert.equal(models.length, 1);
    assert.equal(models[0].replaceTotal, 5400 + 8 * 145);
    assert.equal(models[0].bom.length, 1);
    assert.equal(models[0].bom[0].repairPrice, 165 + 0.5 * 145);
  } finally {
    setServiceQueryForTests(null);
  }
});

test("listModels uses one BOM query; getPart and getModel are single-record reads", async function () {
  const MODEL_B = "88888888-8888-8888-8888-888888888888";
  let bomTenantQueries = 0;
  let bomByIdQueries = 0;
  let partListQueries = 0;
  let modelListQueries = 0;
  setServiceQueryForTests(
    fakeServiceSql(function (text) {
      if (/service_settings/.test(text)) {
        return [{ labor_rate: 145, labor_cost: 52, tax_rate: 0.07, target_margin: 0.5 }];
      }
      if (/FROM public.service_parts p WHERE p.tenant_id = \$1::uuid AND p.deleted_at IS NULL AND \(\$2::text/.test(text)) {
        partListQueries += 1;
        return [];
      }
      if (/FROM public.service_equipment_models m WHERE m.tenant_id = \$1::uuid AND m.deleted_at IS NULL AND/.test(text)) {
        modelListQueries += 1;
        return [
          {
            id: MODEL,
            sku: "TC16-36",
            brand: "ThermaCore",
            name: "A",
            category: "Air conditioning",
            cost: 2150,
            price: 5400,
            install_hours: 8,
            warranty_text: null,
            active: true,
            external_ref: null,
            component_count: 1,
          },
          {
            id: MODEL_B,
            sku: "TC16-48",
            brand: "ThermaCore",
            name: "B",
            category: "Air conditioning",
            cost: 2400,
            price: 6200,
            install_hours: 9,
            warranty_text: null,
            active: true,
            external_ref: null,
            component_count: 0,
          },
        ];
      }
      if (/service_model_bom/.test(text) && /b.model_id = \$2::uuid/.test(text)) {
        bomByIdQueries += 1;
        return [
          {
            part_id: PART,
            qty: 1,
            sort_order: 0,
            sku: "CAP-455-440",
            name: "Dual run capacitor",
            price: 165,
            labor_hours: 0.5,
            unit: null,
          },
        ];
      }
      if (/service_model_bom/.test(text) && /JOIN public.service_parts/.test(text)) {
        bomTenantQueries += 1;
        return [
          {
            model_id: MODEL,
            part_id: PART,
            qty: 1,
            sort_order: 0,
            sku: "CAP-455-440",
            name: "Dual run capacitor",
            price: 165,
            labor_hours: 0.5,
            unit: null,
          },
        ];
      }
      if (/FROM public.service_parts p WHERE p.tenant_id = \$1::uuid AND p.id = \$2::uuid/.test(text)) {
        return [
          {
            id: PART,
            sku: "CAP-455-440",
            name: "Dual run capacitor",
            category: "Electrical",
            unit: null,
            cost: 14,
            price: 165,
            labor_hours: 0.5,
            warranty_months: 12,
            active: true,
            external_ref: null,
            used_in: "",
          },
        ];
      }
      if (/FROM public.service_equipment_models m WHERE m.tenant_id = \$1::uuid AND m.id = \$2::uuid/.test(text)) {
        return [
          {
            id: MODEL,
            sku: "TC16-36",
            brand: "ThermaCore",
            name: "A",
            category: "Air conditioning",
            cost: 2150,
            price: 5400,
            install_hours: 8,
            warranty_text: null,
            active: true,
            external_ref: null,
            component_count: 1,
          },
        ];
      }
      throw new Error("unexpected sql: " + text);
    })
  );
  try {
    const models = await listModels(TENANT);
    assert.equal(models.length, 2);
    assert.equal(bomTenantQueries, 1);
    assert.equal(bomByIdQueries, 0);
    const part = await getPart(TENANT, PART);
    assert.equal(part.id, PART);
    assert.equal(partListQueries, 0);
    const model = await getModel(TENANT, MODEL);
    assert.equal(model.id, MODEL);
    assert.equal(modelListQueries, 1);
    assert.equal(bomByIdQueries, 1);
  } finally {
    setServiceQueryForTests(null);
  }
});
