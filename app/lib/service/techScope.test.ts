import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ServiceClientError } from "./db";
import { setServiceSqlForTests } from "./dSql";
import { TECH_FORBIDDEN } from "./jobsModel";
import {
  DENIED_OWN_JOB_TECH_ID,
  ownJobScope,
  pushOwnAssignedJob,
  pushOwnJobExists,
  requireOfficeOnly,
} from "./techScope";

afterEach(function () {
  setServiceSqlForTests(null);
});

test("requireOfficeOnly 403s technicians and lets office through", async function () {
  await requireOfficeOnly({ isMaster: true, serviceRole: "technician" });
  await requireOfficeOnly({ isMaster: false, serviceRole: "dispatcher" });
  await requireOfficeOnly({ isMaster: false, serviceRole: "office" });
  await requireOfficeOnly({ isMaster: false, serviceRole: "manager" });
  await requireOfficeOnly({ isMaster: false, serviceRole: "advisor" });
  try {
    await requireOfficeOnly({ isMaster: false, serviceRole: "technician" });
    assert.fail("expected 403");
  } catch (err) {
    assert.ok(err instanceof ServiceClientError);
    assert.equal(err.status, 403);
    assert.equal(err.publicMessage, TECH_FORBIDDEN.manage);
  }
});

test("ownJobScope is null for office and uses techId when present", async function () {
  setServiceSqlForTests(async function () {
    return [];
  });
  const office = await ownJobScope({
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "dispatcher",
    isMaster: false,
  });
  assert.equal(office.techId, null);
  setServiceSqlForTests(async function () {
    return [{ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", active: true, deleted_at: null, service_role: "technician" }];
  });
  const linked = await ownJobScope({
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "technician",
    isMaster: false,
    techId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  });
  assert.equal(linked.techId, "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
});

test("ownJobScope looks up technician by tenant + user_id", async function () {
  setServiceSqlForTests(async function (q, params) {
    assert.match(q, /service_technicians/);
    assert.match(q, /tenant_id/);
    assert.deepEqual(params, ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "11111111-1111-1111-1111-111111111111"]);
    return [{ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", active: true, deleted_at: null, service_role: "technician" }];
  });
  const scope = await ownJobScope({
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "technician",
    isMaster: false,
  });
  assert.equal(scope.techId, "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
});

test("Masters are never scoped even when linked to a technician row", async function () {
  setServiceSqlForTests(async function () {
    assert.fail("Masters must not look up a technician row");
    return [];
  });
  const scope = await ownJobScope({
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "technician",
    isMaster: true,
    techId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  });
  assert.equal(scope.techId, null);
  await requireOfficeOnly({
    isMaster: true,
    serviceRole: "technician",
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
  });
});

test("inactive technician-role row is denied", async function () {
  setServiceSqlForTests(async function () {
    return [{ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", active: false, deleted_at: null, service_role: "technician" }];
  });
  const actor = {
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "manager" as const,
    isMaster: false,
  };
  const scope = await ownJobScope(actor);
  assert.equal(scope.techId, DENIED_OWN_JOB_TECH_ID);
  try {
    await requireOfficeOnly(actor);
    assert.fail("expected 403");
  } catch (err) {
    assert.ok(err instanceof ServiceClientError);
    assert.equal(err.status, 403);
  }
});

test("soft-deleted technician-role row is denied", async function () {
  setServiceSqlForTests(async function () {
    return [
      {
        id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        active: true,
        deleted_at: "2026-01-01T00:00:00.000Z",
        service_role: "technician",
      },
    ];
  });
  const actor = {
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "technician" as const,
    isMaster: false,
    techId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  };
  const scope = await ownJobScope(actor);
  assert.equal(scope.techId, DENIED_OWN_JOB_TECH_ID);
  try {
    await requireOfficeOnly(actor);
    assert.fail("expected 403");
  } catch (err) {
    assert.ok(err instanceof ServiceClientError);
    assert.equal(err.status, 403);
  }
});

test("live office-role tech row passes requireOfficeOnly", async function () {
  setServiceSqlForTests(async function () {
    return [{ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", active: true, deleted_at: null, service_role: "office" }];
  });
  await requireOfficeOnly({
    isMaster: false,
    serviceRole: "office",
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
  });
});

test("live technician-role row wins over an inactive row for the same user", async function () {
  const liveId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  setServiceSqlForTests(async function (q) {
    assert.match(q, /ORDER BY CASE WHEN t\.deleted_at IS NULL AND t\.active THEN 0 ELSE 1 END/);
    return [{ id: liveId, active: true, deleted_at: null, service_role: "technician" }];
  });
  const scope = await ownJobScope({
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "technician",
    isMaster: false,
  });
  assert.equal(scope.techId, liveId);
});

test("technician actor with no linked row fails closed", async function () {
  setServiceSqlForTests(async function () {
    return [];
  });
  try {
    await ownJobScope({
      tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      userId: "11111111-1111-1111-1111-111111111111",
      serviceRole: "technician",
      isMaster: false,
    });
    assert.fail("expected 403");
  } catch (err) {
    assert.ok(err instanceof ServiceClientError);
    assert.equal(err.status, 403);
    assert.equal(err.publicMessage, TECH_FORBIDDEN.manage);
  }
});

test("pushOwnJobExists is a no-op for office and EXISTS for a tech", function () {
  const office: unknown[] = [1];
  assert.equal(pushOwnJobExists("e", null, office), "");
  assert.deepEqual(office, [1]);
  const tech: unknown[] = ["t", "e"];
  const sql = pushOwnJobExists("e", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", tech);
  assert.match(sql, /EXISTS/);
  assert.match(sql, /_own_job\.technician_id = \$3::uuid/);
  assert.match(sql, /_own_job\.tenant_id = e\.tenant_id/);
  assert.equal(tech[2], "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
  const joined: unknown[] = ["t"];
  const job = pushOwnAssignedJob("j", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", joined);
  assert.equal(job, " AND j.technician_id = $2::uuid");
});
