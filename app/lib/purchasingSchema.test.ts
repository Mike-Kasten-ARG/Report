import test from "node:test";
import assert from "node:assert/strict";
import { sqlWhse } from "./purchasingSchema";

test("warehouse SQL does not use a $ end-anchor", function () {
  const sql = sqlWhse('h."whse"');
  assert.equal(sql.indexOf("$"), -1);
  assert.equal(sql.indexOf("!~ '[^0-9]'") > 0, true);
  assert.equal(sql.indexOf("Unknown") > 0, true);
});
