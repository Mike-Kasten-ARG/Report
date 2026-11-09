"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import ExportButtons from "../../components/ExportButtons";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { useDrillMenu } from "../../components/ContextMenu";
import KPICard from "../../components/KPICard";
import TenantChartLegend from "../../components/charts/TenantChartLegend";
import { FilterSelect, compactCount, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { useOpenOrderQuery } from "../../lib/useOpenOrderQuery";
import {
  clipCombinedLabel,
  combinedChartFill,
  combinedChartKey,
  combinedChartLabel,
  withRowTenant,
} from "../../lib/combinedChartLabel";
import { formatSeasonalSalesmanLabel } from "../../lib/seasonalSalesmanLabel";
import {
  ZERO_PRICE_NOTE,
  backorderDrillExportSuffix,
  formatWriterLabel,
  reconcileBackorderFilterSelection,
  salesmanFilterValue,
  writerFilterValue,
} from "../../lib/backorderReport";
import { UiError } from "../../components/UiStates";
import ProductExclusionNote from "../../components/ProductExclusionNote";
import type { DrilldownQuery } from "../../lib/drilldown";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const BAR_FILL = "#c2185b";

function money(n: number) {
  return "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function daysLabel(n: number) {
  const v = Number(n || 0);
  if (!v) return "0\u00a0days";
  return v.toFixed(v >= 10 ? 0 : 1) + "\u00a0days";
}

function baseDrill(extra: Partial<DrilldownQuery> = {}): DrilldownQuery {
  return Object.assign({ dash: "orders" as const, metric: "lines", status: "Back Order", bo: "1" }, extra);
}

function drillExportSuffix(suffix: string) {
  return backorderDrillExportSuffix(suffix);
}

function RankedBars({
  title,
  rows,
}: {
  title: string;
  rows: Array<{
    displayLabel: string;
    chartKey: string;
    dollars: number;
    tenant?: string;
    tenantTag?: string;
    salesmanValue?: string;
    writerValue?: string;
  }>;
}) {
  const { go } = useDrillMenu();
  return (
    <ChartContainer title={title}>
      {!rows.length ? (
        <p className="text-sm text-m-text-muted">No backorder lines for this filter.</p>
      ) : (
        <div style={{ height: Math.max(220, rows.length * 40) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
              <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
              <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
              <YAxis type="category" dataKey="displayLabel" tick={TICK} width={168} interval={0} />
              <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
              <Bar
                dataKey="dollars"
                fill={BAR_FILL}
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={(item: any) => {
                  const row = item?.payload || item;
                  if (!row) return;
                  go(
                    withRowTenant(
                      baseDrill({
                        salesman: row.salesmanValue,
                        writer: row.writerValue,
                      }),
                      row
                    )
                  );
                }}
              >
                {rows.map(function (row) {
                  return <Cell key={row.chartKey} fill={combinedChartFill(row, BAR_FILL)} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <TenantChartLegend rows={rows} />
    </ChartContainer>
  );
}

export default function BackorderReportPage() {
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
    fetch("/api/open-orders/backorders" + query.suffix)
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

  const salesmanOptions = Array.isArray(data?.salesmanOptions) ? data.salesmanOptions : [];
  const writerOptions = Array.isArray(data?.writers) ? data.writers : [];
  const currentWriter = reconcileBackorderFilterSelection({
    selected: query.writer,
    catalog: writerOptions,
  });
  const currentSalesman = reconcileBackorderFilterSelection({
    selected: query.salesman,
    catalog: salesmanOptions,
  });

  useEffect(() => {
    if (!data) return;
    const params = new URLSearchParams(searchParams.toString());
    let dirty = false;
    if ((query.writer || "") && !currentWriter) {
      params.delete("writer");
      dirty = true;
    }
    if ((query.salesman || "") && !currentSalesman) {
      params.delete("salesman");
      dirty = true;
    }
    if (!dirty) return;
    const qs = params.toString();
    router.replace(qs ? pathname + "?" + qs : pathname);
  }, [
    currentSalesman,
    currentWriter,
    data,
    pathname,
    query.salesman,
    query.writer,
    router,
    searchParams,
  ]);

  if (loading && !data) {
    return <DashPageSkeleton title="Backorder Report" kpis={6} charts={2} tables={2} />;
  }

  if (error) {
    return <UiError title="Backorder Report" error={error} />;
  }

  const kpis = data?.kpis || {};

  const salesmanRows = (Array.isArray(data?.salesmen) ? data.salesmen : []).map(function (row: any) {
    const displayLabel = formatSeasonalSalesmanLabel({
      code: row.code || row.salesman,
      name: row.name,
      tenantTag: row.tenant || row.tenantTag,
    });
    return Object.assign({}, row, {
      displayLabel: clipCombinedLabel(displayLabel, 22),
      fullLabel: displayLabel,
      chartKey: combinedChartKey(row, row.code || row.salesman || ""),
      salesmanValue: salesmanFilterValue(row),
      writerValue: currentWriter || undefined,
    });
  });

  const writerRows = (Array.isArray(data?.linesByWriter) ? data.linesByWriter : []).map(function (row: any) {
    const body = formatWriterLabel({ initials: row.writer || row.id, name: row.name });
    const displayLabel = combinedChartLabel(row, body);
    return Object.assign({}, row, {
      displayLabel: clipCombinedLabel(displayLabel, 22),
      fullLabel: displayLabel,
      chartKey: combinedChartKey(row, row.writer || row.id || ""),
      writerValue: writerFilterValue(row),
      salesmanValue: currentSalesman || undefined,
    });
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-white">Backorder Report</h1>
        <div className="flex flex-wrap items-end gap-3">
          <ExportButtons
            path="/api/drilldown/export"
            suffix={drillExportSuffix(query.suffix)}
            csvLabel="Export CSV"
            xlsxLabel="Export Excel"
          />
          <FilterSelect
            title="Salesperson"
            value={currentSalesman}
            options={salesmanOptions}
            allLabel="All salespeople"
            onChange={(v) => setParam("salesman", v)}
          />
          <FilterSelect
            title="Writer"
            value={currentWriter}
            options={writerOptions}
            allLabel="All writers"
            onChange={(v) => setParam("writer", v)}
          />
        </div>
      </div>

      <ProductExclusionNote exclusions={data?.excludedTenants} className="text-[11px] leading-snug text-m-text-muted -mt-2 mb-4" />

      <div className="flex flex-wrap items-center gap-2 mb-6">
        <span
          className="inline-flex items-center rounded-full border border-m-border bg-m-card px-3 py-1 text-xs text-m-text-muted"
          title={ZERO_PRICE_NOTE}
        >
          zero-price lines: {compactCount(kpis.zeroPriceLines || 0)}
        </span>
        <p className="text-xs text-m-text-muted max-w-3xl" title={ZERO_PRICE_NOTE}>
          Dollars are QTY.BO × NET.PRICE. PRICE is ignored (pack-factor / per-UOM).
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard
          title="BO lines"
          value={compactCount(kpis.lines || 0)}
          drilldown={baseDrill()}
        />
        <KPICard
          title="BO qty"
          value={compactQty(kpis.qty || 0)}
          drilldown={baseDrill()}
        />
        <KPICard
          title="BO $"
          value={compactMoney(kpis.dollars || 0)}
          exactValue={money(kpis.dollars || 0)}
          subtitle={"zero-price lines: " + compactCount(kpis.zeroPriceLines || 0)}
          drilldown={baseDrill()}
        />
        <KPICard
          title="Orders with BO"
          value={compactCount(kpis.orders || 0)}
          drilldown={baseDrill()}
        />
        <KPICard
          title="Avg age"
          value={daysLabel(kpis.avgAge || 0)}
          subtitle="Age of orders that still have a backorder line"
          drilldown={baseDrill()}
        />
        <KPICard
          title="Not On PO"
          value={compactCount(kpis.notOnPoLines || 0)}
          subtitle={compactMoney(kpis.notOnPoDollars || 0) + " · " + compactQty(kpis.notOnPoQty || 0) + " units"}
          drilldown={baseDrill({ nopo: "1" })}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <RankedBars title="Backorders by Salesperson" rows={salesmanRows} />
        <RankedBars title="Backorders by Order Writer" rows={writerRows} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-m-card rounded-lg p-5 border border-m-border">
          <h3 className="text-sm font-medium text-m-text-muted mb-4">By Salesperson</h3>
          <DataTable
            viewId="open-order-backorders-salesman"
            filename="backorders-by-salesperson"
            columns={[
              { key: "fullLabel", label: "Salesperson" },
              { key: "lines", label: "BO lines" },
              { key: "qty", label: "BO qty" },
              { key: "dollars", label: "BO $", format: (v: number) => money(v) },
              { key: "orders", label: "Orders" },
              { key: "avgAge", label: "Avg age", format: (v: number) => daysLabel(v), className: "whitespace-nowrap" },
              { key: "zeroPriceLines", label: "Zero-price" },
            ]}
            data={salesmanRows}
            drilldown={(row) =>
              withRowTenant(
                baseDrill({
                  salesman: salesmanFilterValue(row),
                  writer: currentWriter || undefined,
                }),
                row
              )
            }
          />
        </div>
        <div className="bg-m-card rounded-lg p-5 border border-m-border">
          <h3 className="text-sm font-medium text-m-text-muted mb-4">By Order Writer</h3>
          <DataTable
            viewId="open-order-backorders-writer"
            filename="backorders-by-writer"
            columns={[
              { key: "fullLabel", label: "Order Writer" },
              { key: "lines", label: "BO lines" },
              { key: "qty", label: "BO qty" },
              { key: "dollars", label: "BO $", format: (v: number) => money(v) },
              { key: "orders", label: "Orders" },
              { key: "avgAge", label: "Avg age", format: (v: number) => daysLabel(v), className: "whitespace-nowrap" },
              { key: "zeroPriceLines", label: "Zero-price" },
            ]}
            data={writerRows}
            drilldown={(row) =>
              withRowTenant(
                baseDrill({
                  writer: writerFilterValue(row),
                  salesman: currentSalesman || undefined,
                }),
                row
              )
            }
          />
        </div>
      </div>
    </div>
  );
}
