import assert from "node:assert/strict";
import { test } from "node:test";
import { askSessionScopeKey } from "../ask/history";
import {
  askSendHistoryCounts,
  noTenantMasterAskSendPreview,
  noTenantMasterAskSendSelection,
  noTenantMasterDroppedTurnsNote,
} from "./historyPreview";
import { ASK_SEND_SELECT_TENANT_HINT } from "./types";

const EMPTY_KEY = askSessionScopeKey(null, "all");

test("dropped-turn copy is singular and plural with the real count", function () {
  assert.equal(noTenantMasterDroppedTurnsNote(0), "");
  assert.equal(noTenantMasterDroppedTurnsNote(1), "1 tenant turn left out — select a tenant to include them");
  assert.equal(
    noTenantMasterDroppedTurnsNote(2),
    "2 tenant turns left out — select a tenant to include them"
  );
});

test("no-tenant Master preview counts dropped vs kept with the #430 helper", function () {
  const history = [
    { role: "user", content: "CPG Q", tenantId: "cpg", salesman: "all" },
    { role: "assistant", content: "CPG SECRET", tenantId: "cpg", salesman: "all" },
    { role: "assistant", content: "untagged" },
    { role: "user", content: "hello", scopeKey: EMPTY_KEY },
    { role: "assistant", content: "safe", scopeKey: EMPTY_KEY },
  ];
  const preview = noTenantMasterAskSendPreview(history);
  assert.equal(preview.kept, 2);
  assert.equal(preview.dropped, 3);
  assert.equal(preview.droppedNote, "3 tenant turns left out — select a tenant to include them");
  assert.equal(preview.allDroppedHint, "");
  const selected = noTenantMasterAskSendSelection(history);
  assert.deepEqual(askSendHistoryCounts(selected), { kept: 2, dropped: 3 });
  assert.deepEqual(
    selected.forModel.map(function (row) {
      return row.content;
    }),
    ["hello", "safe"]
  );
});

test("no-tenant Master preview uses the 400 hint when every turn is dropped", function () {
  const preview = noTenantMasterAskSendPreview([
    { role: "assistant", content: "CPG SECRET", tenantId: "cpg", salesman: "all" },
  ]);
  assert.equal(preview.kept, 0);
  assert.equal(preview.dropped, 1);
  assert.equal(preview.droppedNote, "");
  assert.equal(preview.allDroppedHint, ASK_SEND_SELECT_TENANT_HINT);
});
