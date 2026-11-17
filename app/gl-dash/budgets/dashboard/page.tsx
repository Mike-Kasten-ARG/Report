"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../../components/ChartContainer";
import { DashPageSkeleton } from "../../../components/DashLoadStates";
import KPICard from "../../../components/KPICard";
import { UiEmpty, UiError } from "../../../components/UiStates";
import { compactMoney } from "../../../components/OpenOrderControls";
import { fmtAcct, fmtPct } from "../../../lib/glFormat";
import { useGlQuery } from "../../../lib/useGlQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

type Choice = {
  budgetId: string;
  name: string;
  fiscalYear: string;
  status: string;
  versionLabel: string;
  scopeLabel: string;
};

type MonthRow = {
  period: number;
  label: string;
  budget: number;
  actual: number | null;
  variance: number | null;
};

type GroupRow = {
  code: string;
  name: string;
  budget: number;
  actual: number | null;
  variance: number | null;
  variancePct: number | null;
};

type AccountRow = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  groupName: string;
  budget: number;
  actual: number | null;
  variance: number | null;
  variancePct: number | null;
};

type Dashboard = {
  asOfPeriod: number;
  windowLabel: string;
  hasActuals: boolean;
  annualBudget: number;
  monthlyBudget: number;
  ytdBudget: number;
  ytdActual: number | null;
  variance: number | null;
  variancePct: number | null;
  accountCount: number;
  lineCount: number;
  months: MonthRow[];
  groups: GroupRow[];
  accounts: AccountRow[];
};

type Payload = {
  choices: Choice[];
  selected: Choice | null;
  dashboard: Dashboard | null;
  customer?: { displayLabel?: string };
  dbError?: string;
  error?: string;
};

function moneyClass(n: number | null) {
  if (n == null || Math.abs(n) < 0.005) return "text-white";
  if (n > 0) return "text-green-400";
  return "text-red-400";
}

function choiceLabel(row: Choice) {
  return row.name + " · " + row.fiscalYear + " · " + row.versionLabel;
}

