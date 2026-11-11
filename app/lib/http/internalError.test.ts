import assert from "node:assert/strict";
import { test } from "node:test";
import { TenantAuthError } from "../auth/tenantAuthError";
import {
  FORBIDDEN_TENANT,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_CODE,
  PICK_ONE_TENANT_STATUS,
  TENANT_NOT_IN_MEMBERSHIPS,
} from "../tenantScopeConstants";
import { internalErrorResponse, INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "./internalError";

const LEAK = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK at Object.query";

async function readJson(res: Response) {
  return res.json() as Promise<{ error?: string; code?: string }>;
}

test("unexpected errors become 500 with a generic body and are logged", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = internalErrorResponse(new Error(LEAK), "invoice/voided");
    const body = await readJson(res);
    assert.equal(res.status, 500);
    assert.deepEqual(body, { error: INTERNAL_ERROR_MESSAGE, code: INTERNAL_ERROR_CODE });
    assert.equal(JSON.stringify(body).indexOf(LEAK) < 0, true);
    assert.equal(JSON.stringify(body).indexOf("nte_invoice_h") < 0, true);
    assert.ok(logged.length >= 1);
    assert.equal(String(logged[0]).indexOf("invoice/voided") >= 0, true);
    assert.equal(String(logged[0]).indexOf(LEAK) >= 0, true);
  } finally {
    console.error = original;
  }
});

test("non-Error throws still become a generic 500", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = internalErrorResponse(LEAK, "api");
    const body = await readJson(res);
    assert.equal(res.status, 500);
    assert.deepEqual(body, { error: INTERNAL_ERROR_MESSAGE, code: INTERNAL_ERROR_CODE });
    assert.equal(JSON.stringify(body).indexOf(LEAK) < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("TenantAuthError Pick-one stays 400 with the standard body", async function () {
  const original = console.error;
  let logged = 0;
  console.error = function () {
    logged += 1;
  };
  try {
    const res = internalErrorResponse(new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT));
    const body = await readJson(res);
    assert.equal(res.status, PICK_ONE_TENANT_STATUS);
    assert.equal(body.error, PICK_ONE_TENANT);
    assert.equal(body.code, PICK_ONE_TENANT_CODE);
    assert.equal(logged, 0);
  } finally {
    console.error = original;
  }
});

test("a thrown Pick-one string stays 400", async function () {
  const res = internalErrorResponse(PICK_ONE_TENANT);
  const body = await readJson(res);
  assert.equal(res.status, PICK_ONE_TENANT_STATUS);
  assert.equal(body.error, PICK_ONE_TENANT);
  assert.equal(body.code, PICK_ONE_TENANT_CODE);
});

test("other TenantAuthError values pass through unchanged", async function () {
  const original = console.error;
  let logged = 0;
  console.error = function () {
    logged += 1;
  };
  try {
    const forbidden = internalErrorResponse(new TenantAuthError(403, FORBIDDEN_TENANT));
    const forbiddenBody = await readJson(forbidden);
    assert.equal(forbidden.status, 403);
    assert.deepEqual(forbiddenBody, { error: FORBIDDEN_TENANT });

    const missing = internalErrorResponse(new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS));
    const missingBody = await readJson(missing);
    assert.equal(missing.status, 403);
    assert.deepEqual(missingBody, { error: TENANT_NOT_IN_MEMBERSHIPS });
    assert.equal(logged, 0);
  } finally {
    console.error = original;
  }
});
