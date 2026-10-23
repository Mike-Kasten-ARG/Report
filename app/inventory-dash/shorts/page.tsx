"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { useDrillMenu } from "../../components/ContextMenu";
import DataTable from "../../components/DataTable";
import DonutChart from "../../components/DonutChart";
import KPICard from "../../components/KPICard";
import { FilterMultiSelect, FilterSelect, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { AsOfStamp } from "../../components/LocalTimestamp";
import { useInventoryQuery } from "../../lib/useInventoryQuery";
import ExportButtons from "../../components/ExportButtons";
import { UiError } from "../../components/UiStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function InventoryShortsPage() {
  const query = useInventoryQuery();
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
    fetch("/api/inventory/lacking" + query.suffix)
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
    return <DashPageSkeleton title="Inventory Shorts" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Inventory Shorts</h1>
        <UiError error={error} />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Inventory Shorts</h1>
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
            title="Warehouse"
            values={query.warehouses}
            options={catalogs.warehouses || []}
            allLabel="All warehouses"
            countNoun="warehouses"
            searchPlaceholder="Search warehouses"
            onChange={(v) => setList("warehouse", v)}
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
            title="Primary Vendor"
            values={query.vendors}
            options={catalogs.vendors || []}
            allLabel="All vendors"
            countNoun="vendors"
            searchPlaceholder="Search vendors"
            onChange={(v) => setList("vendor", v)}
          />
          <FilterSelect
            title="Demand Analysis"
            value={query.demand}
            options={catalogs.demandTypes || []}
            allLabel="All"
            onChange={(v) => setParam("demand", v)}
          />
        </div>
      </div>
      <p className="text-sm text-m-text-muted mb-4">
        What we do not have versus a 4-week peak-demand cover. <AsOfStamp value={data?.asOf} />.
      </p>

      <div className="bg-m-card rounded-lg p-4 border border-m-border mb-6">
        <p className="text-xs text-m-text-muted mb-3">{data?.rule}</p>
        <ExportButtons path="/api/inventory/lacking" suffix={query.suffix} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="SKUs at risk"
          value={Number(kpis.atRiskSkus || 0).toLocaleString("en-US")}
          subtitle="Short, zero On hand with demand, or unavailable"
          drilldown={{ dash: "inventory", metric: "atRiskSkus" }}
        />
        <KPICard
          title="$ of gap"
          value={compactMoney(kpis.shortValue || 0)}
          subtitle="Short qty × unit cost"
          drilldown={{ dash: "inventory", metric: "shortValue" }}
        />
        <KPICard
          title="Units short"
          value={compactQty(kpis.shortQty || 0)}
          subtitle="Need − On hand − on PO − inbound"
          drilldown={{ dash: "inventory", metric: "shortQty" }}
        />
        <KPICard
          title="A-item weeks of cover"
          value={kpis.aItemWeeksCover == null ? "—" : Number(kpis.aItemWeeksCover).toFixed(1)}
          subtitle="Average weeks of cover for at-risk A ranks"
          drilldown={{ dash: "inventory", metric: "aItemWeeksCover" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <ChartContainer title="Shortage $ by vendor">
          <DonutChart
            rows={data?.vendorShort || []}
            format="money"
            drilldownFor={(row) => {
              const named = (data?.vendorShort || [])
                .map(function (slice: { label: string }) { return slice.label; })
                .filter(function (label: string) { return label && label !== "Other"; });
              if (row.label === "Other") {
                return {
                  dash: "inventory",
                  metric: "shortValue",
                  vendor: "Other",
                  atRisk: "1",
                  exceptVendors: named.join("|"),
                };
              }
              return { dash: "inventory", metric: "shortValue", vendor: row.label, atRisk: "1" };
            }}
          />
        </ChartContainer>
        <ChartContainer title="Incoming vs gap (worst SKUs)">
          <div className="h-64">
            {!(data?.incoming || []).length ? (
              <p className="text-sm text-m-text-muted">No incoming / gap rows.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.incoming}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  onClick={(e: any) => {
                    const prod =
                      e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                        ? e.activePayload[0].payload.prod
                        : "";
                    if (prod) go({ dash: "inventory", metric: "cells", product: String(prod) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} tickFormatter={(v) => compactQty(Number(v))} />
                  <YAxis type="category" dataKey="prod" tick={TICK} width={110} interval={0} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="shortQty" name="Short qty" fill="#c2185b" radius={[0, 4, 4, 0]} cursor="pointer" />
                  <Bar dataKey="incoming" name="On PO + inbound" fill="#3b82f6" radius={[0, 4, 4, 0]} cursor="pointer" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <ChartContainer title={"Worst shortages (" + (data?.worst || []).length + " of " + (data?.totalAtRisk || 0) + ")"}>
        <DataTable
          viewId="inventory-shorts-worst"
          filename="inventory-shorts"
          pageSize={20}
          columns={[
            { key: "prod", label: "Product" },
            { key: "warehouses", label: "Warehouse" },
            { key: "rank", label: "Overall Rank" },
            { key: "vendor", label: "Vendor" },
            { key: "oh", label: "On hand", format: (v) => compactQty(Number(v || 0)) },
            { key: "onPo", label: "On PO", format: (v) => compactQty(Number(v || 0)) },
            { key: "need", label: "Need", format: (v) => compactQty(Number(v || 0)) },
            { key: "shortQty", label: "Short", format: (v) => compactQty(Number(v || 0)) },
            { key: "shortValue", label: "Short $", format: (v) => compactMoney(Number(v || 0)) },
            {
              key: "weeksCover",
              label: "Wks cover",
              format: (v) => (v == null || v === "" ? "—" : Number(v).toFixed(1)),
            },
          ]}
          data={data?.worst || []}
          drilldown={(row) => ({ dash: "inventory", metric: "cells", product: row.prod })}
        />
      </ChartContainer>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mt-6">
        <ChartContainer title="Zero on-hand with demand">
          <DataTable
            pageSize={8}
            columns={[
              { key: "prod", label: "Product" },
              { key: "rank", label: "Overall Rank" },
              { key: "vendor", label: "Vendor" },
              { key: "avgWeekly", label: "Avg wk", format: (v) => Number(v || 0).toFixed(2) },
              { key: "onPo", label: "On PO", format: (v) => compactQty(Number(v || 0)) },
              { key: "shortValue", label: "Short $", format: (v) => compactMoney(Number(v || 0)) },
            ]}
            data={data?.zeroOh || []}
            drilldown={(row) => ({ dash: "inventory", metric: "cells", product: row.prod })}
          />
        </ChartContainer>
        <ChartContainer title="Below 4 weeks of cover">
          <DataTable
            pageSize={8}
            columns={[
              { key: "prod", label: "Product" },
              { key: "rank", label: "Overall Rank" },
              { key: "oh", label: "On hand", format: (v) => compactQty(Number(v || 0)) },
              {
                key: "weeksCover",
                label: "Wks cover",
                format: (v) => (v == null || v === "" ? "—" : Number(v).toFixed(1)),
              },
              { key: "avgWeekly", label: "Avg wk", format: (v) => Number(v || 0).toFixed(2) },
              { key: "shortQty", label: "Short", format: (v) => compactQty(Number(v || 0)) },
            ]}
            data={data?.belowCover || []}
            drilldown={(row) => ({ dash: "inventory", metric: "cells", product: row.prod })}
          />
        </ChartContainer>
      </div>
    </div>
  );
}
