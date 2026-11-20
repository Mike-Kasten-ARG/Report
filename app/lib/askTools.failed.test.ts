import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { GL_ROLE_DENIED } from "./glAccess";
import { PICK_ONE_COMPANY, PICK_ONE_TENANT } from "./tenantScopeConstants";
import { askFailedError } from "./askTools";

const here = dirname(fileURLToPath(import.meta.url));
const SQL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';

test("askFailedError keeps allowlisted auth copy and drops driver text", function () {
  assert.equal(askFailedError(new Error(PICK_ONE_TENANT), "Customer 360 failed"), PICK_ONE_TENANT);
  assert.equal(askFailedError(PICK_ONE_COMPANY, "Customer 360 failed"), PICK_ONE_TENANT);
  assert.equal(askFailedError("Select a tenant", "Customer 360 failed"), "Select a tenant");
  assert.equal(askFailedError(GL_ROLE_DENIED, "Customer 360 failed"), GL_ROLE_DENIED);
  assert.equal(askFailedError("Forbidden", "Customer 360 failed"), "Forbidden");
  assert.equal(askFailedError("Unauthorized", "Customer 360 failed"), "Unauthorized");
  assert.equal(askFailedError(new Error(SQL), "Customer 360 failed"), "Customer 360 failed");
  assert.equal(askFailedError(SQL, "Customer 360 failed"), "Customer 360 failed");
  assert.equal(String(askFailedError(new Error(SQL), "Customer 360 failed")).indexOf("zz_sentinel") < 0, true);
  assert.equal(askFailedError("Open orders and quotes failed", "Request failed"), "Open orders and quotes failed");
});

test("ask tool catches pass the error object, not e.message", function () {
  const src = readFileSync(join(here, "askTools.ts"), "utf8");
  assert.match(src, /export function askFailedError/);
  assert.doesNotMatch(src, /failed\(e && e\.message \? String\(e\.message\)/);
  assert.doesNotMatch(src, /failed\(e\.message/);
  assert.match(src, /return failed\(e, "Customer 360 failed"\)/);
  assert.match(src, /ok: false, error: askFailedError\(e, "Tool failed"\)|askFailedError\(e, "Request failed"\)/);
});
