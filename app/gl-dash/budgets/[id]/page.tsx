"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import BudgetScopeBar, { type BudgetScopeCatalog } from "../../../components/BudgetScopeBar";
import BudgetVersionBar from "../../../components/BudgetVersionBar";
import { CardShell } from "../../../components/chrome";
import { DashPageSkeleton } from "../../../components/DashLoadStates";
import ExportButtons from "../../../components/ExportButtons";
import KPICard from "../../../components/KPICard";
import StatementChrome from "../../../components/StatementChrome";
import { UiEmpty, UiError } from "../../../components/UiStates";
import { querySuffix } from "../../../lib/auth/tenantFilter";
import { formatBudgetCompareValue, type GlBudgetPackageRef, type GlBudgetScope, type GlBudgetVersionCompareRow, type GlBudgetVersionKind } from "../../../lib/glBudget/prefs";
import { fmtAcct, fmtPct } from "../../../lib/glFormat";
import { useSelectedTenantId } from "../../../lib/useTenantScope";

type Budget = {
  id: string;
  name: string;
  fiscalYear: string;
  status: string;
  versionKind: GlBudgetVersionKind;
  scope: GlBudgetScope;
};

type Line = {
  id: string;
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number;
  periodLabel: string;
  amount: number;
  actual: number;
  variance: number;
  variancePct: number | null;
};

function moneyClass(n: number) {
  if (n > 0.005) return "text-green-400";
  if (n < -0.005) return "text-red-400";
  return "text-white";
}

const emptyCatalog: BudgetScopeCatalog = {
  companies: [],
  branches: [],
  depts: [],
  accounts: [],
};

