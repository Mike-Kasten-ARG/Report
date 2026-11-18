"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import { UiError } from "../../components/UiStates";
import { FilterMultiSelect, FilterSelect, compactMoney } from "../../components/OpenOrderControls";
import { formatLevelPct } from "../../lib/formatSigned";
import { formatDate } from "../../lib/format/display";
import { GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL } from "../../lib/glCopy";
import { fmtAcct, fmtRatio } from "../../lib/glFormat";
import { useGlQuery } from "../../lib/useGlQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function accountGroupName(row: { group?: string; label?: string }) {
  const code = String(row.group || "").trim();
  const desc = String(row.label || "").trim();
  const technical =
    !desc ||
    desc.toUpperCase() === code.toUpperCase() ||
    /catch-all|dedupe|\bSQL\b|TODO\(backend\)/i.test(desc);
  if (technical) return code.toUpperCase() === "IS" ? "Income summary" : "Other";
  return desc;
}

export default function GlOverviewPage() {
  const query = useGlQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const setGroups = useCallback(
    (values: string[]) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!values.length) params.delete("group");
      else params.set("group", values.join(","));
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/gl/overview" + query.suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else setData(d);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [query.suffix]);

  if (loading && !data) {
    return <DashPageSkeleton title="GL Overview" kpis={4} charts={2} />;
  }

  if (error && !data) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">GL Overview</h1>
        <UiError error={error} />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const compare = data?.compare || [];
  const series = (data?.series || []).map(function (row: any) {
    const future = row.kind === "future";
    return {
      ...row,
      actualQuick: future ? null : row.quickRatio,
      futureQuick: future ? row.quickRatio : null,
      actualMom: future ? null : row.mom,
    };
  });
  const view = (data?.series || []).map(function (row: any) {
    const future = row.kind === "future";
    return {
      ...row,
      actualValue: future ? null : row.value,
      futureValue: future ? row.value : null,
    };
  });
  const futureMonths = (data?.futureSeries || []).map(function (row: any) {
    return row.month || row.key;
  });
  const futureNote =
    data?.futureNote ||
    (futureMonths.length
      ? futureMonths.join(", ") + " labeled Budget / Future — not in actual KPIs, YTD, or variance."
      : "");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">GL Overview</h1>
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect
            title="Report"
            value={query.report}
            options={data?.reports || ["Income Statement", "Balance Sheet"]}
            allLabel="Income statement & balance sheet"
            onChange={(v) => setParam("report", v)}
          />
          <FilterMultiSelect
            title="Account group"
            values={query.groups}
            options={data?.groups || []}
            allLabel="All groups"
            onChange={setGroups}
          />
        </div>
      </div>
      <p className="text-lg text-m-text-muted mb-2">
        {query.groupLabel} · as of {formatDate(kpis.asOf) || "—"} (actuals)
      </p>
      {futureNote ? (
        <p className="text-xs text-m-text-muted mb-6">{futureNote}</p>
      ) : (
        <div className="mb-6" />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard title={(kpis.acYear || "") + " End Balance"} value={fmtAcct(kpis.endBalance)} subtitle="Selected groups, latest actual period" />
        <KPICard
          title={GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL}
          value={kpis.netSalesInsufficient ? "insufficient data" : compactMoney(kpis.netSales || 0)}
          subtitle="Actuals through the as-of month"
        />
        <KPICard
          title="Gross Margin %"
          value={kpis.grossMarginInsufficient ? "insufficient data" : formatLevelPct(kpis.grossMarginPct)}
          subtitle="Actuals through the as-of month, after cost of sales"
        />
        <KPICard
          title="Quick Ratio"
          value={kpis.quickRatioInsufficient ? "insufficient data" : fmtRatio(kpis.quickRatio)}
          subtitle="(Current assets − inventory) / current liabilities"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-7">
          <ChartContainer title="Quick Ratio and MoM by Date">
            <p className="text-[10px] text-m-text-muted mb-2">
              Company-wide liquidity from actuals. Dashed Budget / Future months are not in MoM or KPIs.
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis yAxisId="left" tick={TICK} />
                  <YAxis yAxisId="right" orientation="right" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip />
                  <Legend />
                  <Line yAxisId="left" type="monotone" dataKey="actualQuick" name="Quick Ratio (actual)" stroke="#f97316" dot={false} connectNulls={false} />
                  <Line yAxisId="left" type="monotone" dataKey="futureQuick" name="Budget / Future" stroke="#9e8fb8" strokeDasharray="6 4" dot={false} connectNulls={false} />
                  <Line yAxisId="right" type="monotone" dataKey="actualMom" name="Working Capital MoM" stroke="#3b82f6" dot={false} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-5">
          <ChartContainer title="View by Time">
            <p className="text-[10px] text-m-text-muted mb-2">
              {query.groups.length ? query.groupLabel + " monthly activity / rolling balance." : "All selected groups combined."}{" "}
              Actuals only in the solid line.
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={view} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip formatter={(v: any) => fmtAcct(Number(v || 0))} />
                  <Legend />
                  <Line type="monotone" dataKey="actualValue" name="Actual" stroke="#60a5fa" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="monotone" dataKey="futureValue" name="Budget / Future" stroke="#9e8fb8" strokeDasharray="6 4" strokeWidth={2} dot={false} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>

      <ChartContainer title={"Account groups · " + (kpis.pyYear || "Prior year") + " vs " + (kpis.acYear || "This year")}>
        {!compare.length ? (
          <p className="text-sm text-m-text-muted">No groups for this filter.</p>
        ) : (
          <div style={{ height: Math.max(260, compare.length * 36) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={compare.map(function (row: any) {
                  return Object.assign({}, row, { name: accountGroupName(row) });
                })}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                <YAxis type="category" dataKey="name" tick={TICK} width={160} interval={0} />
                <Tooltip formatter={(v: any) => fmtAcct(Number(v || 0))} />
                <Legend />
                <Bar dataKey="py" name={String(kpis.pyYear || "Prior year")} fill="#6d2b78" radius={[0, 4, 4, 0]} />
                <Bar dataKey="ac" name={String(kpis.acYear || "This year")} fill="#c2185b" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartContainer>
    </div>
  );
}
