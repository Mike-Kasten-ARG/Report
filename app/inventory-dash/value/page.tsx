"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ChartContainer from "../../components/ChartContainer";
import DonutChart from "../../components/DonutChart";
import KPICard from "../../components/KPICard";
import { FilterMultiSelect, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { AsOfStamp } from "../../components/LocalTimestamp";
import { useInventoryQuery } from "../../lib/useInventoryQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";

export default function InventoryValuePage() {
  const query = useInventoryQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setList = useCallback(
    (key: string, values: string[]) => {
      const params = new URLSearchParams(searchParams.toString());
      if (key === "productLine") params.delete("line");
      if (!values.length) params.delete(key);
      else params.set(key, values.join(","));
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/inventory/value" + query.suffix)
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
    return <DashPageSkeleton title="Inventory Value" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Inventory Value</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Inventory Value</h1>
        <div className="flex flex-wrap items-end gap-3">
          <FilterMultiSelect
            title="Overall Rank"
            values={query.ranks}
            options={catalogs.ranks || []}
            allLabel="All ranks"
            countNoun="ranks"
            searchPlaceholder="Search ranks"
            onChange={(v) => setList("rank", v)}
          />
          <FilterMultiSelect
            title="Product"
            values={query.products}
            options={catalogs.products || []}
            allLabel="All products"
            countNoun="products"
            searchPlaceholder="Search products"
            onChange={(v) => setList("product", v)}
          />
          <FilterMultiSelect
            title="Product Line"
            values={query.lines}
            options={catalogs.lines || []}
            allLabel="All product lines"
            countNoun="lines"
            searchPlaceholder="Search product lines"
            onChange={(v) => setList("productLine", v)}
          />
          <FilterMultiSelect
            title="Price Group"
            values={query.priceGroups}
            options={catalogs.priceGroups || []}
            allLabel="All price groups"
            countNoun="groups"
            searchPlaceholder="Search price groups"
            onChange={(v) => setList("priceGroup", v)}
          />
          <FilterMultiSelect
            title="Warehouse"
            values={query.warehouses}
            options={catalogs.warehouses || []}
            allLabel="All warehouses"
            countNoun="warehouses"
            searchPlaceholder="Search warehouses"
            onChange={(v) => setList("warehouse", v)}
          />
          <FilterMultiSelect
            title="Primary Vendor"
            values={query.vendors}
            options={catalogs.vendors || []}
            allLabel="All vendors"
            countNoun="vendors"
            searchPlaceholder="Search vendors"
            onChange={(v) => setList("vendor", v)}
          />
        </div>
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        {query.rankLabel} · {query.lineLabel} · <AsOfStamp value={data?.asOf} />
      </p>
      <p className="text-[11px] text-m-text-muted mb-6">
        Average and peak weekly demand are unweighted means across distinct products (warehouse quantity is summed first). Line and vendor come from invoice history. Tiny product-line slices are grouped as Other.
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="Total Value"
          value={compactMoney(kpis.totalValue || 0)}
          subtitle="Stock value"
          drilldown={{ dash: "inventory", metric: "invTotalValue" }}
        />
        <KPICard
          title="Total On Hand"
          value={compactQty(kpis.totalOnHand || 0)}
          subtitle="Units on hand"
          drilldown={{ dash: "inventory", metric: "invOnHand" }}
        />
        <KPICard
          title="Average of Avg Weekly Demand"
          value={Number(kpis.avgWeeklyDemand || 0).toFixed(2)}
          subtitle="Product-grain mean, 12-week shipments"
          drilldown={{ dash: "inventory", metric: "avgWeeklyDemand" }}
        />
        <KPICard
          title="Average of Peak Weekly Demand"
          value={Number(kpis.peakWeeklyDemand || 0).toFixed(2)}
          subtitle="Mean of each SKU's peak week"
          drilldown={{ dash: "inventory", metric: "peakWeeklyDemand" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartContainer title="Total Value by Product Line">
          <DonutChart
            rows={data?.valueByLine || []}
            format="money"
            drilldownFor={(row) => ({ dash: "inventory", metric: "invTotalValue", line: row.label })}
          />
        </ChartContainer>
        <ChartContainer title="Total Value by Warehouse">
          <DonutChart
            rows={data?.valueByWarehouse || []}
            format="money"
            drilldownFor={(row) => ({ dash: "inventory", metric: "invTotalValue", warehouse: row.label })}
          />
        </ChartContainer>
      </div>
    </div>
  );
}
