import assert from "node:assert/strict";
import { test } from "node:test";
import { crmMasterClientErrorResponse } from "./crmMasterHttp";
import { managedTenantErrorResponse } from "./managedTenantHttp";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../http/internalError";

const SQL = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK at Object.query";

async function readJson(res: Response) {
  return res.json() as Promise<{ error?: string; code?: string }>;
}

test("crm master catch keeps validation 400s and hides SQL", async function () {
  const required = crmMasterClientErrorResponse(new Error("userId is required"), "master-settings/crm-salesman");
  const requiredBody = await readJson(required);
  assert.equal(required.status, 400);
  assert.equal(requiredBody.error, "userId is required");

  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const leaked = crmMasterClientErrorResponse(new Error(SQL), "master-settings/crm-salesman");
    const body = await readJson(leaked);
    assert.equal(leaked.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf(SQL) < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("managed tenant catch keeps curated 400s and hides SQL", async function () {
  const dup = managedTenantErrorResponse(
    new Error("A tenant with that company tag or slug already exists"),
    "admin/tenants"
  );
  const dupBody = await readJson(dup);
  assert.equal(dup.status, 400);
  assert.equal(dupBody.error, "A tenant with that company tag or slug already exists");

  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const leaked = managedTenantErrorResponse(new Error(SQL), "admin/tenants");
    const body = await readJson(leaked);
    assert.equal(leaked.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf(SQL) < 0, true);
  } finally {
    console.error = original;
  }
});
