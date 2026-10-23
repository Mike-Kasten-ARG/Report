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
import { useDrillMenu } from "../../components/ContextMenu";
import DonutChart from "../../components/DonutChart";
import KPICard from "../../components/KPICard";
import { FilterSelect, compactCount, compactMoney } from "../../components/OpenOrderControls";
import UsHeatMap from "../../components/UsHeatMap";
import { useOpenOrderQuery } from "../../lib/useOpenOrderQuery";
import { combinedChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import { UiError } from "../../components/UiStates";
import ProductExclusionNote from "../../components/ProductExclusionNote";
import ProductFilterChip from "../../components/ProductFilterChip";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const AGE_OPTIONS = ["0-30", "31-60", "61-90", "91-150", "150+"];
const STATUS_OPTIONS = ["Back Order", "Shippable"];

export default function OpenOrdersPage() {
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
    fetch("/api/open-orders" + query.suffix)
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
    return <DashPageSkeleton title="Open Orders" kpis={4} charts={1} />;
  }

  if (error) {
    return <UiError title="Open Orders" error={error} />;
  }

  const kpis = data?.kpis || {};
  const aging = data?.aging || [];
  const branchRows = (data?.branches || []).map((row: any) => ({
    ...row,
    branch: row.branch || row.label,
    displayLabel: combinedChartLabel(row, row.branch || row.label),
  }));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-white">Open Orders</h1>
          <ProductFilterChip />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect title="Age bucket" value={query.age} options={AGE_OPTIONS} allLabel="All" onChange={(v) => setParam("age", v)} />
          <FilterSelect title="Order status" value={query.status} options={STATUS_OPTIONS} allLabel="All" onChange={(v) => setParam("status", v)} />
        </div>
      </div>
      <ProductExclusionNote exclusions={data?.excludedTenants} className="text-[11px] leading-snug text-m-text-muted -mt-2 mb-4" />

      <div className="flex flex-wrap items-end gap-3 mb-6">
        <FilterSelect title="Warehouse" value={query.warehouse} options={data?.warehouses || []} allLabel="All warehouses" onChange={(v) => setParam("warehouse", v)} />
        <FilterSelect title="Writer" value={query.writer} options={data?.writers || []} allLabel="All writers" onChange={(v) => setParam("writer", v)} />
        <FilterSelect title="Ship via" value={query.shpvia} options={data?.shipvias || []} allLabel="All ship via" onChange={(v) => setParam("shpvia", v)} />
        <FilterSelect title="Customer" value={query.customer} options={data?.customers || []} allLabel="All customers" onChange={(v) => setParam("customer", v)} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-4 space-y-6">
          <ChartContainer title="Order Status Breakdown">
            <DonutChart
              rows={data?.status || []}
              drilldownFor={(row) => withRowTenant({ dash: "orders", metric: "openOrders", status: row.label }, row)}
            />
          </ChartContainer>
          <ChartContainer title="Open Orders by Branch">
            <DonutChart
              rows={branchRows}
              nameKey="displayLabel"
              drilldownFor={(row) =>
                withRowTenant({ dash: "orders", metric: "openOrders", branch: row.branch || row.label }, row)
              }
            />
          </ChartContainer>
          <ChartContainer title="Aging Breakdown">
            <div style={{ height: Math.max(180, aging.length * 42) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={aging} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} allowDecimals={false} />
                  <YAxis type="category" dataKey="label" tick={TICK} width={90} interval={0} />
                  <Tooltip />
                  <Bar
                    dataKey="value"
                    fill="#c2185b"
                    radius={[0, 4, 4, 0]}
                    cursor="pointer"
                    onClick={(item: any) => {
                      const row = item?.payload || item;
                      const age = String(row?.label || "").replace(/ Days$/i, "");
                      if (age) go({ dash: "orders", metric: "openOrders", age });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>

        <div className="xl:col-span-8 space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KPICard title="Open Orders" value={compactCount(kpis.orders || 0)} drilldown={{ dash: "orders", metric: "openOrders" }} />
            <KPICard title="Open Merchandise $" value={compactMoney(kpis.sales || 0)} drilldown={{ dash: "orders", metric: "openMerchandise" }} />
            <KPICard title="Open Order $" value={compactMoney(kpis.orderAmt || 0)} drilldown={{ dash: "orders", metric: "openOrderAmt" }} />
            <KPICard title="Open Gross Profit $" value={compactMoney(kpis.gp || 0)} drilldown={{ dash: "orders", metric: "openGp" }} />
          </div>
          <ChartContainer title="Open Orders Mapped">
            <UsHeatMap
              rows={data?.map || []}
              unitLabel="orders"
              onSelect={(state) => setParam("state", query.state === state ? "all" : state)}
            />
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}
