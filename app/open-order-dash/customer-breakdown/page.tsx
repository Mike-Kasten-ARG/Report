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
import { useDrillMenu } from "../../components/ContextMenu";
import KPICard from "../../components/KPICard";
import { FilterSelect, compactMoney } from "../../components/OpenOrderControls";
import { useOpenOrderQuery } from "../../lib/useOpenOrderQuery";
import { formatLevelPct } from "../../lib/formatSigned";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";
import ProductExclusionNote from "../../components/ProductExclusionNote";
import {
  clipCombinedLabel,
  combinedChartKey,
  combinedCustomerChartLabel,
  withRowTenant,
} from "../../lib/combinedChartLabel";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function Ranked({
  title,
  rows,
  valueKey,
  format,
}: {
  title: string;
  rows: any[];
  valueKey: string;
  format: (n: number) => string;
}) {
  const { go } = useDrillMenu();
  const data = (rows || []).map((row) => ({
    ...row,
    chartKey: combinedChartKey(row, row.cust || row.name || ""),
    label: clipCombinedLabel(combinedCustomerChartLabel(row), 22),
    rankValue: Number(row[valueKey] || 0),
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
              <XAxis type="number" tick={TICK} tickFormatter={(v) => format(Number(v))} />
              <YAxis type="category" dataKey="label" tick={TICK} width={168} interval={0} />
              <Tooltip formatter={(v: any) => format(Number(v || 0))} />
              <Bar
                dataKey="rankValue"
                fill="#c2185b"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(item: any) => {
                  const row = item?.payload || item;
                  const customer = String(row?.cust || "").trim();
                  if (customer) go(withRowTenant({ dash: "quotes", metric: "quoted", customer }, row));
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartContainer>
  );
}

export default function QuoteCustomerBreakdownPage() {
  const query = useOpenOrderQuery();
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
    fetch("/api/quotes/customers" + query.suffix)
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
    return <DashPageSkeleton title="Customer Breakdown" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return <UiError title="Customer Breakdown" error={error} />;
  }

  const kpis = data?.kpis || {};
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-white">Customer Breakdown</h1>
        <FilterSelect
          title="Customer"
          value={query.customer}
          options={data?.customers || []}
          allLabel="All customers"
          onChange={(v) => setParam("customer", v)}
        />
      </div>
      <ProductExclusionNote exclusions={data?.excludedTenants} className="text-[11px] leading-snug text-m-text-muted -mt-2 mb-4" />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
        <div className="xl:col-span-8">
          <Ranked title="Top Customers (Total Quote $)" rows={data?.topSales || []} valueKey="sales" format={compactMoney} />
        </div>
        <div className="xl:col-span-4 space-y-4">
          <KPICard title="Average Quote $" value={compactMoney(kpis.avgQuote || 0)} drilldown={{ dash: "quotes", metric: "avgQuote" }} />
          <KPICard title="% Quotes Fulfilled" value={formatLevelPct(kpis.fulfilledPct, true)} drilldown={{ dash: "quotes", metric: "quoteFulfilled" }} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Ranked
          title="Top & Bottom Customers (Quote Fulfillment)"
          rows={[].concat(data?.topFulfillment || [], data?.bottomFulfillment || [])}
          valueKey="fulfilledPct"
          format={function (n: number) { return formatLevelPct(n, true); }}
        />
        <Ranked
          title="Top & Bottom Customers (Avg Quote $)"
          rows={[].concat(data?.topAvg || [], data?.bottomAvg || [])}
          valueKey="avgQuote"
          format={compactMoney}
        />
      </div>
    </div>
  );
}
