"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import ExportButtons from "../../../components/ExportButtons";
import KPICard from "../../../components/KPICard";
import { fmtAcct, fmtPct } from "../../../lib/glFormat";

type Budget = {
  id: string;
  name: string;
  fiscalYear: string;
  status: string;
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

export default function GlBudgetDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String((params && (params.id as string)) || "");
  const [budget, setBudget] = useState<Budget | null>(null);
  const [kpis, setKpis] = useState<any>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("draft");
  const [saving, setSaving] = useState(false);
  const [groupFilter, setGroupFilter] = useState("all");

  useEffect(
    function () {
      if (!id) return;
      setLoading(true);
      setError(null);
      fetch("/api/gl/budgets/" + id)
        .then(function (r) {
          return r.json().then(function (d) {
            return { ok: r.ok, d: d };
          });
        })
        .then(function (res) {
          if (!res.ok) throw new Error(res.d.error || "Failed to load budget");
          setBudget(res.d.budget);
          setStatus(res.d.budget.status);
          setKpis(res.d.kpis);
          setLines(Array.isArray(res.d.lines) ? res.d.lines : []);
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load budget");
          setLoading(false);
        });
    },
    [id]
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

  async function saveStatus() {
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/gl/budgets/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update");
      setBudget(data.budget);
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to update");
    } finally {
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
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (error && !budget) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">GL Budget</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <p className="text-xs text-m-text-muted mb-1">
            <Link href="/gl-dash/budgets" className="hover:text-white">
              GL Budgets
            </Link>
            <span> / </span>
            <span>{budget?.name}</span>
          </p>
          <h1 className="text-2xl font-bold text-white">{budget?.name}</h1>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            Status
            <select
              value={status}
              onChange={function (e) {
                setStatus(e.target.value);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="draft">draft</option>
              <option value="active">active</option>
              <option value="archived">archived</option>
            </select>
          </label>
          <button
            type="button"
            onClick={saveStatus}
            disabled={saving}
            className="px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent disabled:opacity-50"
          >
            Save
          </button>
          <Link
            href={"/gl-dash/budgets/import?budget=" + encodeURIComponent(id)}
            className="px-3 py-2 bg-m-accent text-m-on-accent rounded text-sm hover:opacity-90"
          >
            Import lines
          </Link>
          <button
            type="button"
            onClick={onDelete}
            disabled={saving}
            className="px-3 py-2 rounded border border-red-500/40 text-sm text-red-300 hover:border-red-400 disabled:opacity-50"
          >
            Delete
          </button>
        </div>
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        Fiscal year {budget?.fiscalYear}. Actuals join existing `/api/gl` keys: `gl_num`, group, period 1-12.
      </p>

      {error ? (
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4 mb-6">
          <p className="text-red-300 text-sm">{error}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KPICard title="Budget" value={fmtAcct(kpis?.totalBudget)} subtitle="Sum of imported lines" />
        <KPICard title="Actual" value={fmtAcct(kpis?.totalActual)} subtitle="Joined from nte_glb via /api/gl keys" />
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

      <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-white">Lines</h2>
        <div className="flex flex-wrap items-end gap-3">
        <ExportButtons
          path={"/api/gl/budgets/" + encodeURIComponent(id)}
          suffix={groupFilter !== "all" ? "?group=" + encodeURIComponent(groupFilter) : ""}
        />
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            GROUP
            <select
              value={groupFilter}
              onChange={function (e) {
                setGroupFilter(e.target.value);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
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

      <div className="bg-m-card rounded-lg border border-m-border overflow-auto max-h-[70vh]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-m-border">
              <th className="px-4 py-3 text-left text-m-text-muted font-medium">Account</th>
              <th className="px-4 py-3 text-left text-m-text-muted font-medium">Description</th>
              <th className="px-4 py-3 text-left text-m-text-muted font-medium">Group</th>
              <th className="px-4 py-3 text-left text-m-text-muted font-medium">Period</th>
              <th className="px-4 py-3 text-right text-m-text-muted font-medium">Budget</th>
              <th className="px-4 py-3 text-right text-m-text-muted font-medium">Actual</th>
              <th className="px-4 py-3 text-right text-m-text-muted font-medium">Variance</th>
              <th className="px-4 py-3 text-right text-m-text-muted font-medium">Var %</th>
            </tr>
          </thead>
          <tbody>
            {shown.length ? (
              shown.map(function (line) {
                return (
                  <tr key={line.id} className="border-b border-m-border/50">
                    <td className="px-4 py-2 text-white">{line.glNum || "—"}</td>
                    <td className="px-4 py-2 text-m-text">{line.glDesc || "—"}</td>
                    <td className="px-4 py-2 text-m-text">{line.groupCode || "—"}</td>
                    <td className="px-4 py-2 text-m-text">
                      P{line.period}
                      {line.periodLabel ? <span className="text-m-text-muted"> · {line.periodLabel}</span> : null}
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
                <td className="px-4 py-8 text-m-text-muted" colSpan={8}>
                  No lines yet. Import a CSV to add period amounts.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
