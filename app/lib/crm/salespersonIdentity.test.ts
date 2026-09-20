import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_REP_IDENTITY_SEEDS,
  buildRepIdentityIndex,
  coachingIdentityTenantTag,
  coachingRepIdentitySeeds,
  identityKey,
  resolveRepIdentity,
  rollupCoverageByOwner,
} from "./salespersonIdentity";

test("YB tenant seed maps yb / CT / H to one cluster", function () {
  assert.ok(CRM_REP_IDENTITY_SEEDS.length >= 1);
  const seeds = coachingRepIdentitySeeds("yb");
  assert.equal(seeds.length, 1);
  const aliasKeys = seeds[0].aliases.map(function (row) {
    return identityKey(row);
  });
  assert.ok(aliasKeys.indexOf("yb") >= 0);
  assert.ok(aliasKeys.indexOf("ct") >= 0);
  assert.ok(aliasKeys.indexOf("h") >= 0);
  assert.equal(coachingRepIdentitySeeds("mg").length, 0);
  assert.equal(coachingIdentityTenantTag({ tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b" }), "yb");
});

test("crm_user_salesman userId is canonical across slsman aliases", function () {
  const index = buildRepIdentityIndex({
    salespeople: [{ userId: "u-1", username: "chris", slsman: ["CT", "H"] }],
    seeds: [],
  });
  const fromCt = resolveRepIdentity(index, "ct");
  const fromH = resolveRepIdentity(index, "H");
  const fromUser = resolveRepIdentity(index, "u-1");
  assert.equal(fromCt.key, fromH.key);
  assert.equal(fromCt.key, fromUser.key);
  assert.equal(fromCt.username, "chris");
  assert.deepEqual(fromCt.slsman, ["CT", "H"]);
});

test("explicit alias seed merges split identity rows onto one owner", function () {
  const index = buildRepIdentityIndex({
    salespeople: [
      { userId: "u-yb", username: "yb", slsman: ["yb"] },
      { userId: "u-ct", username: "ct-login", slsman: ["CT"] },
      { userId: "u-h", username: "h-login", slsman: ["H"] },
    ],
    seeds: coachingRepIdentitySeeds("yb"),
  });
  const yb = resolveRepIdentity(index, "yb");
  const ct = resolveRepIdentity(index, "CT");
  const h = resolveRepIdentity(index, "H");
  assert.equal(yb.key, ct.key);
  assert.equal(ct.key, h.key);
  assert.equal(ct.owner, "CT");
  const coverage = rollupCoverageByOwner(
    [
      { owner: "yb", count: 1, amount: 100, weighted: 20 },
      { owner: "H", count: 2, amount: 400, weighted: 80 },
      { owner: "CT", count: 1, amount: 50, weighted: 10 },
    ],
    index
  );
  assert.equal(coverage.length, 1);
  assert.equal(coverage[0].owner, "CT");
  assert.equal(coverage[0].count, 4);
  assert.equal(coverage[0].amount, 550);
});

test("unmapped owners stay their own row", function () {
  const index = buildRepIdentityIndex({
    salespeople: [{ userId: "u-1", username: "pat", slsman: ["H"] }],
    seeds: [],
  });
  const other = resolveRepIdentity(index, "Sb");
  assert.equal(other.owner, "Sb");
  assert.notEqual(other.key, resolveRepIdentity(index, "H").key);
});
