import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { D_IDS, openServicePglite, seedEst3101Catalog, seedEst3101Draft } from "./_d_pglite";
import { setServiceSqlForTests } from "./_d_server";
import { getEstimate, presentEstimate, signEstimate, snapshotEstimatePrices } from "./estimatesStore";

afterEach(function () {
  setServiceSqlForTests(null);
});

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

test("PGlite: EST-3101 draft live totals match prototype", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  const estimate = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  const repair = estimate.options.find(function (o) {
    return o.name === "Repair";
  });
  const major = estimate.options.find(function (o) {
    return o.name === "Major repair";
  });
  const replace = estimate.options.find(function (o) {
    return o.name === "Replace";
  });
  assert.ok(repair && major && replace);
  assert.equal(money(repair!.totals.total), 1323.55);
  assert.equal(money(major!.totals.total), 4291.4);
  assert.equal(money(replace!.totals.total), 6852.35);
});

test("mutation: pricebook edit after present does not change snapped totals", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const before = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  const repairBefore = before.options.find(function (o) {
    return o.name === "Repair";
  });
  assert.equal(money(repairBefore!.totals.total), 1323.55);
  assert.equal(before.status, "presented");
  assert.ok(repairBefore!.snappedAt);
  await sql`
    UPDATE public.service_parts
    SET price = price + 1000
    WHERE tenant_id = ${D_IDS.tenant}::uuid
  `;
  const after = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  const repairAfter = after.options.find(function (o) {
    return o.name === "Repair";
  });
  assert.equal(money(repairAfter!.totals.total), 1323.55);
  assert.equal(money(repairAfter!.lines[0].price.price), money(repairBefore!.lines[0].price.price));
});

test("sign stores signer name, time, and IP and keeps snapshot", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await snapshotEstimatePrices(D_IDS.tenant, D_IDS.estimate);
  const signed = await signEstimate(D_IDS.tenant, D_IDS.estimate, {
    optionId: D_IDS.optionRepair,
    signedBy: "Rosa Alvarez",
    agreed: true,
    ip: "203.0.113.44",
  });
  assert.equal(signed.status, "sold");
  assert.equal(signed.signedBy, "Rosa Alvarez");
  assert.equal(signed.signatureIp, "203.0.113.44");
  assert.ok(signed.signedAt);
  assert.equal(signed.soldOptionId, D_IDS.optionRepair);
  const repair = signed.options.find(function (o) {
    return o.id === D_IDS.optionRepair;
  });
  assert.equal(money(repair!.totals.total), 1323.55);
});

test("sign without agreement is 400", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await assert.rejects(
    function () {
      return signEstimate(D_IDS.tenant, D_IDS.estimate, {
        optionId: D_IDS.optionRepair,
        signedBy: "Rosa Alvarez",
        agreed: false,
      });
    },
    function (err: unknown) {
      return err instanceof Error && err.message === "Approval checkbox is required";
    }
  );
});
