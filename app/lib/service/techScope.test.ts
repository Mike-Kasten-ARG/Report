import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ServiceClientError } from "./db";
import { setServiceSqlForTests } from "./dSql";
import { TECH_FORBIDDEN } from "./jobsModel";
import { ownJobScope, pushOwnAssignedJob, pushOwnJobExists, requireOfficeOnly } from "./techScope";

afterEach(function () {
  setServiceSqlForTests(null);
});

test("requireOfficeOnly 403s technicians and lets office through", function () {
  requireOfficeOnly({ isMaster: true, serviceRole: "technician" });
  requireOfficeOnly({ isMaster: false, serviceRole: "dispatcher" });
  requireOfficeOnly({ isMaster: false, serviceRole: "office" });
  requireOfficeOnly({ isMaster: false, serviceRole: "manager" });
  requireOfficeOnly({ isMaster: false, serviceRole: "advisor" });
  try {
    requireOfficeOnly({ isMaster: false, serviceRole: "technician" });
    assert.fail("expected 403");
  } catch (err) {
    assert.ok(err instanceof ServiceClientError);
    assert.equal(err.status, 403);
    assert.equal(err.publicMessage, TECH_FORBIDDEN.manage);
  }
});

test("ownJobScope is null for office and uses techId when present", async function () {
  const office = await ownJobScope({
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "dispatcher",
    isMaster: false,
  });
  assert.equal(office.techId, null);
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
    return [{ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" }];
  });
  const scope = await ownJobScope({
    tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "11111111-1111-1111-1111-111111111111",
    serviceRole: "technician",
    isMaster: false,
  });
  assert.equal(scope.techId, "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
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
