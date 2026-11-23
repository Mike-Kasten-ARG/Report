"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DashPageSkeleton } from "../../../components/DashLoadStates";
import { UiError } from "../../../components/UiStates";
import { fmtAcct, fmtPct } from "../../../lib/glFormat";
import {
  STATEMENT_MONEY_COLUMNS,
  statementColumnDrills,
  statementColumnsFor,
  statementColumnValue,
  type StatementAccountRow,
  type StatementAsOf,
  type StatementLineRow,
  type StatementMoney,
} from "../../../lib/glStatement";
import { defaultStatementScope, type StatementScope } from "../../../lib/glStatementScope";
import { useGlQuery } from "../../../lib/useGlQuery";

type MonthRow = { period: number; year: number; endDate: string; amount: number; endBal: number };

type DrillBody = {
  kind: "pl" | "bs";
  title: string;
  asOf: StatementAsOf;
  layoutName: string;
  scope: StatementScope;
  line: StatementLineRow | null;
  accounts: StatementAccountRow[];
  months: MonthRow[];
  columnLayout?: string;
  showBudgets?: boolean;
  col?: string | null;
  error?: string;
};

function moneyClass(n: number) {
  if (n < 0) return "text-rose-300 tabular-nums";
  return "text-white tabular-nums";
}

function moneyText(
  money: StatementMoney,
  key: (typeof STATEMENT_MONEY_COLUMNS)[number]["key"],
  columns: typeof STATEMENT_MONEY_COLUMNS = STATEMENT_MONEY_COLUMNS
) {
  const col = columns.find(function (c) {
    return c.key === key;
  });
  const value = statementColumnValue(money, key);
  if (col && col.format === "pct") return value == null ? "—" : fmtPct(value);
  if (value == null) return "—";
  return fmtAcct(value);
}

