import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isPickOneTenantError,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_CODE,
  PICK_ONE_TENANT_STATUS,
  pickOneTenantResponseBody,
  tenantContextReady,
} from "./tenantScopeConstants";

test("isPickOneTenantError matches the standard message, code, and body shape", function () {
  assert.equal(isPickOneTenantError(PICK_ONE_TENANT), true);
  assert.equal(isPickOneTenantError("API Error: " + PICK_ONE_TENANT), true);
  assert.equal(isPickOneTenantError("Pick one company"), true);
  assert.equal(isPickOneTenantError({ error: PICK_ONE_TENANT }), true);
  assert.equal(isPickOneTenantError({ error: PICK_ONE_TENANT, code: PICK_ONE_TENANT_CODE }), true);
  assert.equal(isPickOneTenantError({ code: PICK_ONE_TENANT_CODE }), true);
  assert.equal(isPickOneTenantError(pickOneTenantResponseBody()), true);
  assert.equal(isPickOneTenantError(PICK_ONE_TENANT_CODE), true);
  assert.equal(isPickOneTenantError("Failed to fetch data"), false);
  assert.equal(isPickOneTenantError("Forbidden"), false);
  assert.equal(isPickOneTenantError({ error: "Forbidden" }), false);
  assert.equal(isPickOneTenantError(null), false);
  assert.equal(isPickOneTenantError(undefined), false);
});

test("pickOneTenantResponseBody is the standard 400 Pick one tenant payload", function () {
  assert.deepEqual(pickOneTenantResponseBody(), {
    error: PICK_ONE_TENANT,
    code: PICK_ONE_TENANT_CODE,
  });
  assert.equal(PICK_ONE_TENANT_STATUS, 400);
  assert.equal(PICK_ONE_TENANT, "Pick one tenant");
  assert.equal(PICK_ONE_TENANT_CODE, "PICK_ONE_TENANT");
  assert.equal(tenantContextReady("loading", ""), false);
  assert.equal(tenantContextReady("loading", "st_cpg"), true);
  assert.equal(tenantContextReady("authenticated", ""), true);
});
