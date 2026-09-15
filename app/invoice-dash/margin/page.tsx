"use client";
import { useEffect, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import { useDrillMenu } from "../../components/ContextMenu";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function compactMoney(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function money(n: unknown) {
  if (n == null || n === "") return "$0.00";
  const value = Number(n);
  if (Number.isNaN(value)) return "$0.00";
  return "$" + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pct(n: unknown) {
  const value = Number(n);
  if (n == null || Number.isNaN(value)) return "0.0%";
  return value.toFixed(1) + "%";
}

function TrendTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label}</p>
      <p className="text-[#c2185b]">Margin: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-green-400">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

export default function InvoiceMargin() {
  const { year, month, suffix } = useInvoiceQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/invoice/margin" + suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setError(d.error);
          setData(null);
        } else {
          setData(d);
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [year, month, suffix]);

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Margin Report</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const monthly = (data?.monthly || []).map((row: any) => ({
    ...row,
    label: String(row.month || "").slice(2),
    period: row.month,
  }));
  const vsLabel = data?.vsLabel || "LYTD";
  const span =
    data?.ytdStart && data?.ytdEnd ? data.ytdStart + " to " + data.ytdEnd : vsLabel === "LMTD" ? "selected month" : "YTD";

  const partyCols = [
    { key: "name", label: "Customer" },
    { key: "sales", label: "Sales $", format: (v: number) => money(v) },
    { key: "margin", label: "Margin $", format: (v: number) => money(v) },
    { key: "marginPct", label: "Margin %", format: (v: number) => pct(v) },
  ];
  const productCols = [
    { key: "product", label: "Product" },
    { key: "description", label: "Description" },
    { key: "sales", label: "Sales $", format: (v: number) => money(v) },
    { key: "margin", label: "Margin $", format: (v: number) => money(v) },
    { key: "marginPct", label: "Margin %", format: (v: number) => pct(v) },
  ];
  const attentionCols = [
    { key: "kind", label: "Type" },
    { key: "name", label: "Name" },
    { key: "margin", label: "Margin $", format: (v: number) => money(v) },
    { key: "marginLy", label: "LY margin $", format: (v: number) => money(v) },
    { key: "drop", label: "Drop vs " + vsLabel, format: (v: number) => money(v) },
    { key: "marginPct", label: "Margin %", format: (v: number) => pct(v) },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Margin Report</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Gross profit from invoice headers (inv_net_gp_dollar / mdse_amt) for {span}. Product ranks use line GP. Click a
        row or KPI for invoice detail.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard
          title="Sales $ YTD"
          value={money(data?.salesYtd)}
          subtitle={span}
          drilldown={{ metric: "totalRevenue" }}
        />
        <KPICard
          title="Margin $ YTD"
          value={money(data?.marginYtd)}
          trend={data?.marginTrend}
          trendUp={data?.marginTrendUp}
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard
          title="Margin % YTD"
          value={pct(data?.marginPctYtd)}
          trend={data?.marginPctTrend}
          trendUp={data?.marginPctTrendUp}
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard
          title="Margin $ MTD"
          value={money(data?.marginMtd)}
          subtitle={data?.mtdStart && data?.mtdEnd ? data.mtdStart + " to " + data.mtdEnd : "MTD"}
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard
          title="Margin % MTD"
          value={pct(data?.marginPctMtd)}
          subtitle="Same GP% formula as Overview"
          drilldown={{ metric: "grossProfit" }}
        />
      </div>

      <ChartContainer title="Monthly margin $ and %">
        <p className="text-[10px] text-m-text-muted px-2 mb-2">Click a month for raw invoices</p>
        {monthly.length === 0 ? (
          <p className="text-sm text-m-text-muted px-4">No monthly margin data for this filter.</p>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={monthly}
                onClick={(e: any) => {
                  const period =
                    e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                      ? e.activePayload[0].payload.period
                      : "";
                  if (period) go({ metric: "invoices", period: period });
                }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={TICK} interval={Math.max(0, Math.floor(monthly.length / 12) - 1)} />
                <YAxis yAxisId="m" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} width={56} />
                <YAxis yAxisId="p" orientation="right" tick={TICK} tickFormatter={(v) => Number(v).toFixed(0) + "%"} width={44} />
                <Tooltip content={<TrendTooltip />} />
                <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                <Bar yAxisId="m" dataKey="margin" name="Margin $" fill="#c2185b" radius={[3, 3, 0, 0]} cursor="pointer" />
                <Line yAxisId="p" type="monotone" dataKey="marginPct" name="Margin %" stroke="#22c55e" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartContainer>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8 mb-8">
        <div className="bg-m-card rounded-lg p-5 border border-m-border">
          <h3 className="text-sm font-medium text-m-text-muted mb-4">Top customers by margin $</h3>
          <DataTable
            columns={partyCols}
            data={data?.topCustomers || []}
            pageSize={10}
            drilldown={(row) => (row.cust ? { metric: "invoices", cust: row.cust } : null)}
          />
        </div>
        <div className="bg-m-card rounded-lg p-5 border border-m-border">
          <h3 className="text-sm font-medium text-m-text-muted mb-4">Bottom customers by margin $</h3>
          <DataTable
            columns={partyCols}
            data={data?.bottomCustomers || []}
            pageSize={10}
            drilldown={(row) => (row.cust ? { metric: "invoices", cust: row.cust } : null)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-m-card rounded-lg p-5 border border-m-border">
          <h3 className="text-sm font-medium text-m-text-muted mb-4">Top products by margin $</h3>
          <DataTable
            columns={productCols}
            data={data?.topProducts || []}
            pageSize={10}
            drilldown={(row) => (row.product ? { metric: "lines", product: row.product } : null)}
          />
        </div>
        <div className="bg-m-card rounded-lg p-5 border border-m-border">
          <h3 className="text-sm font-medium text-m-text-muted mb-4">Bottom products by margin $</h3>
          <DataTable
            columns={productCols}
            data={data?.bottomProducts || []}
            pageSize={10}
            drilldown={(row) => (row.product ? { metric: "lines", product: row.product } : null)}
          />
        </div>
      </div>

      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-1">Needs attention</h3>
        <p className="text-[10px] text-m-text-muted mb-4">
          Biggest margin $ drops versus {vsLabel}. Click a customer for invoices or a product for invoice lines.
        </p>
        {(data?.needsAttention || []).length === 0 ? (
          <p className="text-sm text-m-text-muted">No margin drops versus {vsLabel} for this filter.</p>
        ) : (
          <DataTable
            columns={attentionCols}
            data={data.needsAttention}
            pageSize={12}
            drilldown={(row) => {
              if (row.kind === "product" && row.key) return { metric: "lines", product: row.key };
              if (row.key) return { metric: "invoices", cust: row.key };
              return null;
            }}
          />
        )}
      </div>
    </div>
  );
}
