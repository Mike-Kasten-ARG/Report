"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { useDrillMenu } from "../../components/ContextMenu";
import DonutChart from "../../components/DonutChart";
import KPICard from "../../components/KPICard";
import { FilterSelect, compactCount, compactMoney } from "../../components/OpenOrderControls";
import { outstandingQuoteTotals } from "../../lib/quoteDashboardStatus";
import { formatLevelPct } from "../../lib/formatSigned";
import { useOpenOrderQuery } from "../../lib/useOpenOrderQuery";
import { combinedChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";
import ProductExclusionNote from "../../components/ProductExclusionNote";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const EXPIRE_OPTIONS = ["7", "14", "30", "60", "expired"];

export default function OpenQuotesPage() {
  const query = useOpenOrderQuery();
  const { go } = useDrillMenu();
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

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/quotes" + query.suffix)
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
    return <DashPageSkeleton title="Quotes" kpis={6} charts={1} tables={1} />;
  }

  if (error) {
    return <UiError title="Quotes" error={error} />;
  }

  const kpis = data?.kpis || {};
  const open = outstandingQuoteTotals(kpis);
  const timeline = data?.timeline || [];
  const branchRows = (data?.branches || []).map((row: any) => ({
    ...row,
    branch: row.branch || row.label,
    displayLabel: combinedChartLabel(row, row.branch || row.label),
  }));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-white">Quotes</h1>
        <FilterSelect
          title="Days until expiration"
          value={query.expireDays}
          options={EXPIRE_OPTIONS}
          allLabel="All"
          onChange={(v) => setParam("expireDays", v)}
        />
      </div>
      <ProductExclusionNote exclusions={data?.excludedTenants} className="text-[11px] leading-snug text-m-text-muted -mt-2 mb-4" />

      <div className="flex flex-wrap items-end gap-3 mb-6">
        <FilterSelect title="Warehouse" value={query.warehouse} options={data?.warehouses || []} allLabel="All warehouses" onChange={(v) => setParam("warehouse", v)} />
        <FilterSelect title="Writer" value={query.writer} options={data?.writers || []} allLabel="All writers" onChange={(v) => setParam("writer", v)} />
        <FilterSelect title="Customer" value={query.customer} options={data?.customers || []} allLabel="All customers" onChange={(v) => setParam("customer", v)} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4 mb-4">
        <KPICard title="Quoted $" value={compactMoney(kpis.quoted || 0)} drilldown={{ dash: "quotes", metric: "quoted" }} />
        <KPICard title="Quoted Gross Profit $" value={compactMoney(kpis.gp || 0)} drilldown={{ dash: "quotes", metric: "quotedGp" }} />
        <KPICard title="Quoted Gross Profit %" value={formatLevelPct(kpis.gpPct, { alreadyPercent: true, digits: 2, empty: "0.00", suffix: "" })} drilldown={{ dash: "quotes", metric: "quotedGpPct" }} />
        <KPICard title="# of Quotes" value={compactCount(kpis.quotes || 0)} drilldown={{ dash: "quotes", metric: "quoteCount" }} />
        <KPICard title="Open $" value={compactMoney(open.sales)} drilldown={{ dash: "quotes", metric: "quoteOpen" }} />
        <KPICard title="Open #" value={compactCount(open.count)} drilldown={{ dash: "quotes", metric: "quoteOpen" }} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <KPICard title="% Quotes Fulfilled" value={formatLevelPct(kpis.fulfilledPct, { alreadyPercent: true, digits: 2, empty: "0.00%" })} drilldown={{ dash: "quotes", metric: "quoteFulfilled" }} />
        <KPICard title="% Quotes Expired" value={formatLevelPct(kpis.expiredPct, { alreadyPercent: true, digits: 2, empty: "0.00%" })} drilldown={{ dash: "quotes", metric: "quoteExpired" }} />
        <KPICard title="% Quotes Open" value={formatLevelPct(kpis.openPct, { alreadyPercent: true, digits: 2, empty: "0.00%" })} drilldown={{ dash: "quotes", metric: "quoteOpen" }} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7">
          <ChartContainer title="Quotes Fulfilled % Timeline">
            <p className="text-[10px] text-m-text-muted mb-2">Share of quotes written that month that later converted.</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={timeline}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  onClick={(state: any) => {
                    const month = state?.activeLabel;
                    if (month) go({ dash: "quotes", metric: "quoted", period: String(month) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                  <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
                  {data?.avgPct != null ? (
                    <ReferenceLine y={data.avgPct} stroke="#9e8fb8" strokeDasharray="4 4" label={{ value: data.avgPct.toFixed(1) + "%", fill: "#9e8fb8", fontSize: 10 }} />
                  ) : null}
                  <Area type="monotone" dataKey="pct" stroke="#c2185b" fill="rgba(194,24,91,0.35)" name="% Fulfilled" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-5 space-y-6">
          <ChartContainer title="Quote Conversion Breakdown">
            <DonutChart
              rows={data?.conversion || []}
              drilldownFor={(row) => withRowTenant({ dash: "quotes", metric: "quoted", status: row.label }, row)}
            />
          </ChartContainer>
          <ChartContainer title="# of Quotes by Branch">
            <DonutChart
              rows={branchRows}
              nameKey="displayLabel"
              drilldownFor={(row) =>
                withRowTenant({ dash: "quotes", metric: "quoteCount", branch: row.branch || row.label }, row)
              }
            />
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}
