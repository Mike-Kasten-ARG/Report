import test from "node:test";
import assert from "node:assert/strict";
import { pickPoDetailFields, poDetailOpenExtSql, sqlWhse } from "./purchasingSchema";

test("warehouse SQL does not use a $ end-anchor", function () {
  const sql = sqlWhse('h."whse"');
  assert.equal(sql.indexOf("$"), -1);
  assert.equal(sql.indexOf("!~ '[^0-9]'") > 0, true);
  assert.equal(sql.indexOf("Unknown") > 0, true);
});

test("nte_po_d qty open is actbal_due and open ext is qty × net_price when LINE.EXT is absent", function () {
  const fields = pickPoDetailFields(["po_num", "product", "qty", "actbal_due", "net_price", "line_cnt"]);
  assert.equal(fields.qtyOpen, "actbal_due");
  assert.equal(fields.prod, "product");
  assert.equal(fields.price, "net_price");
  assert.equal(fields.ext, null);
  const extSql = poDetailOpenExtSql("d." + JSON.stringify(fields.qtyOpen), "d." + JSON.stringify(fields.price), null);
  assert.match(extSql, /actbal_due/);
  assert.match(extSql, /net_price/);
});
