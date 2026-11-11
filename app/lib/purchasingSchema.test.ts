import test from "node:test";
import assert from "node:assert/strict";
import { mapPoDetailFields, poLineOpenExtSql, sqlWhse } from "./purchasingSchema";

test("warehouse SQL does not use a $ end-anchor", function () {
  const sql = sqlWhse('h."whse"');
  assert.equal(sql.indexOf("$"), -1);
  assert.equal(sql.indexOf("!~ '[^0-9]'") > 0, true);
  assert.equal(sql.indexOf("Unknown") > 0, true);
});

test("mapPoDetailFields reads live nte_po_d names onto qty open / product / price", function () {
  const d = mapPoDetailFields([
    "tenant_id",
    "po_num",
    "product",
    "qty",
    "actbal_due",
    "net_price",
    "price_method",
    "line_comp",
    "line_cnt",
    "est_del_date",
    "loaded_at",
  ]);
  assert.equal(d.qtyOpen, "actbal_due");
  assert.equal(d.prod, "product");
  assert.equal(d.price, "net_price");
  assert.equal(d.ext, null);
  assert.equal(d.lineNum, "line_cnt");
  assert.match(poLineOpenExtSql('d."actbal_due"', null, 'd."net_price"'), /\*/);
});
