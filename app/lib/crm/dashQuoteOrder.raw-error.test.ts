import assert from "node:assert/strict";
import { test } from "node:test";
import { DASH_QUOTE_ORDER_FALLBACK, loadDashQuoteOrderPanel } from "./dashQuoteOrder";

const SENTINELS = [
  "canceling statement due to statement timeout",
  "connection refused",
  'invalid input syntax for type uuid: "zz_sentinel_c"',
  'duplicate key value violates unique constraint "crm_quotes_pkey"',
];

test("loadDashQuoteOrderPanel maps timeout, connection, uuid, and duplicate-key to fallback copy", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    for (let i = 0; i < SENTINELS.length; i++) {
      const raw = SENTINELS[i];
      const panel = await loadDashQuoteOrderPanel({
        tenantId: "00000000-0000-4000-8000-000000000001",
        scope: { role: "master", salesmanKeys: null, customerNums: null },
        owner: "Sb",
        lookupOwnerScope: async function () {
          throw new Error(raw);
        },
      });
      assert.equal(panel.ready, false);
      assert.equal(panel.error, DASH_QUOTE_ORDER_FALLBACK);
      assert.equal(panel.error.indexOf("timeout") < 0, true);
      assert.equal(panel.error.indexOf("connection") < 0, true);
      assert.equal(panel.error.indexOf("uuid") < 0, true);
      assert.equal(panel.error.indexOf("duplicate") < 0, true);
      assert.equal(panel.error.indexOf("zz_sentinel_c") < 0, true);
    }
  } finally {
    console.error = original;
  }
});
