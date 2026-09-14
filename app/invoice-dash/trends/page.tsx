"use client";
import { useEffect, useState } from "react";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import Drillable from "../../components/Drillable";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

export default function InvoiceTrends() {
  const { year, month, suffix } = useInvoiceQuery();
  const [trends, setTrends] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/trends${suffix}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else setTrends(d);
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
        <h1 className="text-2xl font-bold text-white mb-6">Invoice Trends</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const topOrders = trends?.topOrders || [];
  const bottomOrders = trends?.bottomOrders || [];
  const yoy = trends?.yearOverYear || [];

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Trends</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Top Sales per Invoice">
          <div className="h-64 flex items-end gap-2 px-4">
            {topOrders.slice(0, 10).map((o: any, i: number) => {
              const maxVal = Math.max(...topOrders.slice(0, 10).map((x: any) => x.amount || 0), 1);
              return (
                <Drillable key={i} className="flex-1 flex flex-col items-center" drilldown={{ metric: "lines", invoice: String(o.order) }}>
                  <div className="w-full bg-green-500/70 rounded-t" style={{ height: `${(o.amount / maxVal) * 200}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{o.order}</span>
                </Drillable>
              );
            })}
          </div>
        </ChartContainer>
        <ChartContainer title="Bottom Sales per Invoice">
          <div className="h-64 flex items-end gap-2 px-4">
            {bottomOrders.slice(0, 10).map((o: any, i: number) => {
              const maxVal = Math.max(...bottomOrders.slice(0, 10).map((x: any) => x.amount || 0), 1);
              return (
                <Drillable key={i} className="flex-1 flex flex-col items-center" drilldown={{ metric: "lines", invoice: String(o.order) }}>
                  <div className="w-full bg-red-500/70 rounded-t" style={{ height: `${(o.amount / maxVal) * 200}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{o.order}</span>
                </Drillable>
              );
            })}
          </div>
        </ChartContainer>
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Year over Year Variance (current year + previous 2)</h3>
        <DataTable
          columns={[
            { key: "year", label: "Year" },
            { key: "revenue", label: "Revenue", format: (v: number) => fmt(v) },
            { key: "change", label: "YoY Change" },
          ]}
          data={yoy}
          drilldown={(row) => ({ metric: "invoices", period: String(row.year) })}
        />
      </div>
    </div>
  );
}
