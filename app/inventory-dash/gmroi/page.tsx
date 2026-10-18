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
import DataTable from "../../components/DataTable";
import Drillable from "../../components/Drillable";
import { GmroiRankGroupChart, GmroiSkuBars, toSkuBarRows } from "../../components/GmroiCharts";
import KPICard from "../../components/KPICard";
import { FilterMultiSelect, FilterSelect, compactMoney } from "../../components/OpenOrderControls";
import { AsOfStamp } from "../../components/LocalTimestamp";
import { useInventoryQuery } from "../../lib/useInventoryQuery";
import ExportButtons from "../../components/ExportButtons";
import { fmtDio, fmtGmPct, fmtTurns } from "../../lib/inventoryRatios";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { drillTenant, tenantListColumns } from "../../lib/tenantListColumn";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function RankTable({
  title,
  rows,
  metric,
}: {
  title: string;
  rows: { rank: string; uniform: number | null; variable: number | null; uniformInfinite?: boolean; variableInfinite?: boolean }[];
  metric: string;
}) {
  return (
    <div className="bg-m-card rounded-lg p-4 border border-m-border overflow-x-auto table-scroll">
      <h3 className="text-sm font-medium text-white mb-3">{title}</h3>
      <table className="w-full text-xs min-w-[20rem]">
        <thead>
          <tr className="border-b border-m-border text-m-text-muted">
            <th className="text-left py-1.5 pr-2 font-medium">Overall Rank</th>
            <th className="text-right py-1.5 px-2 font-medium">Uniform Demand</th>
            <th className="text-right py-1.5 pl-2 font-medium">Variable Demand</th>
          </tr>
        </thead>
        <tbody>
          {(rows || []).map((row) => (
            <tr key={row.rank} className="border-b border-m-border/40">
              <td className="py-1.5 pr-2 text-white font-medium">
                <Drillable className="hover:text-m-accent" drilldown={{ dash: "inventory", metric, rank: row.rank }}>
                  {row.rank}
                </Drillable>
              </td>
              <td className="py-1.5 px-2 text-right text-m-text">
                <Drillable
                  className="block hover:text-white"
                  drilldown={{ dash: "inventory", metric, rank: row.rank, demand: "Uniform Demand" }}
                >
                  {fmtTurns(row.uniform, Boolean(row.uniformInfinite))}
                </Drillable>
              </td>
              <td className="py-1.5 pl-2 text-right text-m-text">
                <Drillable
                  className="block hover:text-white"
                  drilldown={{ dash: "inventory", metric, rank: row.rank, demand: "Variable Demand" }}
                >
                  {fmtTurns(row.variable, Boolean(row.variableInfinite))}
                </Drillable>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!(rows || []).length ? <p className="text-xs text-m-text-muted mt-2">No rank rows for this filter.</p> : null}
    </div>
  );
}

export default function InventoryGmroiPage() {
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
    fetch("/api/inventory/gmroi" + query.suffix)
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
    return <DashPageSkeleton title="GMROI / Turns" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">GMROI / Turns</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};

  function tableRows(rows: any[]) {
    return (rows || []).map((row) => ({
      ...row,
      turns: row.turnsInfinite ? Number.POSITIVE_INFINITY : row.turns,
      gmroi: row.gmroiInfinite ? Number.POSITIVE_INFINITY : row.gmroi,
    }));
  }

  const skuCols = [
    ...tenantListColumns(data?.topGmroi || data?.lowGmroi || []),
    { key: "prod", label: "Product" },
    { key: "rank", label: "Overall Rank" },
    { key: "vendor", label: "Vendor" },
    { key: "value", label: "Stock $", format: (v: any) => compactMoney(Number(v || 0)) },
    { key: "gp12w", label: "12w GP $", format: (v: any) => compactMoney(Number(v || 0)) },
    {
      key: "gmPct",
      label: "GM %",
      format: (v: any) => fmtGmPct(v == null || v === "" ? null : Number(v)),
    },
    {
      key: "turns",
      label: "Turns",
      format: (v: any) => fmtTurns(v == null || v === "" || v === Number.POSITIVE_INFINITY ? null : Number(v)),
    },
    {
      key: "gmroi",
      label: "GMROI",
      format: (v: any) => fmtTurns(v == null || v === "" || v === Number.POSITIVE_INFINITY ? null : Number(v)),
    },
    {
      key: "dio",
      label: "DIO",
      format: (v: any) => fmtDio(v == null || v === "" ? null : Number(v)),
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">GMROI / Turns</h1>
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
            searchPlaceholder="Search lines"
            onChange={(v) => setList("line", v)}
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
        {query.rankLabel} · {query.lineLabel} · <AsOfStamp value={data?.asOf} /> · Current snapshot; month filter doesn't apply
      </p>

      <div className="bg-m-card rounded-lg p-4 border border-m-border mb-6">
        <p className="text-xs text-m-text-muted mb-3">{data?.rule}</p>
        <ExportButtons path="/api/inventory/gmroi" suffix={query.suffix} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KPICard
          title="GMROI (annualized)"
          value={fmtTurns(kpis.gmroi, Boolean(kpis.gmroiInfinite))}
          subtitle="12-week gross profit × 52/12 ÷ stock value"
          drilldown={{ dash: "inventory", metric: "gmroi" }}
        />
        <KPICard
          title="Inventory turns"
          value={fmtTurns(kpis.turns, Boolean(kpis.turnsInfinite))}
          subtitle="Same as Overview: 12-week sales × 52/12 ÷ stock value"
          drilldown={{ dash: "inventory", metric: "invTurns" }}
        />
        <KPICard
          title="Gross margin %"
          value={fmtGmPct(kpis.gmPct)}
          subtitle="12-week gross profit ÷ sales"
          drilldown={{ dash: "inventory", metric: "invGmPct" }}
        />
        <KPICard
          title="Days inventory"
          value={fmtDio(kpis.dio)}
          subtitle="365 / sales turns"
          drilldown={{ dash: "inventory", metric: "invDio" }}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="12-week GMROI"
          value={fmtTurns(kpis.periodGmroi, Boolean(kpis.periodGmroiInfinite))}
          subtitle="Gross profit ÷ stock value (not annualized)"
          drilldown={{ dash: "inventory", metric: "periodGmroi" }}
        />
        <KPICard
          title="COGS turns"
          value={fmtTurns(kpis.cogsTurns, Boolean(kpis.cogsTurnsInfinite))}
          subtitle="Annualized (sales − gross profit) ÷ stock value"
          drilldown={{ dash: "inventory", metric: "invCogsTurns" }}
        />
        <KPICard
          title="Inventory value"
          value={compactMoney(kpis.inventoryValue || 0)}
          subtitle="As-of stock value"
          drilldown={{ dash: "inventory", metric: "invTotalValue" }}
        />
        <KPICard
          title="12-week GP $"
          value={compactMoney(kpis.gp12w || 0)}
          subtitle="Invoice gross profit on the 12-week window"
          drilldown={{ dash: "inventory", metric: "gmroi" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <ChartContainer title="Highest GMROI · top 10 SKUs with stock">
          <p className="text-[10px] text-m-text-muted mb-2">
            Ranked #1–#10. Green = stronger return on inventory $. Own scale — not the same axis as Lowest. Click a
            bar for raw data.
          </p>
          <GmroiSkuBars
            rows={toSkuBarRows(data?.topGmroi || [], 10)}
            tone="high"
            onBar={(prod) => go({ dash: "inventory", metric: "gmroi", product: prod })}
          />
        </ChartContainer>
        <ChartContainer title="Lowest GMROI · 10 SKUs tying up stock">
          <p className="text-[10px] text-m-text-muted mb-2">
            Ranked worst-first. Orange = weak GMROI; red = below zero. Own scale. Click a bar for raw data.
          </p>
          <GmroiSkuBars
            rows={toSkuBarRows(data?.lowGmroi || [], 10)}
            tone="low"
            onBar={(prod) => go({ dash: "inventory", metric: "gmroi", product: prod })}
          />
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <ChartContainer title="GMROI by rank (annualized)">
          <p className="text-[10px] text-m-text-muted mb-2">
            Uniform vs Variable demand by rank. Click a bar for SKU raw data.
          </p>
          <GmroiRankGroupChart
            rows={data?.gmroiByRank || []}
            onRank={(rank, demand) => go({ dash: "inventory", metric: "gmroi", rank: rank, demand: demand })}
          />
        </ChartContainer>
        <RankTable title="Turns by rank (annualized)" rows={data?.turnsByRank || []} metric="invTurns" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <ChartContainer title="GMROI by product line">
          <div className="h-64">
            {!(data?.byLine || []).length ? (
              <p className="text-sm text-m-text-muted">No product-line rows.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.byLine}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  onClick={(e: any) => {
                    const line =
                      e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                        ? e.activePayload[0].payload.label
                        : "";
                    if (line) go({ dash: "inventory", metric: "gmroi", line: String(line) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} />
                  <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
                  <Tooltip
                    formatter={(v: any, _n: any, item: any) => [
                      fmtTurns(item && item.payload ? item.payload.gmroi : Number(v), Boolean(item?.payload?.gmroiInfinite)),
                      "GMROI",
                    ]}
                  />
                  <Bar dataKey="chartGmroi" name="GMROI" fill="#22c55e" radius={[0, 4, 4, 0]} cursor="pointer" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
        <ChartContainer title="GMROI by vendor">
          <div className="h-64">
            {!(data?.byVendor || []).length ? (
              <p className="text-sm text-m-text-muted">No vendor rows.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.byVendor}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  onClick={(e: any) => {
                    const vendor =
                      e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                        ? e.activePayload[0].payload.label
                        : "";
                    if (vendor) go({ dash: "inventory", metric: "gmroi", vendor: String(vendor) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} />
                  <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
                  <Tooltip
                    formatter={(v: any, _n: any, item: any) => [
                      fmtTurns(item && item.payload ? item.payload.gmroi : Number(v), Boolean(item?.payload?.gmroiInfinite)),
                      "GMROI",
                    ]}
                  />
                  <Bar dataKey="chartGmroi" name="GMROI" fill="#3b82f6" radius={[0, 4, 4, 0]} cursor="pointer" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <ChartContainer title={"Highest GMROI SKUs with stock (" + (data?.topGmroi || []).length + ")"}>
        <DataTable
          pageSize={12}
          columns={skuCols}
          data={tableRows(data?.topGmroi || [])}
          drilldown={(row) => ({ dash: "inventory", metric: "gmroi", product: row.prod, ...drillTenant(row) })}
        />
      </ChartContainer>

      <div className="mt-6">
        <ChartContainer title={"Lowest GMROI SKUs with stock (" + (data?.lowGmroi || []).length + ")"}>
          <DataTable
            pageSize={12}
            columns={skuCols}
            data={tableRows(data?.lowGmroi || [])}
            drilldown={(row) => ({ dash: "inventory", metric: "gmroi", product: row.prod, ...drillTenant(row) })}
          />
        </ChartContainer>
      </div>
    </div>
  );
}
