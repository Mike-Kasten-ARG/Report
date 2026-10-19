"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";
import { useDrillMenu } from "../../components/ContextMenu";
import DonutChart from "../../components/DonutChart";
import KPICard from "../../components/KPICard";
import { FilterSearchSelect, FilterSelect, compactCount, compactMoney } from "../../components/OpenOrderControls";
import { AR_AGE_OPTIONS, AR_DUE_OPTIONS } from "../../lib/arQuery";
import { useArQuery } from "../../lib/useArQuery";
import ExportButtons from "../../components/ExportButtons";
import { clipCombinedLabel, combinedChartKey, combinedCustomerChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import ProductExclusionNote from "../../components/ProductExclusionNote";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function ArOpenInvoicesPage() {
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
    fetch("/api/ar/open" + query.suffix)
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
    return <DashPageSkeleton title="AR Open Invoices" kpis={4} charts={1} tables={1} />;
  }

  if (error && !data) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">AR Open Invoices</h1>
        <UiError error={error} />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const overdue = (data?.overdue || []).map((row: any) => ({
    ...row,
    chartKey: combinedChartKey(row, row.cust || row.name || ""),
    label: clipCombinedLabel(
      combinedCustomerChartLabel({
        tenantTag: row.tenantTag || row.tenant,
        cust: row.cust,
        name: row.name,
      }),
      22
    ),
  }));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">AR Open Invoices</h1>
        <div className="flex flex-wrap items-end gap-3">
          <ExportButtons path="/api/ar/open" suffix={query.suffix} csvLabel="Export CSV" xlsxLabel="Export Excel" />
          <FilterSearchSelect
            title="Customer"
            value={query.customer}
            options={data?.customers || []}
            allLabel="All customers"
            searchPlaceholder="Search customers"
            onChange={(v) => setParam("customer", v)}
          />
        </div>
      </div>
      <p className="text-lg text-m-text-muted mb-6">
        {(data && data.selectedCustomerName) || query.customer || "All customers"}
      </p>
      <ProductExclusionNote exclusions={data?.excludedTenants} className="text-[11px] leading-snug text-m-text-muted -mt-4 mb-6" />

      <div className="flex flex-wrap items-end gap-3 mb-6">
        <FilterSelect title="Days open" value={query.age} options={AR_AGE_OPTIONS} allLabel="All" onChange={(v) => setParam("age", v)} />
        <FilterSelect title="Due date bucket" value={query.dueBucket} options={AR_DUE_OPTIONS} allLabel="All" onChange={(v) => setParam("dueBucket", v)} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KPICard title="Balance Due" value={compactMoney(kpis.balance || 0)} drilldown={{ dash: "ar-open", metric: "arBalance" }} />
          <KPICard title="Potential Discount" value={compactMoney(kpis.discount || 0)} drilldown={{ dash: "ar-open", metric: "arDiscount" }} />
          <KPICard title="# of Open Invoices" value={compactCount(kpis.invoices || 0)} drilldown={{ dash: "ar-open", metric: "arOpen" }} />
        </div>
        <div className="xl:col-span-4 grid grid-cols-1 gap-4">
          <KPICard
            title="Overdue Invoices"
            value={compactCount(kpis.overdueInvoices || 0)}
            valueClassName="text-orange-400"
            drilldown={{ dash: "ar-open", metric: "arOverdue", overdue: "1" }}
          />
          <KPICard
            title="Overdue Invoice $"
            value={compactMoney(kpis.overdueAmt || 0)}
            valueClassName="text-orange-400"
            drilldown={{ dash: "ar-open", metric: "arOverdueAmt", overdue: "1" }}
          />
          <KPICard
            title="AR % Overdue"
            value={(kpis.overduePct || 0).toFixed(2) + "%"}
            valueClassName="text-orange-400"
            drilldown={{ dash: "ar-open", metric: "arOverduePct", overdue: "1" }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5">
          <ChartContainer title="Customer-Terms Breakdown">
            <DonutChart
              rows={data?.terms || []}
              drilldownFor={(row) => ({ dash: "ar-open", metric: "arOpen", terms: row.label })}
            />
          </ChartContainer>
        </div>
        <div className="xl:col-span-7">
          <ChartContainer title="Overdue Totals">
            {!overdue.length ? (
              <p className="text-sm text-m-text-muted">No overdue invoices for this filter.</p>
            ) : (
              <div style={{ height: Math.max(220, overdue.length * 36) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overdue} layout="vertical" margin={{ top: 4, right: 48, left: 8, bottom: 4 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                    <YAxis type="category" dataKey="label" tick={TICK} width={168} interval={0} />
                    <Tooltip
                      formatter={(v: any, _n: any, item: any) => [
                        compactMoney(Number(v || 0)) + " · " + Number(item?.payload?.pct || 0).toFixed(1) + "%",
                        "Overdue",
                      ]}
                    />
                    <Bar
                      dataKey="total"
                      fill="#c2185b"
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      onClick={(item: any) => {
                        const row = item?.payload || item;
                        const customer = String(row?.cust || "").trim();
                        if (customer) go(withRowTenant({ dash: "ar-open", metric: "arOverdueAmt", overdue: "1", customer }, row));
                      }}
                    />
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
