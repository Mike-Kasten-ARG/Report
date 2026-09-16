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
import Drillable from "../../components/Drillable";
import { GmroiRankGroupChart } from "../../components/GmroiCharts";
import KPICard from "../../components/KPICard";
import { FilterMultiSelect, FilterSelect, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { fmtAcct } from "../../lib/glFormat";
import { useInventoryQuery } from "../../lib/useInventoryQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function weekLabel(iso: string) {
  const parts = String(iso || "").split("-");
  const month = parseInt(parts[1] || "0", 10);
  const day = parts[2] || "";
  return (MONTHS[month - 1] || iso) + " " + day;
}

function fmtTurns(value: number | null, infinite: boolean) {
  if (infinite) return "Infinity";
  if (value == null || !Number.isFinite(value)) return "—";
  return Number(value).toFixed(2);
}

function RankTable({
  title,
  rows,
  money,
  metric,
}: {
  title: string;
  rows: { rank: string; uniform: number | null; variable: number | null; uniformInfinite?: boolean; variableInfinite?: boolean }[];
  money?: boolean;
  metric: string;
}) {
  return (
    <div className="bg-m-card rounded-lg p-4 border border-m-border overflow-x-auto table-scroll">
      <h3 className="text-sm font-medium text-white mb-3">{title}</h3>
      <table className="w-full text-xs min-w-[20rem]">
        <thead>
          <tr className="border-b border-m-border text-m-text-muted">
            <th className="text-left py-1.5 pr-2 font-medium">OVERALL.RANK</th>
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
                  {money ? fmtAcct(row.uniform || 0) : fmtTurns(row.uniform, Boolean(row.uniformInfinite))}
                </Drillable>
              </td>
              <td className="py-1.5 pl-2 text-right text-m-text">
                <Drillable
                  className="block hover:text-white"
                  drilldown={{ dash: "inventory", metric, rank: row.rank, demand: "Variable Demand" }}
                >
                  {money ? fmtAcct(row.variable || 0) : fmtTurns(row.variable, Boolean(row.variableInfinite))}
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

export default function InventoryOverviewPage() {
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
    fetch("/api/inventory/overview" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Inventory</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const series = (data?.demandSeries || []).map((row: any) => ({
    ...row,
    label: weekLabel(row.week),
  }));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Inventory</h1>
        <div className="flex flex-wrap items-end gap-3">
          <FilterMultiSelect
            title="PROD#"
            values={query.products}
            options={catalogs.products || []}
            allLabel="All products"
            countNoun="products"
            searchPlaceholder="Search products"
            onChange={(v) => setList("product", v)}
          />
          <FilterMultiSelect
            title="WHSE"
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
          <FilterSelect
            title="Value Analysis"
            value={query.valueAnalysis}
            options={catalogs.demandTypes || []}
            allLabel="All"
            onChange={(v) => setParam("valueAnalysis", v)}
          />
          <FilterSelect
            title="Demand Analysis"
            value={query.demand}
            options={catalogs.demandTypes || []}
            allLabel="All"
            onChange={(v) => setParam("demand", v)}
          />
          <FilterMultiSelect
            title="OVERALL.RANK"
            values={query.ranks}
            options={catalogs.ranks || []}
            allLabel="All ranks"
            countNoun="ranks"
            searchPlaceholder="Search ranks"
            onChange={(v) => setList("rank", v)}
          />
        </div>
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        {query.warehouseLabel} · as of {data?.asOf || "snapshot"} · year/month sidebar ignored (as-of extract, not a dated ledger)
      </p>
      <p className="text-[11px] text-m-text-muted mb-6">{data?.ruleNote}</p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="Total Value"
          value={compactMoney(kpis.totalValue || 0)}
          subtitle="Sum of warehouse stock value"
          drilldown={{ dash: "inventory", metric: "invTotalValue" }}
        />
        <KPICard
          title="Products"
          value={Number(kpis.productCount || 0).toLocaleString("en-US")}
          subtitle="Distinct PROD#"
          drilldown={{ dash: "inventory", metric: "invProducts" }}
        />
        <KPICard
          title="Total On Hand"
          value={compactQty(kpis.totalOnHand || 0)}
          subtitle="Sum of warehouse OH"
          drilldown={{ dash: "inventory", metric: "invOnHand" }}
        />
        <KPICard
          title="Demand window"
          value="12 wks"
          subtitle="Invoice qty shipped, not a forecast"
          drilldown={{ dash: "inventory", metric: "demandWindow" }}
        />
        <KPICard
          title="GMROI (annualized)"
          value={fmtTurns(kpis.gmroi, Boolean(kpis.gmroiInfinite))}
          subtitle="12-week GP $ × 52/12 ÷ stock value"
          drilldown={{ dash: "inventory", metric: "gmroi" }}
        />
        <KPICard
          title="Inventory turns"
          value={fmtTurns(kpis.turns, Boolean(kpis.turnsInfinite))}
          subtitle="12-week sales $ × 52/12 ÷ stock value"
          drilldown={{ dash: "inventory", metric: "invTurns" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-7">
          <ChartContainer title="Shipped demand (last 12 weeks)">
            <p className="text-[10px] text-m-text-muted mb-2">
              No forward forecast in NTE_INVENTORY_VALUE / STATUS. This is actual invoice shipments.
            </p>
            <div className="h-64">
              {!series.length ? (
                <p className="text-sm text-m-text-muted">No invoice demand in the last 12 weeks.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={series}
                    margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
                    onClick={(e: any) => {
                      const week =
                        e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                          ? e.activePayload[0].payload.week
                          : "";
                      if (week) go({ dash: "inventory", metric: "demandWeek", week: String(week) });
                    }}
                  >
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={TICK} />
                    <YAxis tick={TICK} tickFormatter={(v) => compactQty(Number(v))} />
                    <Tooltip />
                    <Line type="monotone" dataKey="units" name="Units shipped" stroke="#f97316" strokeWidth={2} dot={{ r: 3, cursor: "pointer" }} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-5">
          <ChartContainer title="Weeks of cover (SKU count)">
            <p className="text-[10px] text-m-text-muted mb-2">OH ÷ avg weekly demand. Substitute for the Power BI forecast sparkline.</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.cover || []}
                  margin={{ top: 8, right: 8, left: 0, bottom: 24 }}
                  onClick={(e: any) => {
                    const cover =
                      e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                        ? e.activePayload[0].payload.label
                        : "";
                    if (cover) go({ dash: "inventory", metric: "cover", cover: String(cover) });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={TICK} interval={0} angle={-20} textAnchor="end" height={48} />
                  <YAxis tick={TICK} />
                  <Tooltip />
                  <Bar dataKey="value" name="SKUs" fill="#c2185b" radius={[4, 4, 0, 0]} cursor="pointer" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <RankTable title="Inventory Analysis — Revenue (12-week sales $)" rows={data?.revenueByRank || []} money metric="invRevenue" />
        <RankTable title="Inventory Analysis — On Hand Value" rows={data?.valueByRank || []} money metric="invValue" />
        <RankTable title="Inventory Analysis — Turnover (annualized)" rows={data?.turnoverByRank || []} metric="invTurns" />
      </div>

      <div className="mb-6">
        <ChartContainer title="Inventory Analysis — GMROI by rank (annualized)">
          <p className="text-[10px] text-m-text-muted mb-2">
            Gross margin return on inventory $ by OVERALL.RANK. Green = Uniform Demand, orange = Variable. Click a bar
            to dig in.
          </p>
          <GmroiRankGroupChart
            rows={data?.gmroiByRank || []}
            onRank={(rank, demand) => go({ dash: "inventory", metric: "gmroi", rank: rank, demand: demand })}
          />
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <ChartContainer title="On Hand by Warehouse">
          <DonutChart
            rows={data?.onHandByWarehouse || []}
            format="qty"
            drilldownFor={(row) => ({ dash: "inventory", metric: "invOnHand", warehouse: row.label })}
          />
        </ChartContainer>
        <ChartContainer title="Value by Warehouse ($)">
          <DonutChart
            rows={data?.valueByWarehouse || []}
            format="money"
            drilldownFor={(row) => ({ dash: "inventory", metric: "invTotalValue", warehouse: row.label })}
          />
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartContainer title="Top 10 Products — OH by PROD#">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data?.topOh || []}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
                onClick={(e: any) => {
                  const prod =
                    e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                      ? e.activePayload[0].payload.prod
                      : "";
                  if (prod) go({ dash: "inventory", metric: "invOnHand", product: String(prod) });
                }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis type="number" tick={TICK} tickFormatter={(v) => compactQty(Number(v))} />
                <YAxis type="category" dataKey="prod" tick={TICK} width={110} interval={0} />
                <Tooltip formatter={(v: any) => compactQty(Number(v || 0))} />
                <Bar dataKey="value" name="On hand" fill="#d4a574" radius={[0, 4, 4, 0]} cursor="pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartContainer>
        <ChartContainer title="Top 10 Products — $ by PROD#">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data?.topValue || []}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
                onClick={(e: any) => {
                  const prod =
                    e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                      ? e.activePayload[0].payload.prod
                      : "";
                  if (prod) go({ dash: "inventory", metric: "invTotalValue", product: String(prod) });
                }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                <YAxis type="category" dataKey="prod" tick={TICK} width={110} interval={0} />
                <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                <Bar dataKey="value" name="Value" fill="#d4a574" radius={[0, 4, 4, 0]} cursor="pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartContainer>
      </div>
    </div>
  );
}
