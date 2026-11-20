import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COLLECTIONS_GENERIC_SETUP,
  collectionsClientError,
  collectionsHttpResponse,
  isCollectionsClientError,
} from "./httpError";
import { prepareHttpsLogoUrl, prepareUploadedLogo } from "./logoUpload";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../http/internalError";

const SQL = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK at Object.query";
const DUP = "A letter type with that key already exists.";
const LOGO = "Logo image could not be read. Try a simpler PNG or JPEG.";

async function readJson(res: Response) {
  return res.json() as Promise<{ error?: string; code?: string; ok?: boolean }>;
}

test("collectionsHttpResponse keeps curated letter-type and logo 4xx text", async function () {
  const dup = collectionsHttpResponse(collectionsClientError(400, DUP), "collections/letter-types", {
    okFalse: true,
  });
  const dupBody = await readJson(dup);
  assert.equal(dup.status, 400);
  assert.equal(dupBody.error, DUP);
  assert.equal(dupBody.ok, false);
  assert.equal(JSON.stringify(dupBody).indexOf(SQL) < 0, true);

  const logo = collectionsHttpResponse(collectionsClientError(400, LOGO), "collections/customer-logos");
  const logoBody = await readJson(logo);
  assert.equal(logo.status, 400);
  assert.equal(logoBody.error, LOGO);
});

test("collectionsHttpResponse never returns an SQL sentinel", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = collectionsHttpResponse(new Error(SQL), "collections/letter-types", { okFalse: true });
    const body = await readJson(res);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf(SQL) < 0, true);
    assert.equal(JSON.stringify(body).indexOf("nte_invoice_h") < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("unreadable logo bytes throw a typed 400, not a generic Error", async function () {
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const garbage = Buffer.concat([pngSig, Buffer.alloc(32, 1)]);
  await assert.rejects(
    function () {
      return prepareUploadedLogo({
        tenantId: "t1",
        customerId: "C9",
        bytes: garbage,
        filename: "bad.png",
        contentType: "image/png",
      });
    },
    function (err: unknown) {
      assert.equal(isCollectionsClientError(err), true);
      if (isCollectionsClientError(err)) {
        assert.equal(err.status, 400);
        assert.equal(err.message, LOGO);
      }
      return true;
    }
  );
  try {
    prepareHttpsLogoUrl("not-a-url");
    assert.fail("expected https URL validation");
  } catch (err) {
    assert.equal(isCollectionsClientError(err), true);
    if (isCollectionsClientError(err)) {
      assert.equal(err.status, 400);
      assert.equal(err.message, "Paste an https:// image URL.");
    }
  }
});

test("collectionsHttpResponse 503 setup copy never includes appended SQL", async function () {
  const sql =
    'TODO(backend): GRANT SELECT/INSERT on collection_promises. relation "x" does not exist SELECT amount, customerId FROM collection_promises WHERE 1=1';
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = collectionsHttpResponse(new Error(sql), "collections/promises");
    const body = await readJson(res);
    assert.equal(res.status, 503);
    assert.equal(body.error, COLLECTIONS_GENERIC_SETUP);
    assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("SELECT amount") < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("collectionsHttpResponse uses generic 500 copy for connection and syntax errors", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const conn = collectionsHttpResponse(new Error("Connection terminated unexpectedly"), "collections/letters/sends");
    const connBody = await readJson(conn);
    assert.equal(conn.status, 500);
    assert.equal(connBody.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(connBody.code, INTERNAL_ERROR_CODE);
    assert.notEqual(connBody.error, COLLECTIONS_GENERIC_SETUP);
    assert.equal(JSON.stringify(connBody).indexOf("Connection terminated") < 0, true);

    const syn = collectionsHttpResponse(new Error('syntax error at or near "SELECT"'), "collections/assignments");
    const synBody = await readJson(syn);
    assert.equal(syn.status, 500);
    assert.equal(synBody.error, INTERNAL_ERROR_MESSAGE);
    assert.notEqual(synBody.error, COLLECTIONS_GENERIC_SETUP);
    assert.equal(JSON.stringify(synBody).indexOf("syntax error") < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("collectionsHttpResponse does not treat raw DB text as a 400", async function () {
  const leak =
    'null value in column "customerId" violates not-null constraint DETAIL: Fail amount required';
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = collectionsHttpResponse(new Error(leak), "collections/promises");
    const body = await readJson(res);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf("customerId") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("amount required") < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});
