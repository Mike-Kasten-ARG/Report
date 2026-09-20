"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import FinancialPeriodSelector from "../../components/FinancialPeriodSelector";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import { UiError } from "../../components/UiStates";
import {
  formatReportValue,
  type FinancialReportingPackage,
} from "../../lib/financial-reporting";
import { useGlQuery } from "../../lib/useGlQuery";

export default function FinancialReportingPeriodPage() {
  const query = useGlQuery();
  const searchParams = useSearchParams();
  const cal = searchParams.get("cal") || "";
  const periodKey = searchParams.get("periodKey") || "";
  const [data, setData] = useState<FinancialReportingPackage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(
    function () {
      const params = new URLSearchParams(
        query.suffix && query.suffix.charAt(0) === "?" ? query.suffix.slice(1) : query.suffix || ""
      );
      if (cal) params.set("cal", cal);
      if (periodKey) params.set("periodKey", periodKey);
      setLoading(true);
      setError(null);
      fetch("/api/gl/financial-reporting?" + params.toString())
        .then(function (res) {
          return res.json();
        })
        .then(function (body) {
          if (body && body.error) setError(body.error);
          else setData(body);
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to load financial reporting period");
          setLoading(false);
        });
    },
    [query.suffix, cal, periodKey]
  );

  if (loading && !data) {
    return <DashPageSkeleton title="Financial reports" kpis={3} charts={0} tables={1} />;
  }
  if (error && !data) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold text-white">Financial reports</h1>
        <UiError error={error} />
      </div>
    );
  }
  if (!data) return null;

  const period = data.period;
  const hrefQs = query.hrefSuffix || "";
  const pl = data.statements.pl;
  const previewLines = pl
    ? pl.lines.filter(function (line) {
        return line.kind === "total" || line.kind === "subtotal";
      }).slice(0, 8)
    : [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Financial reports</h1>
          <p className="mt-1 text-sm text-m-text-muted">
            Period foundation for the reporting package. Calendar month and fiscal period stay in
            sync from the GL close. {data.scope && data.scope.kind === "branch" && data.scope.branch
              ? "Branch " + data.scope.branch + " from Filters."
              : "Consolidated company — All branches."}{" "}
            Other report pages and PDF use this selection.
          </p>
        </div>
        {period ? (
          <p className="text-sm text-white" data-testid="financial-period-as-of">
            {period.label} · {period.fiscalLabel}
            {period.endDate ? " · close " + period.endDate : ""}
          </p>
        ) : (
          <p className="text-sm text-m-text-muted">No GL periods for this tenant.</p>
        )}
      </div>

      <div className="mb-6">
        <FinancialPeriodSelector catalog={data.catalog} period={period} />
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {data.headlines.map(function (row) {
          return (
            <KPICard
              key={row.id}
              title={row.label}
              value={formatReportValue(row.format, row.value)}
              subtitle={period ? period.fiscalLabel : ""}
            />
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={"/gl-dash/statements/pl" + hrefQs} className="ui-btn">
          Open P&L
        </Link>
        <Link href={"/gl-dash/statements/bs" + hrefQs} className="ui-btn">
          Open balance sheet
        </Link>
        <Link href={"/gl-dash/cash-flow" + hrefQs} className="ui-btn">
          Open cash flow
        </Link>
        {period ? (
          <a
            href={"/api/gl/statements?kind=pl&format=pdf&year=" + period.fiscalYear + "&month=" + period.fiscalPeriod}
            className="ui-btn-primary"
          >
            P&L PDF
          </a>
        ) : null}
      </div>

      <div className="overflow-auto rounded-lg border border-m-border bg-m-card">
        <table className="w-full text-sm" data-testid="financial-report-columns">
          <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-m-text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Line</th>
              {data.columns.map(function (col) {
                return (
                  <th key={col.id} className="px-3 py-2 text-right font-medium">
                    {col.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {!previewLines.length ? (
              <tr>
                <td className="px-3 py-4 text-sm text-m-text-muted" colSpan={data.columns.length + 1}>
                  No statement lines for this period.
                </td>
              </tr>
            ) : (
              previewLines.map(function (line) {
                return (
                  <tr key={line.id} className="border-t border-m-border/60">
                    <td className="px-3 py-2 font-medium text-white">{line.label}</td>
                    {data.columns.map(function (col) {
                      return (
                        <td key={col.id} className="px-3 py-2 text-right tabular-nums text-m-text">
                          {formatReportValue(col.format, line.values[col.id])}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
