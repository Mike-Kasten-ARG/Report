import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  budgetFamilyKey,
  budgetPackageRef,
  budgetPrefsToSearch,
  budgetScopeLabel,
  budgetVersionLabel,
  catalogHasAccount,
  compareBudgetVersionLines,
  filterLinesByBudgetScope,
  groupBudgetFamilies,
  parseBudgetPrefs,
  parseBudgetPrefsQuery,
  parseBudgetScopeKind,
  parseBudgetVersionKind,
  sameBudgetFamily,
} from "./prefs";

test("budget versions are Original / Revised / Forecast only", function () {
  assert.equal(parseBudgetVersionKind("REVISED"), "revised");
  assert.equal(parseBudgetVersionKind("forecast"), "forecast");
  assert.equal(parseBudgetVersionKind("nope"), "original");
  assert.equal(budgetVersionLabel("revised"), "Revised");
  assert.equal(budgetVersionLabel("forecast"), "Forecast");
  assert.equal(budgetVersionLabel(""), "Original");
});

test("budget scope is company / branch / dept / account and does not invent GL numbers", function () {
  assert.equal(parseBudgetScopeKind("department"), "dept");
  const prefs = parseBudgetPrefs({
    versionKind: "revised",
    scope: { kind: "account", account: "4000-100", branch: "DAL", dept: "PSI" },
  });
  assert.equal(prefs.versionKind, "revised");
  assert.equal(prefs.scope.kind, "account");
  assert.equal(prefs.scope.account, "4000-100");
  assert.equal(prefs.scope.branch, "");
  assert.equal(prefs.scope.dept, "");
  assert.equal(catalogHasAccount([{ glNum: "4000-100" }], "4000-100"), true);
  assert.equal(catalogHasAccount([{ glNum: "4000-100" }], "9999-FAKE"), false);
});

test("scope labels follow tenant display and leave company-level GL numbers alone", function () {
  assert.equal(budgetScopeLabel({ kind: "company", company: "yb", branch: "", dept: "", account: "" }), "Y&B");
  assert.equal(
    budgetScopeLabel({ kind: "branch", company: "yb", branch: "Midwest", dept: "", account: "" }),
    "Branch Midwest"
  );
  assert.equal(budgetScopeLabel({ kind: "dept", company: "yb", branch: "", dept: "PSI", account: "" }), "Dept PSI");
});

test("families group the same name + year + scope across versions", function () {
  const a = {
    id: "1",
    name: "FY2026 Operating",
    fiscalYear: "2026",
    status: "active",
    versionKind: "original",
    scope: { kind: "company" as const, company: "yb", branch: "", dept: "", account: "" },
  };
  const b = {
    id: "2",
    name: "FY2026 Operating",
    fiscalYear: "2026",
    status: "draft",
    versionKind: "revised",
    scope: { kind: "company" as const, company: "yb", branch: "", dept: "", account: "" },
  };
  assert.equal(sameBudgetFamily(a, b), true);
  assert.equal(budgetFamilyKey(a.name, a.fiscalYear, a.scope), budgetFamilyKey(b.name, b.fiscalYear, b.scope));
  const families = groupBudgetFamilies([a, b]);
  assert.equal(families.length, 1);
  assert.deepEqual(
    families[0].versions.map(function (row) {
      return row.versionKind;
    }),
    ["original", "revised"]
  );
  const ref = budgetPackageRef(b);
  assert.equal(ref.versionLabel, "Revised");
  assert.equal(ref.budgetId, "2");
});

test("query hooks expose version and scope for Coder 5 packages", function () {
  const parsed = parseBudgetPrefsQuery(new URLSearchParams("version=forecast&scope=branch&branch=DAL&budgetId=abc"));
  assert.equal(parsed.versionKind, "forecast");
  assert.equal(parsed.scope.kind, "branch");
  assert.equal(parsed.scope.branch, "DAL");
  assert.equal(parsed.budgetId, "abc");
  const qs = budgetPrefsToSearch({
    versionKind: "forecast",
    scope: parsed.scope,
    budgetId: "abc",
    compare: "revised",
  });
  assert.equal(qs.get("version"), "forecast");
  assert.equal(qs.get("scope"), "branch");
  assert.equal(qs.get("branch"), "DAL");
  assert.equal(qs.get("compare"), "revised");
});

