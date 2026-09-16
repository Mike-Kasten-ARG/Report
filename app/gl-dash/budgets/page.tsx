"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { fmtAcct } from "../../lib/glFormat";

type BudgetRow = {
  id: string;
  name: string;
  fiscalYear: string;
  status: string;
  lineCount: number;
  totalAmount: number;
  updatedAt: string | null;
};

function statusClass(status: string) {
  if (status === "active") return "text-green-400";
  if (status === "archived") return "text-m-text-muted";
  return "text-amber-300";
}

export default function GlBudgetsPage() {
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [fiscalYear, setFiscalYear] = useState(String(new Date().getFullYear()));
  const [status, setStatus] = useState("draft");
  const [saving, setSaving] = useState(false);

  async function reload() {
    const res = await fetch("/api/gl/budgets");
    const data = await res.json();
    if (data && data.dbError) setError(String(data.dbError));
    if (!res.ok && !Array.isArray(data.budgets)) throw new Error(data.error || "Failed to load budgets");
    setBudgets(Array.isArray(data.budgets) ? data.budgets : []);
  }

  useEffect(function () {
    reload()
      .catch(function (e) {
        setError(e && e.message ? String(e.message) : "Failed to load budgets");
      })
      .finally(function () {
        setLoading(false);
      });
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/gl/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, fiscalYear: fiscalYear, status: status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create budget");
      setName("");
      setNotice("Created " + data.budget.name);
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to create budget");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !budgets.length) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">GL Budgets</h1>
        <Link
          href="/gl-dash/budgets/import"
          className="inline-flex items-center px-3 py-2 bg-m-accent text-m-on-accent rounded text-sm hover:opacity-90"
        >
          Import CSV
        </Link>
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        Tenant-scoped budget headers and lines. Import period amounts by GL account (`gl_num`) or group/dimension, then compare to GL actuals.
      </p>

      {error ? (
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4 mb-6">
          <p className="text-red-400 font-medium">Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      ) : null}
      {notice ? (
        <div className="bg-green-900/20 border border-green-500/40 rounded-lg p-4 mb-6">
          <p className="text-green-300 text-sm">{notice}</p>
        </div>
      ) : null}

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
        <h2 className="text-sm font-semibold text-white mb-3">New budget</h2>
        <form onSubmit={onCreate} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            Name
            <input
              value={name}
              onChange={function (e) {
                setName(e.target.value);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
              placeholder="FY2026 Operating"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            Fiscal year
            <input
              value={fiscalYear}
              onChange={function (e) {
                setFiscalYear(e.target.value);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-m-accent"
              placeholder="2026"
            />
          </label>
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
            type="submit"
            disabled={saving || !name.trim() || !fiscalYear.trim()}
            className="px-3 py-2 bg-m-accent text-m-on-accent rounded text-sm hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Create"}
          </button>
        </form>
      </div>

      <div className="bg-m-card rounded-lg border border-m-border overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-m-border">
              <th className="px-4 py-3 text-left text-m-text-muted font-medium">Name</th>
              <th className="px-4 py-3 text-left text-m-text-muted font-medium">Fiscal year</th>
              <th className="px-4 py-3 text-left text-m-text-muted font-medium">Status</th>
              <th className="px-4 py-3 text-right text-m-text-muted font-medium">Lines</th>
              <th className="px-4 py-3 text-right text-m-text-muted font-medium">Budget</th>
            </tr>
          </thead>
          <tbody>
            {budgets.length ? (
              budgets.map(function (row) {
                return (
                  <tr key={row.id} className="border-b border-m-border/50 hover:bg-m-card/50">
                    <td className="px-4 py-3">
                      <Link href={"/gl-dash/budgets/" + row.id} className="text-white hover:text-m-accent">
                        {row.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-m-text">{row.fiscalYear}</td>
                    <td className={"px-4 py-3 " + statusClass(row.status)}>{row.status}</td>
                    <td className="px-4 py-3 text-right text-m-text">{row.lineCount}</td>
                    <td className="px-4 py-3 text-right text-white">{fmtAcct(row.totalAmount)}</td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td className="px-4 py-8 text-m-text-muted" colSpan={5}>
                  No budgets yet. Create one or import a CSV.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
