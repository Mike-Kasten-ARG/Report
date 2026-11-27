import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SERVICE_GENERIC_SETUP,
  SERVICE_SETUP_TODO,
  assertServiceSqlBinds,
  nextNumberQuery,
  serviceClientError,
  serviceHttpResponse,
  sqlPlaceholders,
} from "./_b_contract_shim";
import { SERVICE_HREF } from "./_b_routes";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../http/internalError";

async function readJson(res: Response) {
  return res.json() as Promise<{ error?: string; code?: string }>;
}

test("service route constants stay under /service", function () {
  assert.equal(SERVICE_HREF, "/service");
});

test("nextNumber SQL references every $n with a type", function () {
  const q = nextNumberQuery("11111111-1111-1111-1111-111111111111", "customer");
  assertServiceSqlBinds(q.text, q.values);
  assert.deepEqual(sqlPlaceholders(q.text), [1, 2, 3]);
  assert.match(q.text, /\$1::uuid/);
  assert.match(q.text, /\$2::text/);
  assert.match(q.text, /\$3::bigint/);
});

test("serviceHttpResponse maps typed 4xx and never leaks SQL", async function () {
  const bad = serviceHttpResponse(serviceClientError(400, "Name is required"), "service/customers");
  const badBody = await readJson(bad);
  assert.equal(bad.status, 400);
  assert.equal(badBody.error, "Name is required");

  const sql = "relation public.service_customers does not exist LEAK-SQL-STACK";
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const setup = serviceHttpResponse(new Error(SERVICE_SETUP_TODO), "service/customers");
    const setupBody = await readJson(setup);
    assert.equal(setup.status, 503);
    assert.equal(setupBody.error, SERVICE_GENERIC_SETUP);
    assert.equal(JSON.stringify(setupBody).indexOf("TODO(backend)") < 0, true);

    const leak = serviceHttpResponse(new Error(sql), "service/customers");
    const leakBody = await readJson(leak);
    assert.equal(leak.status, 503);
    assert.equal(leakBody.error, SERVICE_GENERIC_SETUP);
    assert.equal(JSON.stringify(leakBody).indexOf("service_customers") < 0, true);

    const boom = serviceHttpResponse(new Error("unexpected boom"), "service/customers");
    const boomBody = await readJson(boom);
    assert.equal(boom.status, 500);
    assert.equal(boomBody.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(boomBody.code, INTERNAL_ERROR_CODE);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("untyped leftover $n fails 42P18 before a statement would run", function () {
  assert.throws(
    function () {
      assertServiceSqlBinds("SELECT $1::uuid, $3::text", ["a", "b", "c"]);
    },
    function (err: unknown) {
      assert.match(String((err as Error).message), /parameter \$2/);
      return true;
    }
  );
});