export default function GlBudgetDashboardPage() {
  const query = useGlQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const budgetId = searchParams.get("budget") || "";
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(
    function () {
      const params = new URLSearchParams(
        query.suffix && query.suffix.charAt(0) === "?" ? query.suffix.slice(1) : query.suffix || ""
      );
      if (budgetId) params.set("budget", budgetId);
      setLoading(true);
      setError(null);
      fetch("/api/gl/budgets/dashboard?" + params.toString())
        .then(function (res) {
          return res.json().then(function (body) {
            return { ok: res.ok, body: body as Payload };
          });
        })
        .then(function (res) {
          if (!res.ok) throw new Error(res.body.error || "Failed to load budget dashboard");
          setData(res.body);
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load budget dashboard");
          setLoading(false);
        });
    },
    [query.suffix, budgetId]
  );

  function onBudget(id: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (!id) params.delete("budget");
    else params.set("budget", id);
    const qs = params.toString();
    router.replace(qs ? "/gl-dash/budgets/dashboard?" + qs : "/gl-dash/budgets/dashboard");
  }

  if (loading && !data) {
    return <DashPageSkeleton title="Budget Dashboard" kpis={4} charts={2} tables={1} />;
  }
  if (error && !data) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold text-white">Budget Dashboard</h1>
        <UiError error={error} />
      </div>
    );
  }
  if (!data) return null;

  const dash = data.dashboard;
  const selected = data.selected;
  const compare = !!(dash && dash.asOfPeriod > 0);
  const customer = data.customer && data.customer.displayLabel ? data.customer.displayLabel : "";

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Budget Dashboard</h1>
          <p className="mt-1 text-sm text-m-text-muted">
            {selected
              ? selected.name +
                " · FY " +
                selected.fiscalYear +
                " · " +
                selected.versionLabel +
                (customer ? " · " + customer : "") +
                (selected.scopeLabel ? " · " + selected.scopeLabel : "")
              : "Budget versus the general ledger for the selected company."}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {data.choices.length ? (
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
              Budget
              <select
                value={selected ? selected.budgetId : ""}
                onChange={function (e) {
                  onBudget(e.target.value);
                }}
                className="min-h-11 rounded border border-m-border bg-m-dark px-2 py-1.5 text-sm text-white focus:border-m-accent focus:outline-none"
                data-testid="budget-dashboard-picker"
              >
                {data.choices.map(function (row) {
                  return (
                    <option key={row.budgetId} value={row.budgetId}>
                      {choiceLabel(row)}
                    </option>
                  );
                })}
              </select>
            </label>
          ) : null}
          {selected ? (
            <Link href={"/gl-dash/budgets/" + selected.budgetId} className="ui-btn">
              Open lines
            </Link>
          ) : (
            <Link href="/gl-dash/budgets" className="ui-btn-primary">
              Budgets
            </Link>
          )}
        </div>
      </div>

      {data.dbError ? <UiError error={data.dbError} /> : null}

      {!data.dbError && (!dash || !selected) ? (
        <UiEmpty>
          <p>No budget is saved for this company yet.</p>
          <Link href="/gl-dash/budgets" className="ui-btn mt-3 inline-flex">
            Create or import a budget
          </Link>
        </UiEmpty>
      ) : (
        <>
          <p className="mb-6 text-sm text-m-text-muted">
            {compare
              ? dash.windowLabel +
                ". Variance is actual minus budget. Months after the as-of period stay on the plan only."
              : "No ledger actuals for this fiscal year yet. The charts are the full-year plan, spread by month."}
          </p>

          <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KPICard
              title={compare ? "Budget " + dash.windowLabel : "Annual budget"}
              value={fmtAcct(compare ? dash.ytdBudget : dash.annualBudget)}
              subtitle={compare ? "Through the as-of month" : "Sum of every budget line"}
            />
            {compare ? (
              <KPICard
                title="Actual"
                value={fmtAcct(dash.ytdActual)}
                subtitle={dash.hasActuals ? dash.windowLabel : "No activity on these accounts yet"}
              />
            ) : (
              <KPICard title="Monthly budget" value={fmtAcct(dash.monthlyBudget)} subtitle="Average of months with an amount" />
            )}
            {compare ? (
              <KPICard
                title="Variance"
                value={fmtAcct(dash.variance)}
                subtitle={dash.variancePct == null ? "Actual − budget" : "Actual − budget · " + fmtPct(dash.variancePct)}
                valueClassName={moneyClass(dash.variance)}
              />
            ) : (
              <KPICard title="Accounts" value={String(dash.accountCount)} subtitle={dash.lineCount + " monthly lines"} />
            )}
            <KPICard
              title={compare ? "Full-year budget" : "Status"}
              value={compare ? fmtAcct(dash.annualBudget) : selected.status}
              subtitle={compare ? selected.status + " · " + dash.accountCount + " accounts" : selected.versionLabel}
            />
          </div>

          <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <ChartContainer title={compare ? "Budget and actual by month" : "Budget by month"}>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dash.months} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                      <XAxis dataKey="label" tick={TICK} />
                      <YAxis tick={TICK} tickFormatter={function (v) { return compactMoney(Number(v)); }} />
                      <Tooltip formatter={function (v: any) { return fmtAcct(Number(v || 0)); }} />
                      <Legend />
                      <Bar dataKey="budget" name="Budget" fill="#60a5fa" radius={[4, 4, 0, 0]} />
                      {compare ? <Bar dataKey="actual" name="Actual" fill="#f97316" radius={[4, 4, 0, 0]} /> : null}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartContainer>
            </div>
            <div className="xl:col-span-5">
              <ChartContainer title={"Account groups · " + dash.windowLabel}>
                {!dash.groups.length ? (
                  <p className="text-sm text-m-text-muted">No account groups on this budget.</p>
                ) : (
                  <div style={{ height: Math.max(260, dash.groups.length * 36) }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dash.groups} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                        <XAxis type="number" tick={TICK} tickFormatter={function (v) { return compactMoney(Number(v)); }} />
                        <YAxis type="category" dataKey="name" tick={TICK} width={140} interval={0} />
                        <Tooltip formatter={function (v: any) { return fmtAcct(Number(v || 0)); }} />
                        <Legend />
                        <Bar dataKey="budget" name="Budget" fill="#6d2b78" radius={[0, 4, 4, 0]} />
                        {compare ? <Bar dataKey="actual" name="Actual" fill="#c2185b" radius={[0, 4, 4, 0]} /> : null}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </ChartContainer>
            </div>
          </div>

          <div className="overflow-auto rounded-lg border border-m-border bg-m-card">
            <p className="border-b border-m-border px-3 py-2 text-xs text-m-text-muted">
              {dash.windowLabel} by account. Credits stay negative.
            </p>
            <table className="w-full text-sm" data-testid="budget-dashboard-accounts">
              <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-m-text-muted">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Account</th>
                  <th className="px-3 py-2 text-left font-medium">Description</th>
                  <th className="px-3 py-2 text-left font-medium">Group</th>
                  <th className="px-3 py-2 text-right font-medium">Budget</th>
                  {compare ? <th className="px-3 py-2 text-right font-medium">Actual</th> : null}
                  {compare ? <th className="px-3 py-2 text-right font-medium">Variance</th> : null}
                  {compare ? <th className="px-3 py-2 text-right font-medium">Var %</th> : null}
                </tr>
              </thead>
              <tbody>
                {dash.accounts.map(function (row) {
                  return (
                    <tr key={row.glNum + "|" + row.groupCode} className="border-t border-m-border/60">
                      <td className="px-3 py-2 font-medium text-white">{row.glNum || "—"}</td>
                      <td className="px-3 py-2 text-m-text">{row.glDesc || "—"}</td>
                      <td className="px-3 py-2 text-m-text">{row.groupName}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-white">{fmtAcct(row.budget)}</td>
                      {compare ? (
                        <td className="px-3 py-2 text-right tabular-nums text-m-text">{fmtAcct(row.actual)}</td>
                      ) : null}
                      {compare ? (
                        <td className={"px-3 py-2 text-right tabular-nums " + moneyClass(row.variance)}>{fmtAcct(row.variance)}</td>
                      ) : null}
                      {compare ? (
                        <td className={"px-3 py-2 text-right tabular-nums " + moneyClass(row.variancePct)}>
                          {row.variancePct == null ? "—" : fmtPct(row.variancePct)}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