export default function GlBudgetDetailPage() {
  const params = useParams();
  const router = useRouter();
  const tenantId = useSelectedTenantId();
  const canWrite = !!tenantId;
  const id = String((params && (params.id as string)) || "");
  const [budget, setBudget] = useState<Budget | null>(null);
  const [kpis, setKpis] = useState<any>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [versions, setVersions] = useState<GlBudgetPackageRef[]>([]);
  const [compareRows, setCompareRows] = useState<GlBudgetVersionCompareRow[]>([]);
  const [compareRef, setCompareRef] = useState<GlBudgetPackageRef | null>(null);
  const [compareId, setCompareId] = useState("");
  const [catalog, setCatalog] = useState<BudgetScopeCatalog>(emptyCatalog);
  const [customer, setCustomer] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("draft");
  const [scope, setScope] = useState<GlBudgetScope | null>(null);
  const [saving, setSaving] = useState(false);
  const [groupFilter, setGroupFilter] = useState("all");
  const [insufficientData, setInsufficientData] = useState(false);

  async function loadDetail(budgetId: string, compare?: string) {
    const params = new URLSearchParams();
    if (compare) params.set("compare", compare);
    const res = await fetch("/api/gl/budgets/" + budgetId + querySuffix(params, tenantId));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load budget");
    setBudget(data.budget);
    setStatus(data.budget.status);
    setScope(data.budget.scope);
    setKpis(data.kpis);
    setLines(Array.isArray(data.lines) ? data.lines : []);
    setVersions(Array.isArray(data.versions) ? data.versions : []);
    setCompareRows(data.compare && Array.isArray(data.compare.rows) ? data.compare.rows : []);
    setCompareRef(data.compare && data.compare.packageRef ? data.compare.packageRef : null);
    if (data.customer && data.customer.displayLabel) setCustomer(String(data.customer.displayLabel));
    setInsufficientData(!!data.insufficientData);
  }

  useEffect(
    function () {
      if (!id) return;
      setLoading(true);
      setError(null);
      Promise.all([loadDetail(id, compareId), fetch("/api/gl/budgets" + querySuffix(new URLSearchParams(), tenantId)).then(function (r) { return r.json(); })])
        .then(function (res) {
          const list = res[1];
          if (list && list.catalog) {
            setCatalog({
              companies: Array.isArray(list.catalog.companies) ? list.catalog.companies : [],
              branches: Array.isArray(list.catalog.branches) ? list.catalog.branches : [],
              depts: Array.isArray(list.catalog.depts) ? list.catalog.depts : [],
              accounts: Array.isArray(list.catalog.accounts) ? list.catalog.accounts : [],
            });
          }
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load budget");
          setLoading(false);
        });
    },
    [id, compareId, tenantId]
  );

  const groups = useMemo(
    function () {
      const out: string[] = [];
      for (let i = 0; i < lines.length; i++) {
        const g = lines[i].groupCode;
        if (g && out.indexOf(g) < 0) out.push(g);
      }
      out.sort();
      return out;
    },
    [lines]
  );

  const shown = useMemo(
    function () {
      if (groupFilter === "all") return lines;
      return lines.filter(function (line) {
        return line.groupCode === groupFilter;
      });
    },
    [lines, groupFilter]
  );

  async function saveSettings() {
    if (!id || !scope) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/gl/budgets/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: status, scope: scope }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update");
      setBudget(data.budget);
      setScope(data.budget.scope);
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to update");
    } finally {
      setSaving(false);
    }
  }

  async function createVersion(kind: GlBudgetVersionKind) {
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/gl/budgets/" + id, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "createVersion", versionKind: kind }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create version");
      router.push("/gl-dash/budgets/" + data.budget.id);
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to create version");
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!id || !budget) return;
    if (!window.confirm("Delete budget \"" + budget.name + "\" and its lines?")) return;
    setSaving(true);
    try {
      const res = await fetch("/api/gl/budgets/" + id, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete");
      router.push("/gl-dash/budgets");
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to delete");
      setSaving(false);
    }
  }

  if (loading && !budget) {
    return <DashPageSkeleton title="GL Budget" kpis={2} charts={0} tables={1} />;
  }

  if (error && !budget) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">GL Budget</h1>
        <UiError error={error} />
      </div>
    );
  }

  return (
    <StatementChrome
      title={budget?.name || "GL Budget"}
      subtitle={
        "Fiscal year " +
        (budget?.fiscalYear || "—") +
        (customer ? " · " + customer : "") +
        ". Actuals join existing /api/gl keys: gl_num, group, period 1-12. No invented GL numbers."
      }
      actions={
        canWrite ? (
          <>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
              Status
              <select
                value={status}
                onChange={function (e) {
                  setStatus(e.target.value);
                }}
                className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-h-11 focus:outline-none focus:border-m-accent"
              >
                <option value="draft">draft</option>
                <option value="active">active</option>
                <option value="archived">archived</option>
              </select>
            </label>
            <button type="button" onClick={saveSettings} disabled={saving} className="ui-btn disabled:opacity-50">
              Save
            </button>
            <Link href={"/gl-dash/budgets/import?budget=" + encodeURIComponent(id)} className="ui-btn-primary">
              Import lines
            </Link>
            <button
              type="button"
              onClick={onDelete}
              disabled={saving}
              className="px-3 py-2 rounded border border-red-500/40 text-sm text-red-300 hover:border-red-400 disabled:opacity-50 min-h-11"
            >
              Delete
            </button>
          </>
        ) : null
      }
      filterSlot={
        <div className="mb-6 space-y-3">
          <p className="text-xs text-commentary">
            <Link href="/gl-dash/budgets" className="hover:text-white">
              GL Budgets
            </Link>
            <span> / </span>
            <span>{budget?.name}</span>
          </p>
          {!canWrite ? (
            <p className="text-xs text-commentary" data-testid="budgets-pick-one-tenant">
              Pick one tenant to edit budgets
            </p>
          ) : null}
          <BudgetVersionBar
            versionKind={budget?.versionKind || "original"}
            versions={versions}
            compareId={compareId}
            disabled={saving || !canWrite}
            creating={saving}
            onSelect={function (nextId) {
              setCompareId("");
              router.push("/gl-dash/budgets/" + nextId);
            }}
            onCreate={canWrite ? createVersion : undefined}
            onCompare={setCompareId}
          />
          {scope ? (
            <BudgetScopeBar
              scope={scope}
              catalog={canWrite ? catalog : emptyCatalog}
              disabled={saving || !canWrite}
              onChange={setScope}
            />
          ) : null}
        </div>
      }
    >
      {error ? <div className="mb-6"><UiError error={error} /></div> : null}
      {insufficientData ? (
        <div className="mb-6" data-testid="gl-budget-insufficient">
          <UiEmpty>insufficient data</UiEmpty>
        </div>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KPICard title="Budget" value={fmtAcct(kpis?.totalBudget)} subtitle="Sum of imported lines" />
        <KPICard title="Actual" value={fmtAcct(kpis?.totalActual)} subtitle="From the general ledger" />
        <KPICard
          title="Variance"
          value={fmtAcct(kpis?.variance)}
          subtitle="Actual − budget"
          valueClassName={moneyClass(Number(kpis?.variance || 0))}
        />
        <KPICard
          title="Matched lines"
          value={String(kpis?.matchedLines || 0) + " / " + String(kpis?.lineCount || 0)}
          subtitle="Lines with a GL actual"
        />
      </div>

      {compareRef ? (
        <CardShell
          kicker="Version compare"
          title={(budget?.name || "Budget") + " · " + (compareRef.versionLabel ? "vs " + compareRef.versionLabel : "")}
          className="mb-6"
          padded={false}
        >
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-commentary">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Account</th>
                  <th className="px-4 py-3 text-left font-medium">Group</th>
                  <th className="px-4 py-3 text-left font-medium">Period</th>
                  <th className="px-4 py-3 text-right font-medium">{budget?.versionKind || "This"}</th>
                  <th className="px-4 py-3 text-right font-medium">{compareRef.versionLabel}</th>
                  <th className="px-4 py-3 text-right font-medium">Variance</th>
                  <th className="px-4 py-3 text-right font-medium">Var %</th>
                </tr>
              </thead>
              <tbody>
                {compareRows.length ? (
                  compareRows.map(function (row) {
                    return (
                      <tr key={row.key} className="border-t border-m-border/50">
                        <td className="px-4 py-2 text-white">{row.glNum || "—"}</td>
                        <td className="px-4 py-2 text-m-text">{row.groupCode || "—"}</td>
                        <td className="px-4 py-2 text-m-text">P{row.period}</td>
                        <td className="px-4 py-2 text-right text-white">{formatBudgetCompareValue("money", row.left)}</td>
                        <td className="px-4 py-2 text-right text-white">{formatBudgetCompareValue("money", row.right)}</td>
                        <td className={"px-4 py-2 text-right " + moneyClass(row.values.variance)}>
                          {formatBudgetCompareValue("money", row.values.variance)}
                        </td>
                        <td className={"px-4 py-2 text-right " + moneyClass(row.values.variance)}>
                          {formatBudgetCompareValue("pct", row.values.variancePct)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td className="px-4 py-8 text-commentary" colSpan={7}>
                      No overlapping lines to compare. Import stays on the existing CSV map.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardShell>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-white">Lines</h2>
        <div className="flex flex-wrap items-end gap-3">
          <ExportButtons
            path={"/api/gl/budgets/" + encodeURIComponent(id)}
            suffix={groupFilter !== "all" ? "?group=" + encodeURIComponent(groupFilter) : ""}
          />
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
            Account group
            <select
              value={groupFilter}
              onChange={function (e) {
                setGroupFilter(e.target.value);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-h-11 focus:outline-none focus:border-m-accent"
            >
              <option value="all">All groups</option>
              {groups.map(function (g) {
                return (
                  <option key={g} value={g}>
                    {g}
                  </option>
                );
              })}
            </select>
          </label>
        </div>
      </div>

      <CardShell padded={false}>
        <div className="overflow-auto max-h-[70vh]">
          <table className="w-full text-sm">
            <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-commentary">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Account</th>
                <th className="px-4 py-3 text-left font-medium">Description</th>
                <th className="px-4 py-3 text-left font-medium">Group</th>
                <th className="px-4 py-3 text-left font-medium">Period</th>
                <th className="px-4 py-3 text-right font-medium">Budget</th>
                <th className="px-4 py-3 text-right font-medium">Actual</th>
                <th className="px-4 py-3 text-right font-medium">Variance</th>
                <th className="px-4 py-3 text-right font-medium">Var %</th>
              </tr>
            </thead>
            <tbody>
              {shown.length ? (
                shown.map(function (line) {
                  return (
                    <tr key={line.id} className="border-t border-m-border/50">
                      <td className="px-4 py-2 text-white">{line.glNum || "—"}</td>
                      <td className="px-4 py-2 text-m-text">{line.glDesc || "—"}</td>
                      <td className="px-4 py-2 text-m-text">{line.groupCode || "—"}</td>
                      <td className="px-4 py-2 text-m-text">
                        P{line.period}
                        {line.periodLabel ? <span className="text-commentary"> · {line.periodLabel}</span> : null}
                      </td>
                      <td className="px-4 py-2 text-right text-white">{fmtAcct(line.amount)}</td>
                      <td className="px-4 py-2 text-right text-white">{fmtAcct(line.actual)}</td>
                      <td className={"px-4 py-2 text-right " + moneyClass(line.variance)}>{fmtAcct(line.variance)}</td>
                      <td className={"px-4 py-2 text-right " + moneyClass(line.variance)}>
                        {fmtPct(line.variancePct)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td className="px-4 py-8 text-commentary" colSpan={8}>
                    No lines yet. Import a CSV to add period amounts.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardShell>
    </StatementChrome>
  );
}
