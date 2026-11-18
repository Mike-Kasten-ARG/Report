"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import BudgetScopeBar, { type BudgetScopeCatalog } from "../../components/BudgetScopeBar";
import BudgetVersionBar from "../../components/BudgetVersionBar";
import { CardShell } from "../../components/chrome";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import StatementChrome from "../../components/StatementChrome";
import { UiEmpty, UiError } from "../../components/UiStates";
import { fmtAcct } from "../../lib/glFormat";
import { querySuffix } from "../../lib/auth/tenantFilter";
import {
  budgetScopeLabel,
  budgetVersionLabel,
  defaultBudgetPrefs,
  type GlBudgetScope,
  type GlBudgetVersionKind,
} from "../../lib/glBudget/prefs";
import { useSelectedTenantId } from "../../lib/useTenantScope";

type BudgetRow = {
  id: string;
  name: string;
  fiscalYear: string;
  status: string;
  versionKind: GlBudgetVersionKind;
  scope: GlBudgetScope;
  tenantTag?: string;
  lineCount: number;
  totalAmount: number;
  updatedAt: string | null;
};

function statusClass(status: string) {
  if (status === "active") return "text-green-400";
  if (status === "archived") return "text-commentary";
  return "text-amber-300";
}

const emptyCatalog: BudgetScopeCatalog = {
  companies: [],
  branches: [],
  depts: [],
  accounts: [],
};

