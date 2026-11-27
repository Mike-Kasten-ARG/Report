import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertServiceSqlBinds,
  fakeServiceSql,
  setServiceQueryForTests,
} from "./b/storeSql";
import {
  createCustomerQuery,
  createEquipmentQuery,
  createLocationQuery,
  findLocationByAddressQuery,
  deleteCustomerQuery,
  deleteEquipmentQuery,
  deleteLocationQuery,
  equipmentEstimatesQuery,
  equipmentJobsQuery,
  equipmentLocationJobsQuery,
  restoreCustomerQuery,
  getCustomerQuery,
  getEquipmentQuery,
  listCustomers,
  listCustomersQuery,
  listEquipmentQuery,
  listLocationsQuery,
  updateCustomerQuery,
  updateEquipmentQuery,
  updateLocationQuery,
} from "./customersStore";

const TENANT = "11111111-1111-1111-1111-111111111111";
const CUST = "22222222-2222-2222-2222-222222222222";
const LOC = "33333333-3333-3333-3333-333333333333";
const EQ = "44444444-4444-4444-4444-444444444444";

function check(q: { text: string; values: unknown[] }) {
  assertServiceSqlBinds(q.text, q.values);
  assert.match(q.text, /tenant_id/);
  assert.match(q.text, /\$1::uuid/);
  if (!/\bINSERT\b/i.test(q.text)) {
    assert.match(q.text, /tenant_id = \$1::uuid/);
  }
}

