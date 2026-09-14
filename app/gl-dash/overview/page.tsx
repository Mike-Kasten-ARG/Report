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
import KPICard from "../../components/KPICard";
import { FilterMultiSelect, FilterSelect, compactMoney } from "../../components/OpenOrderControls";
import { fmtAcct, fmtPct, fmtRatio } from "../../lib/glFormat";
import { useGlQuery } from "../../lib/useGlQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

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
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">GL Overview</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const compare = data?.compare || [];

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
            title="GROUP"
            values={query.groups}
            options={data?.groups || []}
            allLabel="All groups"
            onChange={setGroups}
          />
        </div>
      </div>
      <p className="text-lg text-m-text-muted mb-6">
        {query.groupLabel} · as of {kpis.asOf || "—"}
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard title={(kpis.acYear || "") + " End Balance"} value={fmtAcct(kpis.endBalance)} subtitle="Selected groups, latest period" />
        <KPICard title="Net Sales YTD" value={compactMoney(kpis.netSales || 0)} subtitle="PSI + other sales + discounts" />
        <KPICard title="Gross Margin %" value={fmtPct(kpis.grossMarginPct)} subtitle="Sales after COS" />
        <KPICard title="Quick Ratio" value={fmtRatio(kpis.quickRatio)} subtitle="(Current assets − inventory) / current liabilities" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-7">
          <ChartContainer title="Quick Ratio and MoM by Date">
            <p className="text-[10px] text-m-text-muted mb-2">Company-wide liquidity. MoM is the change in working capital.</p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.series || []} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis yAxisId="left" tick={TICK} />
                  <YAxis yAxisId="right" orientation="right" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip />
                  <Legend />
                  <Line yAxisId="left" type="monotone" dataKey="quickRatio" name="Quick Ratio" stroke="#f97316" dot={false} />
                  <Line yAxisId="right" type="monotone" dataKey="mom" name="Working Capital MoM" stroke="#3b82f6" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-5">
          <ChartContainer title="View by Time">
            <p className="text-[10px] text-m-text-muted mb-2">
              {query.groups.length ? query.groupLabel + " monthly activity / rolling balance." : "All selected groups combined."}
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.view || []} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip formatter={(v: any) => fmtAcct(Number(v || 0))} />
                  <Line type="monotone" dataKey="value" name="Total Value" stroke="#60a5fa" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>

      <ChartContainer title={"Total Value by GROUP · " + (kpis.pyYear || "PY") + " vs " + (kpis.acYear || "AC")}>
        {!compare.length ? (
          <p className="text-sm text-m-text-muted">No groups for this filter.</p>
        ) : (
          <div style={{ height: Math.max(260, compare.length * 36) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compare} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                <YAxis type="category" dataKey="group" tick={TICK} width={120} interval={0} />
                <Tooltip formatter={(v: any) => fmtAcct(Number(v || 0))} />
                <Legend />
                <Bar dataKey="py" name="PY" fill="#6d2b78" radius={[0, 4, 4, 0]} />
                <Bar dataKey="ac" name="AC" fill="#c2185b" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartContainer>
    </div>
  );
}
