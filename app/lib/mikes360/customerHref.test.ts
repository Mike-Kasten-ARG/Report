import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MIKES_360_CUSTOMER_HREF,
  MIKES_360_CUSTOMER_QUERY_PARAM,
  customer360Href,
  customer360Id,
} from "./customerHref";

test("Customer 360 deep links use the existing /mikes-360/customer?customer= contract", function () {
  assert.equal(MIKES_360_CUSTOMER_HREF, "/mikes-360/customer");
  assert.equal(MIKES_360_CUSTOMER_QUERY_PARAM, "customer");
  assert.equal(customer360Href({ customerKey: "1001" }), "/mikes-360/customer?customer=1001");
  assert.equal(customer360Href({ customer: "1001" }), "/mikes-360/customer?customer=1001");
  assert.equal(customer360Href("1001"), "/mikes-360/customer?customer=1001");
});

test("Letters can pass customerId; CollectionTask.id strips the cust: prefix", function () {
  assert.equal(customer360Href({ customerId: "C9" }), "/mikes-360/customer?customer=C9");
  assert.equal(customer360Href({ id: "cust:C1" }), "/mikes-360/customer?customer=C1");
  assert.equal(customer360Id({ customerKey: "C1", id: "cust:OTHER" }), "C1");
  assert.equal(customer360Href({ customerKey: "Acme / East" }), "/mikes-360/customer?customer=Acme%20%2F%20East");
});

test("empty or Unknown customer identity does not invent a 360 selection", function () {
  assert.equal(customer360Href(), "/mikes-360/customer");
  assert.equal(customer360Href({}), "/mikes-360/customer");
  assert.equal(customer360Href({ customerKey: "  " }), "/mikes-360/customer");
  assert.equal(customer360Href({ customerKey: "Unknown" }), "/mikes-360/customer");
  assert.equal(customer360Href({ id: "cust:Unknown" }), "/mikes-360/customer");
  assert.equal(customer360Id(null), "");
});
