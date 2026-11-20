import assert from "node:assert/strict";
import { test } from "node:test";
import { clientError } from "../http/clientError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../http/internalError";
import { crmActivityHttpResponse, crmContactsHttpResponse, crmHttpResponse } from "./httpError";

test("crmActivityHttpResponse allowlisted ClientError 4xx returns curated copy", async function () {
  const badId = crmActivityHttpResponse(clientError(400, "entityId is invalid"), "crm/activity");
  const badIdBody = await badId.json();
  assert.equal(badId.status, 400);
  assert.equal(badIdBody.error, "entityId is invalid");

  const mismatch = crmActivityHttpResponse(
    clientError(400, "Account does not match contact"),
    "crm/activity"
  );
  const mismatchBody = await mismatch.json();
  assert.equal(mismatch.status, 400);
  assert.equal(mismatchBody.error, "Account does not match contact");

  const badType = crmActivityHttpResponse(
    clientError(400, "entityType must be account, contact, or opportunity"),
    "crm/activity"
  );
  const badTypeBody = await badType.json();
  assert.equal(badType.status, 400);
  assert.equal(badTypeBody.error, "entityType must be account, contact, or opportunity");

  const missing = crmActivityHttpResponse(clientError(404, "Account not found"), "crm/activity");
  const missingBody = await missing.json();
  assert.equal(missing.status, 404);
  assert.equal(missingBody.error, "Account not found");
});

test("crmHttpResponse ClientError with driver text stays generic 500", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const res = crmActivityHttpResponse(
      clientError(400, 'invalid input syntax for type uuid: "1001" zz_sentinel_c'),
      "crm/activity"
    );
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("invalid input syntax") < 0, true);
    assert.equal(dumped.indexOf("1001") < 0, true);
  } finally {
    console.error = original;
  }
});

test("crmHttpResponse does not pass through ClientError unless the message is allowlisted", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const res = crmHttpResponse(clientError(400, "entityId is invalid"), "crm/other");
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf("entityId is invalid") < 0, true);
  } finally {
    console.error = original;
  }
});

test("crmHttpResponse allowlists ClientError 400 scope is required without a route client400 set", async function () {
  const res = crmHttpResponse(clientError(400, "scope is required"), "crm/accounts/id");
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "scope is required");
});

test("crmContactsHttpResponse early-returns ClientError 400 scope is required instead of 500", async function () {
  const res = crmContactsHttpResponse(clientError(400, "scope is required"), "crm/contacts/id");
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "scope is required");
});
