import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askSessionScopeKey,
  extractAskHistoryLeak,
  historyTurnMatchesSession,
  selectAskHistory,
} from "./history";
import type { TenantScope } from "../tenant-scope";

const CPG = { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" };
const SUP = { id: "77777777-7777-7777-7777-777777777777", tag: "sup", name: "SUP" };

function scope(tags: string[], salesman?: Record<string, string[] | null>): TenantScope {
  const tenants = tags.map(function (tag) {
    return tag === "sup" ? SUP : CPG;
  });
  const salesmanByTenant: Record<string, string[] | null> = {};
  for (let i = 0; i < tags.length; i++) {
    salesmanByTenant[tags[i]] =
      salesman && Object.prototype.hasOwnProperty.call(salesman, tags[i]) ? salesman[tags[i]] : null;
  }
  return {
    mode: tags.length > 1 ? "combined" : "single",
    tenants: tenants,
    tenantIds: tenants.map(function (row) {
      return row.id;
    }),
    tenantTags: tags.slice(),
    salesmanByTenant: salesmanByTenant,
    demo: false,
    cacheKey: tags.join(","),
    primary: tenants[0],
  };
}

const SUP_HISTORY = [
  { role: "user", content: "YTD sales", tenantId: "sup", salesman: "all" },
  {
    role: "assistant",
    content: "YTD total $2,146,770.07 from Mark Fields.",
    tenantId: "sup",
    salesman: "all",
  },
];

test("data answers drop history entirely so a prior tenant cannot reach the model", function () {
  const selected = selectAskHistory(SUP_HISTORY, {
    dataAnswer: true,
    scope: scope(["cpg"]),
    salesman: "all",
  });
  assert.deepEqual(selected.forModel, []);
  assert.equal(selected.leak.names.indexOf("Mark Fields") >= 0, true);
  assert.equal(selected.leak.amounts.indexOf(2146770.07) >= 0, true);
});

test("non-data history keeps only turns tagged with the current tenant and rep lock", function () {
  const cpg = scope(["cpg"]);
  const mixed = SUP_HISTORY.concat([
    { role: "user", content: "hello", tenantId: "cpg", salesman: "all" },
    { role: "assistant", content: "Hi — ask a KPI.", tenantId: "cpg", salesman: "all" },
  ]);
  const selected = selectAskHistory(mixed, {
    dataAnswer: false,
    scope: cpg,
    salesman: "all",
  });
  assert.equal(selected.forModel.length, 2);
  assert.equal(selected.forModel[0].content, "hello");
  assert.equal(
    historyTurnMatchesSession(SUP_HISTORY[1], cpg, "all", askSessionScopeKey(cpg, "all")),
    false
  );
});

test("untagged history is never trusted", function () {
  const selected = selectAskHistory(
    [{ role: "assistant", content: "Mark Fields $2,146,770.07" }],
    { dataAnswer: false, scope: scope(["cpg"]), salesman: "all" }
  );
  assert.deepEqual(selected.forModel, []);
  const leak = extractAskHistoryLeak([{ role: "assistant", content: "Mark Fields sold 2.1M" }]);
  assert.equal(leak.names.indexOf("Mark Fields") >= 0, true);
});

test("selectAskHistory still defaults to the last 8 turns", function () {
  const turns: { role: "user" | "assistant"; content: string; tenantId: string; salesman: string }[] = [];
  for (let i = 0; i < 10; i++) {
    turns.push({
      role: i % 2 === 0 ? "user" : "assistant",
      content: "turn " + i,
      tenantId: "cpg",
      salesman: "all",
    });
  }
  const selected = selectAskHistory(turns, {
    dataAnswer: false,
    scope: scope(["cpg"]),
    salesman: "all",
  });
  assert.equal(selected.forModel.length, 8);
  assert.equal(selected.forModel[0].content, "turn 2");
});

test("null TenantScope drops tenant-tagged turns for a no-tenant Master send", function () {
  const mixed = [
    { role: "user" as const, content: "CPG", tenantId: "cpg", salesman: "all" },
    { role: "assistant" as const, content: "CPG $1", tenantId: "cpg", salesman: "all" },
    { role: "assistant" as const, content: "untagged leak $9" },
    {
      role: "assistant" as const,
      content: "empty-scope hello",
      scopeKey: askSessionScopeKey(null, "all"),
    },
  ];
  const selected = selectAskHistory(mixed, {
    dataAnswer: false,
    scope: null,
    salesman: "all",
    sessionKey: askSessionScopeKey(null, "all"),
    limit: 50,
  });
  assert.equal(selected.forModel.length, 1);
  assert.equal(selected.forModel[0].content, "empty-scope hello");
  assert.equal(historyTurnMatchesSession(mixed[1], null, "all", askSessionScopeKey(null, "all")), false);
});

test("selectAskHistory limit 50 keeps matching Send-to-me turns without weakening matchers", function () {
  const cpg = scope(["cpg"]);
  const mixed = [
    { role: "user" as const, content: "SUP", tenantId: "sup", salesman: "all" },
    { role: "assistant" as const, content: "SUP $9", tenantId: "sup", salesman: "all" },
    { role: "user" as const, content: "CPG", tenantId: "cpg", salesman: "all" },
    { role: "assistant" as const, content: "CPG $1", tenantId: "cpg", salesman: "all" },
    { role: "user" as const, content: "other rep", tenantId: "cpg", salesman: "CT" },
    { role: "assistant" as const, content: "rep leak", tenantId: "cpg", salesman: "CT" },
    {
      role: "user" as const,
      content: "wrong key",
      scopeKey: "tenants:sup|lock:|rep:",
    },
  ];
  const selected = selectAskHistory(mixed, {
    dataAnswer: false,
    scope: cpg,
    salesman: "all",
    sessionKey: askSessionScopeKey(cpg, "all"),
    limit: 50,
  });
  assert.equal(selected.forModel.length, 2);
  assert.equal(selected.forModel[0].content, "CPG");
  assert.equal(selected.forModel[1].content, "CPG $1");
  assert.equal(historyTurnMatchesSession(mixed[0], cpg, "all", askSessionScopeKey(cpg, "all")), false);
  assert.equal(historyTurnMatchesSession(mixed[4], cpg, "all", askSessionScopeKey(cpg, "all")), false);
});
