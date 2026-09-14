"use client";
import { useEffect, useState } from "react";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import Drillable from "../../components/Drillable";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

export default function InvoiceDetail() {
  const { year, month, suffix } = useInvoiceQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/kpis${suffix}`)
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
  }, [year, month, suffix]);

  const fmt = (n: number) =>
    n != null ? "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 }) : "$0.00";

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Invoice Detail</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const monthly = data?.monthlyRevenue || [];

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Detail</h1>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <KPICard title="Revenue" value={fmt(data?.totalRevenue)} drilldown={{ metric: "totalRevenue" }} />
        <KPICard title="Invoices" value={data?.invoiceCount?.toLocaleString() || "0"} drilldown={{ metric: "invoiceCount" }} />
        <KPICard title="Avg Value" value={fmt(data?.avgInvoiceValue)} drilldown={{ metric: "avgInvoiceValue" }} />
        <KPICard title="GP %" value={data?.grossProfitPct ? data.grossProfitPct + "%" : "0%"} drilldown={{ metric: "grossProfit" }} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Invoice Forecast">
          <div className="h-64 overflow-x-auto">
            <div className="h-full flex items-end gap-1 px-4 min-w-max">
            {monthly.map((m: any, i: number) => {
              const maxVal = Math.max(...monthly.map((x: any) => x.revenue || 0), 1);
              return (
                <Drillable key={i} className="w-6 shrink-0 flex flex-col items-center" drilldown={{ metric: "invoices", period: m.month }}>
                  <div className="w-full bg-m-accent rounded-t" style={{ height: `${maxVal > 0 ? (m.revenue / maxVal) * 200 : 0}px` }}></div>
                  <span className="text-[10px] text-m-text-muted mt-1">{String(m.month).slice(2)}</span>
                </Drillable>
              );
            })}
            </div>
          </div>
        </ChartContainer>
        <ChartContainer title="Key Metrics Over Time">
          <div className="p-4 text-m-text-muted text-sm">
            <p>Revenue trend: {data?.revenueTrend || "N/A"}</p>
            <p>Invoice trend: {data?.invoiceTrend || "N/A"}</p>
            <p>Last updated: {new Date().toLocaleDateString()}</p>
          </div>
        </ChartContainer>
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Month-to-Month Comparison</h3>
        <DataTable
          columns={[
            { key: "month", label: "Month" },
            { key: "revenue", label: "Revenue", format: (v: number) => fmt(v) },
          ]}
          data={monthly}
          drilldown={(row) => ({ metric: "invoices", period: row.month })}
        />
      </div>
    </div>
  );
}