test("account and dept scopes filter existing lines only", function () {
  const lines = [
    { glNum: "4000-100", groupCode: "PSI", amount: 10 },
    { glNum: "5000-200", groupCode: "COS", amount: 20 },
  ];
  const accounts = filterLinesByBudgetScope(lines, {
    kind: "account",
    company: "yb",
    branch: "",
    dept: "",
    account: "4000-100",
  });
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].glNum, "4000-100");
  const depts = filterLinesByBudgetScope(lines, {
    kind: "dept",
    company: "yb",
    branch: "",
    dept: "COS",
    account: "",
  });
  assert.equal(depts.length, 1);
  assert.equal(depts[0].groupCode, "COS");
});

test("version compare reuses Coder 2 finishReportValues (right vs left)", function () {
  const rows = compareBudgetVersionLines(
    [{ glNum: "4000-100", groupCode: "PSI", period: 1, amount: 100, glDesc: "Sales" }],
    [{ glNum: "4000-100", groupCode: "PSI", period: 1, amount: 120, glDesc: "Sales" }]
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].left, 100);
  assert.equal(rows[0].right, 120);
  assert.equal(rows[0].values.variance, 20);
  assert.equal(rows[0].values.variancePct, 0.2);
});

test("request path probes prefs columns and never ALTERs gl_budget or nte_*", function () {
  const schema = readFileSync(join(process.cwd(), "app/lib/glBudget/schema.ts"), "utf8");
  const owner = readFileSync(join(process.cwd(), "app/lib/glBudget/owner-setup.sql"), "utf8");
  const store = readFileSync(join(process.cwd(), "app/lib/glBudget/store.ts"), "utf8");
  assert.match(schema, /SELECT version_kind, scope_kind, scope_company, scope_branch, scope_dept, scope_account/);
  assert.match(schema, /glBudgetPrefsColumnsReady/);
  assert.doesNotMatch(schema, /ADD COLUMN IF NOT EXISTS/);
  assert.doesNotMatch(schema, /ALTER TABLE/);
  assert.match(owner, /ADD COLUMN IF NOT EXISTS version_kind/);
  assert.match(owner, /gl_budget_tenant_name_year_version_uidx/);
  assert.doesNotMatch(owner, /ALTER TABLE public\.nte_/);
  assert.match(store, /glBudgetPrefsColumnsReady/);
  assert.doesNotMatch(store, /ALTER TABLE/);
});

test("budget UI reuses statement chrome and Coder 2 display helpers", function () {
  const list = readFileSync(join(process.cwd(), "app/gl-dash/budgets/page.tsx"), "utf8");
  const detail = readFileSync(join(process.cwd(), "app/gl-dash/budgets/[id]/page.tsx"), "utf8");
  const scopeBar = readFileSync(join(process.cwd(), "app/components/BudgetScopeBar.tsx"), "utf8");
  const versionBar = readFileSync(join(process.cwd(), "app/components/BudgetVersionBar.tsx"), "utf8");
  const importRoute = readFileSync(join(process.cwd(), "app/api/gl/budgets/import/route.ts"), "utf8");
  const load = readFileSync(join(process.cwd(), "app/lib/glStatementLoad.ts"), "utf8");
  assert.match(list, /StatementChrome/);
  assert.match(list, /BudgetScopeBar/);
  assert.match(list, /BudgetVersionBar/);
  assert.match(list, /fmtAcct/);
  assert.match(detail, /StatementChrome/);
  assert.match(detail, /formatBudgetCompareValue/);
  assert.match(detail, /fmtAcct/);
  assert.match(detail, /fmtPct/);
  assert.match(scopeBar, /budget-scope-bar/);
  assert.match(versionBar, /budget-version-bar/);
  assert.match(importRoute, /parseBudgetPrefs/);
  assert.match(importRoute, /versionKind/);
  assert.match(load, /parseStatementBudgetPick/);
  const pick = readFileSync(join(process.cwd(), "app/lib/glStatement.ts"), "utf8");
  assert.match(pick, /searchParams.get\("version"\)/);
  assert.match(pick, /searchParams.get\("scope"\)/);
});
