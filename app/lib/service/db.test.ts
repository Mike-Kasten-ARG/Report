import test from "node:test";
import assert from "node:assert/strict";
import {
  SERVICE_SETUP_CODE,
  SERVICE_SETUP_COPY,
  ServiceSetupError,
  bool,
  dateOrNull,
  isServiceSetupSqlError,
  nextNumber,
  num,
  numOrNull,
  probeServiceSchema,
  resetServiceProbeCacheForTests,
  serviceClientError,
  serviceHttpResponse,
  serviceTenantSql,
  type ServiceSql,
} from "./db";
import { lookupServiceTech } from "./auth";

function pgErr(code: string, message = "raw driver text with secrets") {
  return Object.assign(new Error(message), { code: code });
}

test("serviceHttpResponse: client 4xx keeps curated text; setup → 503 curated; other → generic 500", async function () {
  const r400 = serviceHttpResponse(serviceClientError(400, "Customer is required"), "t");
  assert.equal(r400.status, 400);
  assert.deepEqual(await r400.json(), { error: "Customer is required" });
  for (const e of [new ServiceSetupError(["service_jobs"]), pgErr("42P01"), pgErr("42501")]) {
    const r = serviceHttpResponse(e, "t");
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { error: SERVICE_SETUP_COPY, code: SERVICE_SETUP_CODE });
  }
  const origError = console.error;
  console.error = function () {};
  try {
    const r500 = serviceHttpResponse(pgErr("23505"), "t");
    assert.equal(r500.status, 500);
    const body = await r500.json();
    assert.doesNotMatch(JSON.stringify(body), /raw driver text/);
  } finally {
    console.error = origError;
  }
});

test("probe lists unreadable tables, rethrows unexpected errors, caches only success", async function () {
  resetServiceProbeCacheForTests();
  let calls = 0;
  const missingJobs: ServiceSql = async function (q) {
    calls++;
    if (/service_jobs /.test(q)) throw pgErr("42P01");
    if (/service_payments /.test(q)) throw pgErr("42501");
    return [];
  };
  const st = await probeServiceSchema(missingJobs);
  assert.equal(st.ready, false);
  assert.deepEqual(st.missing.sort(), ["service_jobs", "service_payments"]);
  const ok: ServiceSql = async function () {
    calls++;
    return [];
  };
  assert.equal((await probeServiceSchema(ok)).ready, true);
  const before = calls;
  assert.equal((await probeServiceSchema(ok)).ready, true);
  assert.equal(calls, before, "cached after success");
  resetServiceProbeCacheForTests();
  const boom: ServiceSql = async function () {
    throw pgErr("08006");
  };
  await assert.rejects(probeServiceSchema(boom));
  resetServiceProbeCacheForTests();
});

test("probe SQL is SELECT 1 … LIMIT 0 only (no DDL)", async function () {
  resetServiceProbeCacheForTests();
  const seen: string[] = [];
  await probeServiceSchema(async function (q) {
    seen.push(q);
    return [];
  }, { fresh: true });
  for (const q of seen) assert.match(q, /^SELECT 1 FROM public\.service_[a-z_]+ LIMIT 0$/);
  resetServiceProbeCacheForTests();
});

test("nextNumber is one parameterized upsert scoped to the tenant", async function () {
  let seen: { q: string; p: unknown[] } | null = null;
  const v = await nextNumber(async function (q, p) {
    seen = { q: q, p: p || [] };
    return [{ value: "1001" }];
  }, "t-1", "job");
  assert.equal(v, 1001);
  assert.ok(seen);
  assert.match(seen!.q, /ON CONFLICT \(tenant_id, kind\) DO UPDATE/);
  assert.deepEqual(seen!.p, ["t-1", "job", 1001]);
});

test("lookupServiceTech: linked row → techId + role; missing table → null; bad user id → null", async function () {
  const T = "11111111-1111-4111-8111-111111111111";
  const U = "22222222-2222-4222-8222-222222222222";
  const linked = await lookupServiceTech(async function () {
    return [{ id: "tech-1", service_role: "technician" }];
  }, T, U);
  assert.deepEqual(linked, { techId: "tech-1", serviceRole: "technician" });
  assert.equal(await lookupServiceTech(async function () {
    throw pgErr("42P01");
  }, T, U), null);
  assert.equal(await lookupServiceTech(async function () {
    return [];
  }, T, "not-a-uuid"), null);
});

test("value helpers", function () {
  assert.equal(num("12.50"), 12.5);
  assert.equal(num(null), 0);
  assert.equal(numOrNull(""), null);
  assert.equal(bool("t"), true);
  assert.equal(bool(false), false);
  assert.equal(dateOrNull("2026-11-27T05:00:00Z"), "2026-11-27");
  assert.equal(isServiceSetupSqlError(pgErr("42703")), true);
  assert.equal(isServiceSetupSqlError(pgErr("23505")), false);
  assert.equal(serviceTenantSql("j", "$1"), "j.tenant_id = $1::uuid");
});
