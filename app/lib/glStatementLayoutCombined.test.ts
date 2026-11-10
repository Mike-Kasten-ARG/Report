import test from "node:test";
import assert from "node:assert/strict";
import { defaultLayoutForKind } from "./glStatementLayout";
import { defaultPlLayout, emptyMapping } from "./glStatement";
import { mergeStatementLayoutsByGroupCode } from "./glStatementLayoutCombined";

test("combined layout falls back to the default catalog when no tenant has a saved layout", function () {
  const merged = mergeStatementLayoutsByGroupCode("pl", []);
  const def = defaultLayoutForKind("pl");
  assert.equal(merged.source, "default");
  assert.equal(merged.saved, false);
  assert.equal(merged.layoutName, def.name);
  assert.deepEqual(merged.mapping, emptyMapping());
  assert.equal(merged.layout.lines.length, def.lines.length);
});

test("combined layout unions group mappings and drops conflicts", function () {
  const base = defaultPlLayout();
  const cpg = mergeStatementLayoutsByGroupCode("pl", [
    {
      tenantId: "cpg",
      mapping: { groups: { REV: "sales-product", COS: "cogs" }, accounts: { "4000": "sales-product" } },
      definition: Object.assign({}, base, { name: "CPG P&L" }),
      name: "CPG P&L",
    },
    {
      tenantId: "bf",
      mapping: { groups: { REV: "sales-product", COS: "other-opex" }, accounts: { "4100": "sales-service" } },
      definition: Object.assign({}, base, { name: "BF P&L" }),
      name: "BF P&L",
    },
  ]);
  assert.equal(cpg.source, "union");
  assert.equal(cpg.saved, true);
  assert.equal(cpg.mapping.groups.REV, "sales-product");
  assert.equal(cpg.mapping.groups.COS, undefined);
  assert.equal(cpg.mapping.accounts["4000"], "sales-product");
  assert.equal(cpg.mapping.accounts["4100"], "sales-service");
  assert.match(cpg.layoutName, /union of saved layouts/);
});

test("combined layout hides a line only when every tenant hides it", function () {
  const base = defaultLayoutForKind("pl");
  const hiddenPayroll = {
    kind: "pl" as const,
    name: "Hide payroll",
    sections: base.sections,
    lines: base.lines.map(function (row) {
      return row.id === "payroll" ? Object.assign({}, row, { hidden: true }) : row;
    }),
  };
  const shown = {
    kind: "pl" as const,
    name: "Show payroll",
    sections: base.sections,
    lines: base.lines.slice(),
  };
  const anyShows = mergeStatementLayoutsByGroupCode("pl", [
    { tenantId: "cpg", mapping: emptyMapping(), definition: hiddenPayroll, name: "Hide payroll" },
    { tenantId: "bf", mapping: emptyMapping(), definition: shown, name: "Show payroll" },
  ]);
  const payroll = anyShows.layout.lines.find(function (row) {
    return row.id === "payroll";
  });
  assert.equal(payroll && payroll.hidden, false);

  const allHide = mergeStatementLayoutsByGroupCode("pl", [
    { tenantId: "cpg", mapping: emptyMapping(), definition: hiddenPayroll, name: "Hide payroll" },
    { tenantId: "bf", mapping: emptyMapping(), definition: hiddenPayroll, name: "Hide payroll 2" },
  ]);
  const hidden = allHide.layout.lines.find(function (row) {
    return row.id === "payroll";
  });
  assert.equal(hidden && hidden.hidden, true);
});