export default function GlStatementVariancePage() {
  const searchParams = useSearchParams();
  const query = useGlQuery();
  const kind = String(searchParams.get("kind") || "pl") === "bs" ? "bs" : "pl";
  const stmtLine = String(searchParams.get("stmtLine") || searchParams.get("line") || "").trim();
  const col = String(searchParams.get("col") || "variance");
  const [data, setData] = useState<DrillBody | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(
    function () {
      if (!stmtLine) {
        setError("Select a statement line.");
        setLoading(false);
        return;
      }
      const params = new URLSearchParams(query.suffix && query.suffix.charAt(0) === "?" ? query.suffix.slice(1) : query.suffix || "");
      params.set("kind", kind);
      params.set("stmtLine", stmtLine);
      if (col) params.set("col", col);
      setLoading(true);
      fetch("/api/gl/statements/variance?" + params.toString())
        .then(function (res) {
          return res.json();
        })
        .then(function (body) {
          if (body && body.error) setError(body.error);
          else setData(body);
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load variance drill");
          setLoading(false);
        });
    },
    [stmtLine, kind, col, query.suffix]
  );

  if (loading && !data) return <DashPageSkeleton title="Variance drill-down" kpis={0} charts={0} tables={2} />;

  const back = "/gl-dash/statements/" + kind + (query.hrefSuffix || "");
  const scope = (data && data.scope) || defaultStatementScope();
  const line = data && data.line;
  const columns = statementColumnsFor({
    kind: kind,
    columnLayout: data && data.columnLayout ? data.columnLayout : undefined,
    showBudgets: data && typeof data.showBudgets === "boolean" ? data.showBudgets : undefined,
  });
  const colMeta = columns.find(function (c) {
    return c.key === col;
  });

  function activityHref(glNum: string) {
    const params = new URLSearchParams(query.suffix && query.suffix.charAt(0) === "?" ? query.suffix.slice(1) : query.suffix || "");
    params.set("item", glNum);
    params.set("kind", kind);
    if (col && data && data.columnLayout === "trailing") params.set("col", col);
    else params.delete("col");
    return "/gl-dash/statements/activity?" + params.toString();
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{line ? line.label : "Variance drill-down"}</h1>
          <p className="text-sm text-m-text-muted mt-1">
            {(data && data.title) || (kind === "bs" ? "Balance Sheet" : "Profit & Loss")}
            {data && data.asOf ? " · " + data.asOf.label : ""}
            {" · "}
            {scope.label}
            {colMeta ? " · " + colMeta.label : ""}
            {" · accounts and monthly activity"}
          </p>
        </div>
        <Link href={back} className="ui-btn">
          Back to statement
        </Link>
      </div>
      {error ? <UiError error={error} /> : null}

      <div className="bg-m-card rounded-lg border border-m-border overflow-auto mb-6" data-testid="gl-variance-accounts">
        <table className="w-full text-sm">
          <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-m-text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Account</th>
              {columns.map(function (c) {
                return (
                  <th key={c.key} className="px-3 py-2 text-right font-medium whitespace-nowrap">
                    {c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {line ? (
              <tr className="border-t border-m-border/60" data-testid="gl-variance-line-total">
                <td className="px-3 py-2 font-semibold text-white">{line.label}</td>
                {columns.map(function (c) {
                  const value = statementColumnValue(line.money, c.key);
                  return (
                    <td
                      key={c.key}
                      className={
                        "px-3 py-2 text-right " + (c.format === "pct" ? "text-commentary" : moneyClass(value == null ? 0 : value))
                      }
                    >
                      {moneyText(line.money, c.key, columns)}
                    </td>
                  );
                })}
              </tr>
            ) : null}
            {(data && data.accounts ? data.accounts : []).map(function (acct) {
              return (
                <tr key={acct.glNum + acct.groupCode} className="border-t border-m-border/40" data-testid={"gl-variance-acct-" + acct.glNum}>
                  <td className="px-3 py-2 text-xs text-commentary">
                    <Link href={activityHref(acct.glNum)} className="hover:text-white hover:underline">
                      {acct.glNum} · {acct.glDesc || acct.groupCode}
                    </Link>
                  </td>
                  {columns.map(function (c) {
                    const value = statementColumnValue(acct.money, c.key);
                    const text = moneyText(acct.money, c.key, columns);
                    const cls =
                      "px-3 py-2 text-right text-xs " +
                      (c.format === "pct" ? "text-commentary" : moneyClass(value == null ? 0 : value));
                    if (statementColumnDrills(c)) {
                      return (
                        <td key={c.key} className={cls}>
                          <Link href={activityHref(acct.glNum)} className={moneyClass(value == null ? 0 : value)}>
                            {text}
                          </Link>
                        </td>
                      );
                    }
                    return (
                      <td key={c.key} className={cls}>
                        {text}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {data && !data.accounts.length ? (
              <tr>
                <td className="px-3 py-4 text-sm text-m-text-muted" colSpan={columns.length + 1}>
                  No accounts map to this line.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="bg-m-card rounded-lg border border-m-border overflow-auto" data-testid="gl-variance-monthly">
        <table className="w-full text-sm">
          <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-m-text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Year</th>
              <th className="px-3 py-2 text-left font-medium">Period</th>
              <th className="px-3 py-2 text-left font-medium">As of</th>
              <th className="px-3 py-2 text-right font-medium">Activity</th>
              <th className="px-3 py-2 text-right font-medium">End balance</th>
            </tr>
          </thead>
          <tbody>
            {(data && data.months ? data.months : []).map(function (row) {
              return (
                <tr key={row.year + "-" + row.period} className="border-t border-m-border/60">
                  <td className="px-3 py-2 text-white">{row.year}</td>
                  <td className="px-3 py-2 text-m-text-muted">{row.period}</td>
                  <td className="px-3 py-2 text-m-text-muted">{row.endDate || "—"}</td>
                  <td className="px-3 py-2 text-right text-white">{fmtAcct(row.amount)}</td>
                  <td className="px-3 py-2 text-right text-white">{fmtAcct(row.endBal)}</td>
                </tr>
              );
            })}
            {data && !data.months.length ? (
              <tr>
                <td className="px-3 py-4 text-sm text-m-text-muted" colSpan={5}>
                  No monthly activity for this line.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
