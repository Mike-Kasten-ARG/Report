import assert from "node:assert/strict";
import { test } from "node:test";
import { filterParams, scopedRequest } from "./assemble";

test("scopedRequest forwards ?tenant= so 360 panels stay on the selected tenant", function () {
  const inbound = new Request("http://local.test/api/mikes-360/customer?tenant=cpg&customer=0001677");
  const inner = scopedRequest(inbound, "/api/kpis", {
    year: "2026",
    month: "10",
    salesman: "",
    branch: "",
  });
  const url = new URL(inner.url);
  assert.equal(url.searchParams.get("tenant"), "cpg");
  assert.equal(url.searchParams.get("year"), "2026");
});

test("filterParams stamps filters.tenant", function () {
  const params = filterParams({
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
    tenant: "bf",
  });
  assert.equal(params.get("tenant"), "bf");
});
