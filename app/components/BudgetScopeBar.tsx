"use client";

import type { GlBudgetScope, GlBudgetScopeKind } from "../lib/glBudget/prefs";
import { GL_BUDGET_SCOPE_KINDS, budgetScopeKindLabel } from "../lib/glBudget/prefs";

export type BudgetScopeCatalog = {
  companies: { tag: string; label: string }[];
  branches: string[];
  depts: { code: string; desc: string }[];
  accounts: { glNum: string; glDesc: string; groupCode: string }[];
};

const FIELD =
  "bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-h-11 focus:outline-none focus:border-m-accent";

export default function BudgetScopeBar({
  scope,
  catalog,
  disabled,
  onChange,
}: {
  scope: GlBudgetScope;
  catalog: BudgetScopeCatalog;
  disabled?: boolean;
  onChange: (next: GlBudgetScope) => void;
}) {
  const company = catalog.companies[0];

  function setKind(kind: GlBudgetScopeKind) {
    onChange({
      kind: kind,
      company: scope.company || (company && company.tag) || "",
      branch: kind === "branch" ? scope.branch : "",
      dept: kind === "dept" ? scope.dept : "",
      account: kind === "account" ? scope.account : "",
    });
  }

  return (
    <div className="flex flex-wrap items-end gap-3" data-testid="budget-scope-bar">
      <div>
        <p className="text-[10px] uppercase tracking-wide text-commentary mb-1">Scope</p>
        <div className="flex flex-wrap gap-1">
          {GL_BUDGET_SCOPE_KINDS.map(function (kind) {
            return (
              <button
                key={kind}
                type="button"
                disabled={disabled}
                data-testid={"budget-scope-" + kind}
                className={scope.kind === kind ? "ui-btn-primary" : "ui-btn"}
                onClick={function () {
                  setKind(kind);
                }}
              >
                {budgetScopeKindLabel(kind)}
              </button>
            );
          })}
        </div>
      </div>
      {scope.kind === "company" ? (
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Company
          <select className={FIELD} value={scope.company || (company && company.tag) || ""} disabled>
            <option value={company ? company.tag : ""}>{company ? company.label : "Current tenant"}</option>
          </select>
        </label>
      ) : null}
      {scope.kind === "branch" ? (
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Branch
          <select
            className={FIELD}
            value={scope.branch}
            disabled={disabled}
            onChange={function (e) {
              onChange({ kind: "branch", company: scope.company, branch: e.target.value, dept: "", account: "" });
            }}
          >
            <option value="">Pick a branch</option>
            {scope.branch && catalog.branches.indexOf(scope.branch) < 0 ? (
              <option value={scope.branch}>{scope.branch}</option>
            ) : null}
            {catalog.branches.map(function (branch) {
              return (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              );
            })}
          </select>
        </label>
      ) : null}
      {scope.kind === "dept" ? (
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Dept (GL group)
          <select
            className={FIELD}
            value={scope.dept}
            disabled={disabled}
            onChange={function (e) {
              onChange({ kind: "dept", company: scope.company, branch: "", dept: e.target.value, account: "" });
            }}
          >
            <option value="">Pick a GL group</option>
            {scope.dept &&
            !catalog.depts.some(function (row) {
              return row.code === scope.dept;
            }) ? (
              <option value={scope.dept}>{scope.dept}</option>
            ) : null}
            {catalog.depts.map(function (row) {
              return (
                <option key={row.code} value={row.code}>
                  {row.code}
                  {row.desc && row.desc !== row.code ? " · " + row.desc : ""}
                </option>
              );
            })}
          </select>
        </label>
      ) : null}
      {scope.kind === "account" ? (
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Account
          <select
            className={FIELD + " max-w-[22rem]"}
            value={scope.account}
            disabled={disabled}
            onChange={function (e) {
              onChange({ kind: "account", company: scope.company, branch: "", dept: "", account: e.target.value });
            }}
          >
            <option value="">Pick a GL account</option>
            {scope.account &&
            !catalog.accounts.some(function (row) {
              return row.glNum === scope.account;
            }) ? (
              <option value={scope.account}>{scope.account}</option>
            ) : null}
            {catalog.accounts.map(function (row) {
              return (
                <option key={row.glNum} value={row.glNum}>
                  {row.glNum}
                  {row.glDesc ? " · " + row.glDesc : ""}
                </option>
              );
            })}
          </select>
        </label>
      ) : null}
    </div>
  );
}