export default function GlBudgetsPage() {
  const tenantId = useSelectedTenantId();
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [catalog, setCatalog] = useState<BudgetScopeCatalog>(emptyCatalog);
  const [customer, setCustomer] = useState("");
  const [prefsReady, setPrefsReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [fiscalYear, setFiscalYear] = useState(String(new Date().getFullYear()));
  const [status, setStatus] = useState("draft");
  const [versionKind, setVersionKind] = useState<GlBudgetVersionKind>("original");
  const [scope, setScope] = useState<GlBudgetScope>(defaultBudgetPrefs().scope);
  const [saving, setSaving] = useState(false);
  const [insufficientData, setInsufficientData] = useState(false);
  const [missingBudgetBanner, setMissingBudgetBanner] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  async function reload() {
    const res = await fetch("/api/gl/budgets" + querySuffix(new URLSearchParams(), tenantId));
    const data = await res.json();
    if (data && data.dbError) setError(String(data.dbError));
    if (!res.ok && !Array.isArray(data.budgets)) throw new Error(data.error || "Failed to load budgets");
    setBudgets(Array.isArray(data.budgets) ? data.budgets : []);
    setInsufficientData(!!data.insufficientData);
    setMissingBudgetBanner(data.missingBudgetBanner ? String(data.missingBudgetBanner) : null);
    setPrefsReady(data.prefsReady !== false);
    if (data.customer && data.customer.displayLabel) setCustomer(String(data.customer.displayLabel));
    else setCustomer("");
    setLoadedFor(tenantId);
    if (data.catalog) {
      setCatalog({
        companies: Array.isArray(data.catalog.companies) ? data.catalog.companies : [],
        branches: Array.isArray(data.catalog.branches) ? data.catalog.branches : [],
        depts: Array.isArray(data.catalog.depts) ? data.catalog.depts : [],
        accounts: Array.isArray(data.catalog.accounts) ? data.catalog.accounts : [],
      });
      const companies = Array.isArray(data.catalog.companies) ? data.catalog.companies : [];
      if (companies.length === 1 && companies[0] && companies[0].tag) {
        const tag = String(companies[0].tag);
        setScope(function (prev) {
          return prev.company ? prev : Object.assign({}, prev, { company: tag });
        });
      }
    }
  }

  useEffect(
    function () {
      setCustomer("");
      setLoadedFor(null);
      reload()
        .catch(function (e) {
          setError(e && e.message ? String(e.message) : "Failed to load budgets");
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [tenantId]
  );

  const canWrite = !!tenantId;
  const customerLabel = loadedFor === tenantId ? customer : "";
  const companyLabel = customerLabel;

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/gl/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name,
          fiscalYear: fiscalYear,
          status: status,
          versionKind: versionKind,
          scope: scope,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create budget");
      setName("");
      setNotice("Created " + data.budget.name + " · " + budgetVersionLabel(data.budget.versionKind));
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Failed to create budget");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !budgets.length) {
    return <DashPageSkeleton title="GL Budgets" kpis={0} charts={0} tables={1} />;
  }

  return (
    <StatementChrome
      title="GL Budgets"
      subtitle={
        (customerLabel ? "Saved for " + customerLabel : "Tenant-scoped budget headers and lines") +
        ". Company, branch, dept, and account are labels on the header — GL actuals stay company-level."
      }
      actions={
        <>
          <Link href="/gl-dash/budgets/dashboard" className="ui-btn">
            Dashboard
          </Link>
          {canWrite ? (
            <Link href="/gl-dash/budgets/import" className="ui-btn-primary">
              Import Excel / CSV
            </Link>
          ) : null}
        </>
      }
      filterSlot={
        canWrite ? (
          <p className="text-xs text-commentary mb-4">
            Versions are Original, Revised, and Forecast of the same name and year. Import Excel/CSV and map lines onto GL accounts on the existing pipeline.
          </p>
        ) : (
          <p className="text-xs text-commentary mb-4" data-testid="budgets-pick-one-tenant">
            Pick one tenant to edit budgets
          </p>
        )
      }
    >
      {error ? <UiError error={error} /> : null}
      {insufficientData ? (
        <div className="mb-4" data-testid="gl-budget-insufficient">
          <UiEmpty>insufficient data</UiEmpty>
        </div>
      ) : null}
      {missingBudgetBanner ? (
        <div
          data-testid="gl-budget-missing-tenants"
          role="alert"
          className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-100"
        >
          {missingBudgetBanner}
        </div>
      ) : null}
      {notice ? (
        <div className="bg-green-900/20 border border-green-500/40 rounded-lg p-4 mb-6">
          <p className="text-green-300 text-sm">{notice}</p>
        </div>
      ) : null}
      {!prefsReady ? (
        <div className="card-shell card-shell-commentary mb-6">
          <div className="p-4 sm:p-5">
            <p className="card-shell-kicker">Setup</p>
            <p className="text-sm text-commentary mt-2">
              Budget versions aren&apos;t available yet. An administrator needs to finish setup. You can still create a
              budget with a name, year, and status.
            </p>
          </div>
        </div>
      ) : null}

      {canWrite ? (
      <CardShell kicker="New budget" className="mb-6">
        <form onSubmit={onCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
              Name
              <input
                value={name}
                onChange={function (e) {
                  setName(e.target.value);
                }}
                className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-h-11 focus:outline-none focus:border-m-accent"
                placeholder="FY2026 Operating"
              />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
              Fiscal year
              <input
                value={fiscalYear}
                onChange={function (e) {
                  setFiscalYear(e.target.value);
                }}
                className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-h-11 focus:outline-none focus:border-m-accent"
                placeholder="2026"
              />
            </label>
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
            <button
              type="submit"
              disabled={saving || !name.trim() || !fiscalYear.trim()}
              className="ui-btn-primary disabled:opacity-50"
            >
              {saving ? "Saving…" : "Create"}
            </button>
          </div>
          <BudgetVersionBar
            versionKind={versionKind}
            disabled={!prefsReady}
            onCreate={function (kind) {
              setVersionKind(kind);
            }}
          />
          <BudgetScopeBar
            scope={scope}
            catalog={catalog}
            disabled={!prefsReady}
            onChange={setScope}
          />
        </form>
      </CardShell>
      ) : null}

      <CardShell padded={false}>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-commentary">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Name</th>
                <th className="px-4 py-3 text-left font-medium">Version</th>
                <th className="px-4 py-3 text-left font-medium">Scope</th>
                <th className="px-4 py-3 text-left font-medium">Fiscal year</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Lines</th>
                <th className="px-4 py-3 text-right font-medium">Budget</th>
              </tr>
            </thead>
            <tbody>
              {budgets.length ? (
                budgets.map(function (row) {
                  return (
                    <tr key={row.id} className="border-t border-m-border/50 hover:bg-m-card/50">
                      <td className="px-4 py-3">
                        <Link href={"/gl-dash/budgets/" + row.id} className="text-white hover:text-m-accent">
                          {row.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-white">{budgetVersionLabel(row.versionKind)}</td>
                      <td className="px-4 py-3 text-m-text">
                        {budgetScopeLabel(row.scope || defaultBudgetPrefs().scope, {
                          companyTag: row.tenantTag || row.scope.company || (catalog.companies[0] && catalog.companies[0].tag),
                          name: row.tenantTag ? row.tenantTag.toUpperCase() : companyLabel,
                        })}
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
                  <td className="px-4 py-8 text-commentary" colSpan={7}>
                    {canWrite ? "No budgets yet. Create one or import Excel/CSV." : "No budgets yet. Pick one tenant to edit budgets"}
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
