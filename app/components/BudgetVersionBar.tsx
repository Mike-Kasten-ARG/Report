"use client";

import type { GlBudgetPackageRef, GlBudgetVersionKind } from "../lib/glBudget/prefs";
import { GL_BUDGET_VERSIONS, budgetVersionLabel } from "../lib/glBudget/prefs";

const FIELD =
  "bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-h-11 focus:outline-none focus:border-m-accent";

export default function BudgetVersionBar({
  versionKind,
  versions,
  compareId,
  disabled,
  creating,
  onSelect,
  onCreate,
  onCompare,
}: {
  versionKind: GlBudgetVersionKind;
  versions?: GlBudgetPackageRef[];
  compareId?: string;
  disabled?: boolean;
  creating?: boolean;
  onSelect?: (id: string) => void;
  onCreate?: (kind: GlBudgetVersionKind) => void;
  onCompare?: (id: string) => void;
}) {
  const present: Record<string, GlBudgetPackageRef> = {};
  const rows = versions || [];
  for (let i = 0; i < rows.length; i++) present[rows[i].versionKind] = rows[i];

  return (
    <div className="flex flex-wrap items-end gap-3" data-testid="budget-version-bar">
      {onSelect && rows.length ? (
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Version
          <select
            className={FIELD}
            value={present[versionKind] ? present[versionKind].budgetId : ""}
            disabled={disabled}
            onChange={function (e) {
              onSelect(e.target.value);
            }}
          >
            {rows.map(function (row) {
              return (
                <option key={row.budgetId} value={row.budgetId}>
                  {row.versionLabel}
                  {row.status === "active" ? " (Active)" : ""}
                </option>
              );
            })}
          </select>
        </label>
      ) : (
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Version
          <select
            className={FIELD}
            value={versionKind}
            disabled={disabled}
            onChange={function (e) {
              if (onCreate) onCreate(e.target.value as GlBudgetVersionKind);
            }}
          >
            {GL_BUDGET_VERSIONS.map(function (kind) {
              return (
                <option key={kind} value={kind}>
                  {budgetVersionLabel(kind)}
                </option>
              );
            })}
          </select>
        </label>
      )}
      {onCreate && rows.length
        ? GL_BUDGET_VERSIONS.map(function (kind) {
            if (present[kind] || kind === versionKind) return null;
            return (
              <button
                key={kind}
                type="button"
                className="ui-btn"
                disabled={disabled || creating}
                data-testid={"budget-version-create-" + kind}
                onClick={function () {
                  onCreate(kind);
                }}
              >
                {creating ? "Saving…" : "Create " + budgetVersionLabel(kind)}
              </button>
            );
          })
        : null}
      {onCompare && rows.length > 1 ? (
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
          Compare
          <select
            className={FIELD}
            value={compareId || ""}
            disabled={disabled}
            data-testid="budget-version-compare"
            onChange={function (e) {
              onCompare(e.target.value);
            }}
          >
            <option value="">No compare</option>
            {rows.map(function (row) {
              if (row.versionKind === versionKind) return null;
              return (
                <option key={row.budgetId} value={row.budgetId}>
                  vs {row.versionLabel}
                </option>
              );
            })}
          </select>
        </label>
      ) : null}
    </div>
  );
}
