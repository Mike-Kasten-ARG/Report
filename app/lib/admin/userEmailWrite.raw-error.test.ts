import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../http/internalError";
import { PUBLIC_SETUP_MESSAGE } from "../http/curatedRouteError";
import { UserEmailError, USER_EMAIL_IN_USE } from "../auth/userEmail";
import { clientError } from "../http/clientError";
import { SALESMAN_NEED_CODES, salesmanUnknownCodeMessage } from "../auth/salesmanFilter";
import { adminUserWriteErrorResponse } from "./userEmailWrite";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const PERMISSION = "permission denied for table users";

async function readJson(res: Response) {
  return res.json() as Promise<{ error?: string; code?: string }>;
}

afterEach(function () {
  // keep console spies local to each test
});

test("adminUserWriteErrorResponse keeps typed user-email and allowlisted 4xx", async function () {
  const invalid = await adminUserWriteErrorResponse(new UserEmailError(400, "Invalid email"), "Failed to create user");
  assert.equal(invalid.status, 400);
  assert.equal((await readJson(invalid)).error, "Invalid email");

  const inUse = await adminUserWriteErrorResponse(new UserEmailError(409, USER_EMAIL_IN_USE), "Failed to save email");
  assert.equal(inUse.status, 409);
  assert.equal((await readJson(inUse)).error, USER_EMAIL_IN_USE);

  const required = await adminUserWriteErrorResponse(new Error("Username is required"), "Failed to create user");
  assert.equal(required.status, 400);
  assert.equal((await readJson(required)).error, "Username is required");

  const missing = await adminUserWriteErrorResponse(new Error("User not found"), "Failed to update user");
  assert.equal(missing.status, 404);
  assert.equal((await readJson(missing)).error, "User not found");

  const needCodes = await adminUserWriteErrorResponse(clientError(400, SALESMAN_NEED_CODES), "Failed to update user");
  assert.equal(needCodes.status, 400);
  assert.equal((await readJson(needCodes)).error, SALESMAN_NEED_CODES);

  const unknownCode = await adminUserWriteErrorResponse(
    clientError(400, salesmanUnknownCodeMessage("ZZZ")),
    "Failed to update user"
  );
  assert.equal(unknownCode.status, 400);
  assert.equal((await readJson(unknownCode)).error, salesmanUnknownCodeMessage("ZZZ"));
});

test("adminUserWriteErrorResponse permission denied is curated 503, SQL sentinel is generic 500", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const setup = await adminUserWriteErrorResponse(new Error(PERMISSION), "Failed to create user");
    const setupBody = await readJson(setup);
    assert.equal(setup.status, 503);
    assert.equal(setupBody.error, PUBLIC_SETUP_MESSAGE);
    assert.equal(JSON.stringify(setupBody).indexOf("permission denied") < 0, true);
    assert.equal(JSON.stringify(setupBody).indexOf("users") < 0, true);

    const boom = await adminUserWriteErrorResponse(new Error(SENTINEL), "Failed to create user");
    const body = await readJson(boom);
    assert.equal(boom.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf("zz_sentinel_c") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("SELECT") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("Failed to create user") < 0, true);
  } finally {
    console.error = original;
  }
});
