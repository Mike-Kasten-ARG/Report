"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Area,
  AreaChart,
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
import { useDrillMenu } from "../../components/ContextMenu";
import DonutChart from "../../components/DonutChart";
import KPICard from "../../components/KPICard";
import { FilterSearchSelect, compactCount, compactMoney } from "../../components/OpenOrderControls";
import { useArQuery } from "../../lib/useArQuery";
import { formatLevelPct } from "../../lib/formatSigned";
import { clipCombinedLabel, combinedChartKey, combinedCustomerChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import { UiError } from "../../components/UiStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function Ranked({
  title,
  rows,
}: {
  title: string;
  rows: any[];
}) {
  const { go } = useDrillMenu();
  const data = (rows || []).map((row) => ({
    ...row,
    chartKey: combinedChartKey(row, row.cust || row.name || ""),
    label: clipCombinedLabel(combinedCustomerChartLabel({ tenantTag: row.tenantTag || row.tenant, cust: row.cust, name: row.name }), 22),
    rankValue: Number(row.pct || 0),
  }));
  return (
    <ChartContainer title={title}>
      {!data.length ? (
        <p className="text-sm text-m-text-muted">No rows for this filter.</p>
      ) : (
        <div style={{ height: Math.max(220, data.length * 40) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
              <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
              <XAxis type="number" tick={TICK} domain={[0, 100]} tickFormatter={(v) => Number(v).toFixed(0) + "%"} />
              <YAxis type="category" dataKey="label" tick={TICK} width={168} interval={0} />
              <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
              <Bar
                dataKey="rankValue"
                fill="#c2185b"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(item: any) => {
                  const row = item?.payload || item;
                  const customer = String(row?.cust || row?.name || "").trim();
                  if (customer) go(withRowTenant({ dash: "ar-paid", metric: "arPaid", customer }, row));
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartContainer>
  );
}

export default function ArPaidInvoicesPage() {
  const query = useArQuery();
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
    fetch("/api/ar/paid" + query.suffix)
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
    return <DashPageSkeleton title="AR Paid Invoices" kpis={4} charts={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">AR Paid Invoices</h1>
        <UiError error={error} />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const timeline = data?.timeline || [];
  const discounts = data?.discounts || [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">AR Paid Invoices</h1>
        <FilterSearchSelect
          title="Customer"
          value={query.customer}
          options={data?.customers || []}
          allLabel="All customers"
          searchPlaceholder="Search customers"
          onChange={(v) => setParam("customer", v)}
        />
      </div>
      <p className="text-lg text-m-text-muted mb-6">{query.customer || "All customers"}</p>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard title="Invoices Paid" value={compactCount(kpis.invoices || 0)} drilldown={{ dash: "ar-paid", metric: "arPaid" }} />
        <KPICard title="$ Paid" value={compactMoney(kpis.paid || 0)} drilldown={{ dash: "ar-paid", metric: "arPaidAmt" }} />
        <KPICard title="AR % Paid on Time" value={formatLevelPct(kpis.onTimePct, { alreadyPercent: true, digits: 2, empty: "0.00%" })} drilldown={{ dash: "ar-paid", metric: "arPaidOnTime", paidOnTime: "1" }} />
        <KPICard title="Discounts Applied" value={compactMoney(kpis.discount || 0)} drilldown={{ dash: "ar-paid", metric: "arDiscTaken" }} />
        <KPICard title="DPO" value={Number(kpis.dpo || 0).toFixed(2)} drilldown={{ dash: "ar-paid", metric: "arDpo" }} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-7">
          <ChartContainer title="Paid on Time %">
            <p className="text-[10px] text-m-text-muted mb-2">Discounted vs non-discounted customers.</p>
            <div className="ar-paid-on-time-chart h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={timeline}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  onClick={(state: any) => {
                    const month = state?.activeLabel;
                    if (month) go({ dash: "ar-paid", metric: "arPaid", period: String(month) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                  <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
                  <Legend />
                  <Area type="monotone" dataKey="discounted" stroke="#3b82f6" fill="rgba(59,130,246,0.35)" name="Discounted Customer" />
                  <Area type="monotone" dataKey="nonDiscounted" stroke="#c2185b" fill="rgba(194,24,91,0.28)" name="Non-Discounted Customer" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-5">
          <ChartContainer title="Discounts Over Time">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={discounts}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  onClick={(state: any) => {
                    const period = state?.activeLabel;
                    if (period) go({ dash: "ar-paid", metric: "arDiscTaken", period: String(period) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="period" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                  <Line type="monotone" dataKey="value" stroke="#c2185b" dot={{ r: 3 }} name="Discounts" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5">
          <ChartContainer title="Adjustments by GL">
            <DonutChart
              rows={data?.adjustments || []}
              drilldownFor={(row) => ({ dash: "ar-paid", metric: "arPaid", gl: row.label })}
            />
          </ChartContainer>
        </div>
        <div className="xl:col-span-7">
          <Ranked
            title="Top & Bottom Customers (% Paid on Time)"
            rows={[].concat(data?.topOnTime || [], data?.bottomOnTime || [])}
          />
        </div>
      </div>
    </div>
  );
}