test("customer/location/equipment SQL references every typed $n and scopes tenant_id", function () {
  check(listCustomersQuery(TENANT, { q: "rosa", type: "Residential", limit: 50 }));
  check(getCustomerQuery(TENANT, CUST));
  check(listLocationsQuery(TENANT, CUST));
  check(listEquipmentQuery(TENANT, { locationId: LOC, customerId: CUST }));
  check(getEquipmentQuery(TENANT, EQ));
  check(equipmentJobsQuery(TENANT, EQ, LOC));
  check(equipmentLocationJobsQuery(TENANT, LOC, EQ));
  check(equipmentEstimatesQuery(TENANT, EQ));
  assert.match(equipmentJobsQuery(TENANT, EQ).text, /installed_equipment_id/);
  assert.match(equipmentLocationJobsQuery(TENANT, LOC, EQ).text, /NOT EXISTS/);
  assert.match(listCustomersQuery(TENANT, { q: "rosa%" }).text, /ESCAPE/);
  check(
    createCustomerQuery(TENANT, {
      number: 1001,
      name: "Rosa",
      customerType: "Residential",
      phone: "555",
      email: "a@b.c",
      billingAddress: "1 Main",
      billingCity: "Town",
      billingState: "NY",
      billingZip: "10001",
      customerSince: 2019,
      notes: null,
      doNotService: false,
      externalRef: "ST-1",
      createdBy: "mike",
    })
  );
  check(
    updateCustomerQuery(TENANT, CUST, {
      name: "Rosa",
      customerType: "Residential",
      phone: null,
      email: null,
      billingAddress: null,
      billingCity: null,
      billingState: null,
      billingZip: null,
      customerSince: null,
      notes: null,
      doNotService: false,
      externalRef: null,
    })
  );
  const deleteCustomerSql = deleteCustomerQuery(TENANT, CUST);
  check(deleteCustomerSql);
  assert.match(deleteCustomerSql.text, /^WITH /);
  assert.match(deleteCustomerSql.text, /service_locations/);
  assert.match(deleteCustomerSql.text, /service_installed_equipment/);
  const locInsert = createLocationQuery(TENANT, {
    customerId: CUST,
    label: "Home",
    address: "418 Birchwood Ln",
    city: "Maple Grove",
    state: "NY",
    zip: "10001",
    accessNotes: null,
    isPrimary: true,
    externalRef: "L1",
  });
  check(locInsert);
  assert.match(locInsert.text, /FROM public\.service_customers c/);
  assert.match(locInsert.text, /c\.tenant_id = \$1::uuid/);
  assert.doesNotMatch(locInsert.text, /\bVALUES\b/);
  check(
    updateLocationQuery(TENANT, LOC, {
      label: "Home",
      address: "418 Birchwood Ln",
      city: "Maple Grove",
      state: "NY",
      zip: "10001",
      accessNotes: null,
      isPrimary: true,
      externalRef: "L1",
    })
  );
  const deleteLocationSql = deleteLocationQuery(TENANT, LOC);
  check(deleteLocationSql);
  assert.match(deleteLocationSql.text, /^WITH /);
  assert.match(deleteLocationSql.text, /service_installed_equipment/);
  const eqInsert = createEquipmentQuery(TENANT, {
    locationId: LOC,
    modelId: null,
    description: "Furnace",
    installYear: 2014,
    serial: "ABC",
    whereInstalled: "Basement",
    warrantyExpires: null,
    notes: null,
    externalRef: "E1",
  });
  check(eqInsert);
  assert.match(eqInsert.text, /FROM public\.service_locations loc/);
  assert.match(eqInsert.text, /loc\.tenant_id = \$1::uuid/);
  assert.match(eqInsert.text, /LEFT JOIN public\.service_equipment_models m/);
  assert.doesNotMatch(eqInsert.text, /\bVALUES\b/);
  const zipMatch = findLocationByAddressQuery(TENANT, CUST, "418 Birchwood Ln", "");
  check(zipMatch);
  assert.match(zipMatch.text, /\$4::text = '' OR coalesce\(trim\(zip\), ''\) = '' OR coalesce\(trim\(zip\), ''\) = \$4::text/);
  const eqUpdate = updateEquipmentQuery(TENANT, EQ, {
    locationId: LOC,
    modelId: null,
    description: "Furnace",
    installYear: 2014,
    serial: "ABC",
    whereInstalled: "Basement",
    warrantyExpires: null,
    notes: null,
    externalRef: "E1",
  });
  check(eqUpdate);
  assert.match(eqUpdate.text, /EXISTS \(SELECT 1 FROM public\.service_locations loc/);
  assert.match(eqUpdate.text, /EXISTS \(SELECT 1 FROM public\.service_equipment_models m/);
  check(deleteEquipmentQuery(TENANT, EQ));
  const restoreSql = restoreCustomerQuery(TENANT, CUST, {
    name: "Rosa",
    customerType: "Residential",
    phone: null,
    email: null,
    billingAddress: null,
    billingCity: null,
    billingState: null,
    billingZip: null,
    customerSince: null,
    notes: null,
    doNotService: false,
    externalRef: "ST-1",
  });
  check(restoreSql);
  assert.match(restoreSql.text, /^WITH /);
  assert.match(restoreSql.text, /service_locations/);
});

test("garbage locationId does not list the whole tenant", function () {
  assert.throws(
    function () {
      listEquipmentQuery(TENANT, { locationId: "not-a-uuid" });
    },
    /Location is required/
  );
});

test("listCustomers fake sql is tenant-scoped and typed", async function () {
  setServiceQueryForTests(
    fakeServiceSql(function (text, values) {
      assert.equal(values[0], TENANT);
      assert.match(text, /tenant_id = \$1::uuid/);
      if (/FROM public\.service_settings/.test(text)) return [];
      return [
        {
          id: CUST,
          number: 1001,
          name: "Rosa Alvarez",
          customer_type: "Residential",
          phone: "(555) 201-4410",
          email: "rosa@example.com",
          customer_since: 2019,
          do_not_service: false,
          external_ref: "C1",
          member: true,
          primary_address: "418 Birchwood Ln",
          primary_city: "Maple Grove",
          location_count: 1,
          equipment_count: 2,
          balance: 0,
        },
      ];
    })
  );
  try {
    const rows = await listCustomers(TENANT, { q: "rosa" });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, "Rosa Alvarez");
    assert.equal(rows[0].member, true);
    assert.equal(rows[0].locationCount, 1);
  } finally {
    setServiceQueryForTests(null);
  }
});
