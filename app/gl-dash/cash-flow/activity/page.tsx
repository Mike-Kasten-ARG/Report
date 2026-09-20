"use client";

/**
 * CF account monthly activity. Separate from P&L/BS
 * /gl-dash/statements/activity so Coder 4 scope work stays on that page.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DashPageSkeleton } from "../../../components/DashLoadStates";
import { UiEmpty, UiError } from "../../../components/UiStates";
import { fmtAcct } from "../../../lib/glFormat";
import { useGlQuery } from "../../../lib/useGlQuery";

type MonthRow = { period: number; year: number; endDate: string; amount: number; endBal: number };

export default function CashFlowAccountActivityPage() {
  const query = useGlQuery();
  const searchParams = useSearchParams();
  const item = String(searchParams.get("item") || query.item || "").trim();
  const [months, setMonths] = useState<MonthRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(
    function () {
      if (!item) {
        setError("");
        setMonths([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      const params = new URLSearchParams(query.suffix && query.suffix.charAt(0) === "?" ? query.suffix.slice(1) : query.suffix || "");
      params.set("item", item);
      fetch("/api/gl/statements/activity?" + params.toString())
        .then(function (res) {
          return res.json();
        })
        .then(function (body) {
          if (body && body.error) setError(body.error);
          else {
            setError("");
            setMonths(body.months || []);
          }
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load activity");
          setLoading(false);
        });
    },
    [item, query.suffix]
  );

  if (loading) return <DashPageSkeleton title="Cash Flow account activity" kpis={0} charts={0} tables={1} />;

  const backHref = "/gl-dash/cash-flow" + (query.hrefSuffix || "");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Cash Flow account activity</h1>
          <p className="text-sm text-m-text-muted mt-1">
            {item || "No account"} · monthly activity and ending balance for this GL account
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={backHref} className="ui-btn">
            Back to Cash Flow
          </Link>
          {item ? (
            <Link href={"/gl-dash/raw?item=" + encodeURIComponent(item)} className="ui-btn-primary">
              Raw balance
            </Link>
          ) : null}
        </div>
      </div>
      {!item ? (
        <UiEmpty>Select a GL account from a cash-flow line to see monthly activity.</UiEmpty>
      ) : error ? (
        <UiError error={error} />
      ) : !months.length ? (
        <UiEmpty>No monthly activity for this account this span.</UiEmpty>
      ) : (
        <div className="bg-m-card rounded-lg border border-m-border overflow-auto" data-testid="cf-account-activity">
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
              {months.map(function (row) {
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
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
