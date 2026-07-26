"use client";
import { useEffect, useState } from "react";
import ChartContainer from "../../components/ChartContainer";
import KPICard from "../../components/KPICard";
import DataTable from "../../components/DataTable";

export default function InvoiceTrends() {
  const [trends, setTrends] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/trends")
      .then((r) => r.json())
      .then((d) => { setTrends(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const fmt = (n: number) => n != null ? "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 }) : "$0.00";

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div></div>;

  const topOrders = trends?.topOrders || [];
  const yoy = trends?.yearOverYear || [];

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Trends</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Top Sales per Order">
          <div className="h-64 flex items-end gap-2 px-4">
            {topOrders.slice(0, 10).map((o: any, i: number) => {
              const maxVal = Math.max(...topOrders.slice(0, 10).map((x: any) => x.amount || 0));
              return (
                <div key={i} className="flex-1 flex flex-col items-center">
                  <div className="w-full bg-green-500/70 rounded-t" style={{ height: `${maxVal > 0 ? (o.amount / maxVal) * 200 : 0}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{o.order}</span>
                </div>
              );
            })}
          </div>
        </ChartContainer>
        <ChartContainer title="Bottom Sales per Order">
          <div className="h-64 flex items-end gap-2 px-4">
            {topOrders.slice(-10).map((o: any, i: number) => {
              const bottomSlice = topOrders.slice(-10);
              const maxVal = Math.max(...bottomSlice.map((x: any) => x.amount || 0));
              return (
                <div key={i} className="flex-1 flex flex-col items-center">
                  <div className="w-full bg-red-500/70 rounded-t" style={{ height: `${maxVal > 0 ? (o.amount / maxVal) * 200 : 0}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{o.order}</span>
                </div>
              );
            })}
          </div>
        </ChartContainer>
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Year over Year Variance</h3>
        <DataTable columns={[{ key: "year", label: "Year" }, { key: "revenue", label: "Revenue", format: (v: number) => fmt(v) }, { key: "change", label: "YoY Change" }]} data={yoy} />
      </div>
    </div>
  );
}
