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
import { overlayVendorName } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { AP_AGE_OPTIONS, AR_DUE_OPTIONS } from "../../lib/arQuery";
import { useApQuery } from "../../lib/useApQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function ApOpenInvoicesPage() {
  const { enabled: demoMode } = useDemoMode();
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
    fetch("/api/ap/open" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">AP Open Invoices</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const discounts = data?.discounts || [];
  const aging = data?.aging || [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">AP Open Invoices</h1>
        <FilterSearchSelect
          title="Vendor"
          value={query.vendor}
          options={data?.vendors || []}
          allLabel="All vendors"
          searchPlaceholder="Search vendors"
          onChange={(v) => setParam("vendor", v)}
        />
      </div>
      <p className="text-lg text-m-text-muted mb-6">{query.vendor ? (demoMode ? overlayVendorName(query.vendor) : query.vendor) : "All vendors"}</p>

      <div className="flex flex-wrap items-end gap-3 mb-6">
        <FilterSelect title="Days open" value={query.age} options={AP_AGE_OPTIONS} allLabel="All" onChange={(v) => setParam("age", v)} />
        <FilterSelect title="Due date bucket" value={query.dueBucket} options={AR_DUE_OPTIONS} allLabel="All" onChange={(v) => setParam("dueBucket", v)} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KPICard title="Balance Due" value={compactMoney(kpis.balance || 0)} drilldown={{ dash: "ap-open", metric: "apBalance" }} />
          <KPICard title="Open Discount $" value={compactMoney(kpis.discount || 0)} drilldown={{ dash: "ap-open", metric: "apDiscount" }} />
          <KPICard title="# of Open Invoices" value={compactCount(kpis.invoices || 0)} drilldown={{ dash: "ap-open", metric: "apOpen" }} />
        </div>
        <div className="xl:col-span-4 grid grid-cols-1 gap-4">
          <KPICard
            title="Overdue Invoices"
            value={compactCount(kpis.overdueInvoices || 0)}
            valueClassName="text-orange-400"
            drilldown={{ dash: "ap-open", metric: "apOverdue", overdue: "1" }}
          />
          <KPICard
            title="Overdue Invoice $"
            value={compactMoney(kpis.overdueAmt || 0)}
            valueClassName="text-orange-400"
            drilldown={{ dash: "ap-open", metric: "apOverdueAmt", overdue: "1" }}
          />
          <KPICard
            title="% Overdue"
            value={(kpis.overduePct || 0).toFixed(2) + "%"}
            valueClassName="text-orange-400"
            drilldown={{ dash: "ap-open", metric: "apOverduePct", overdue: "1" }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-12">
          <ChartContainer title="Discounts Trend">
            <p className="text-[10px] text-m-text-muted mb-2">Sum of discount amount by invoice year.</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={discounts}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  onClick={(state: any) => {
                    const period = state?.activeLabel;
                    if (period) go({ dash: "ap-open", metric: "apDiscount", period: String(period) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="period" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                  <Line type="monotone" dataKey="value" stroke="#c2185b" dot={{ r: 3 }} name="Discount $" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5">
          <ChartContainer title="Vendor-Terms Breakdown">
            <DonutChart
              rows={data?.terms || []}
              drilldownFor={(row) => ({ dash: "ap-open", metric: "apOpen", terms: row.label })}
            />
          </ChartContainer>
        </div>
        <div className="xl:col-span-7">
          <ChartContainer title="Days Open Age">
            <p className="text-[10px] text-m-text-muted mb-2">Sum of balance due.</p>
            {!aging.length ? (
              <p className="text-sm text-m-text-muted">No open invoices for this filter.</p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={aging}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    onClick={(state: any) => {
                      const label = String(state?.activeLabel || "").replace(/ Days$/, "");
                      if (label) go({ dash: "ap-open", metric: "apBalance", age: label });
                    }}
                  >
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={TICK} />
                    <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                    <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                    <Bar dataKey="value" fill="#c2185b" radius={[4, 4, 0, 0]} cursor="pointer" name="Balance Due" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}
