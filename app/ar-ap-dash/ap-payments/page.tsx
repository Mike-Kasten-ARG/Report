"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { useDrillMenu } from "../../components/ContextMenu";
import DonutChart from "../../components/DonutChart";
import KPICard from "../../components/KPICard";
import { FilterSearchSelect, FilterSelect, compactCount, compactMoney } from "../../components/OpenOrderControls";
import { useApQuery } from "../../lib/useApQuery";
import { clipCombinedLabel, combinedChartKey, combinedVendorChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import { DashPageSkeleton } from "../../components/DashLoadStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const PAY_STATUS = ["On Time", "Late"];

export default function ApPaymentsPage() {
  const query = useApQuery();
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
    fetch("/api/ap/paid" + query.suffix)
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
    return <DashPageSkeleton title="AP Payments" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">AP Payments</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const vendors = (data?.vendors || []).map((row: any) => ({
    ...row,
    chartKey: combinedChartKey(row, row.name || row.vendor || ""),
    label: clipCombinedLabel(combinedVendorChartLabel({ tenantTag: row.tenantTag || row.tenant, vendor: row.vendor, name: row.name }), 22),
  }));
  const discounts = data?.discounts || [];
  const timeline = data?.timeline || [];
  const statusOptions = (data?.statusOptions || []).length ? data.statusOptions : PAY_STATUS;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">AP Payments</h1>
        <FilterSearchSelect
          title="Vendor"
          value={query.vendor}
          options={data?.vendorOptions || []}
          allLabel="All vendors"
          searchPlaceholder="Search vendors"
          onChange={(v) => setParam("vendor", v)}
        />
      </div>
      <p className="text-lg text-m-text-muted mb-6">{query.vendor || "All vendors"}</p>

      <div className="flex flex-wrap items-end gap-3 mb-6">
        <FilterSelect
          title="Payment status"
          value={query.payStatus}
          options={statusOptions}
          allLabel="All"
          onChange={(v) => setParam("payStatus", v)}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard title="Invoice Payments Made" value={compactCount(kpis.payments || 0)} drilldown={{ dash: "ap-paid", metric: "apPaid" }} />
        <KPICard title="Paid $" value={compactMoney(kpis.paid || 0)} drilldown={{ dash: "ap-paid", metric: "apPaidAmt" }} />
        <KPICard title="Discount $" value={compactMoney(kpis.discount || 0)} drilldown={{ dash: "ap-paid", metric: "apDisc" }} />
        <KPICard title="DSO" value={Number(kpis.dso || 0).toFixed(2)} drilldown={{ dash: "ap-paid", metric: "apDso" }} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-7">
          <ChartContainer title="Paid Invoices">
            <p className="text-[10px] text-m-text-muted mb-2">Payment dollars by vendor.</p>
            {!vendors.length ? (
              <p className="text-sm text-m-text-muted">No payments for this filter.</p>
            ) : (
              <div style={{ height: Math.max(220, vendors.length * 36) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={vendors} layout="vertical" margin={{ top: 4, right: 48, left: 8, bottom: 4 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                    <YAxis type="category" dataKey="label" tick={TICK} width={168} interval={0} />
                    <Tooltip
                      formatter={(v: any, _n: any, item: any) => [
                        compactMoney(Number(v || 0)) + " · " + Number(item?.payload?.pct || 0).toFixed(1) + "%",
                        "Paid",
                      ]}
                    />
                    <Bar
                      dataKey="total"
                      fill="#3b82f6"
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      onClick={(item: any) => {
                        const row = item?.payload || item;
                        const vendor = String(row?.name || "").trim();
                        if (vendor) go(withRowTenant({ dash: "ap-paid", metric: "apPaidAmt", vendor }, row));
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartContainer>
        </div>
        <div className="xl:col-span-5">
          <ChartContainer title="Payment Status Breakdown">
            <DonutChart
              rows={data?.status || []}
              drilldownFor={(row) => ({ dash: "ap-paid", metric: "apPaid", payStatus: row.label })}
            />
          </ChartContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-6">
          <ChartContainer title="Discounts Captured">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={discounts}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  onClick={(state: any) => {
                    const period = state?.activeLabel;
                    if (period) go({ dash: "ap-paid", metric: "apDisc", period: String(period) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="period" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                  <Line type="monotone" dataKey="value" stroke="#3b82f6" dot={{ r: 3 }} name="Discount $" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-6">
          <ChartContainer title="Paid on Time MoM">
            <p className="text-[10px] text-m-text-muted mb-2">Share of payments by status.</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={timeline}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  onClick={(state: any) => {
                    const month = state?.activeLabel;
                    if (month) go({ dash: "ap-paid", metric: "apPaid", period: String(month) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                  <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
                  <Bar dataKey="late" stackId="s" fill="#c4a574" name="Late" cursor="pointer" />
                  <Bar dataKey="onTime" stackId="s" fill="#3b82f6" name="On Time" cursor="pointer" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}
