"use client";
import { useEffect, useState } from "react";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import Drillable from "../../components/Drillable";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

export default function ShipVia() {
  const { year, month, suffix } = useInvoiceQuery();
  const [shipVia, setShipVia] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/shipvia${suffix}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setError(d.error);
          setShipVia([]);
        } else {
          setShipVia(Array.isArray(d) ? d : d.data || []);
        }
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
        <h1 className="text-2xl font-bold text-white mb-6">Ship Via Breakdown</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const maxTotal = Math.max(...shipVia.map((s: any) => Number(s.total) || 0), 1);

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Ship Via Breakdown</h1>
      <div className="mb-8">
        <ChartContainer title="Ship Via Distribution">
          <div className="flex flex-col gap-3 px-2 py-2">
            {shipVia.map((s: any, i: number) => {
              const amount = Number(s.total) || 0;
              return (
                <Drillable key={i} className="flex items-center gap-3" drilldown={{ metric: "invoices", shipVia: s.ship_via || s.label }}>
                  <span className="w-40 shrink-0 text-sm text-m-text truncate" title={s.ship_via}>
                    {s.ship_via || s.label}
                  </span>
                  <div className="flex-1 h-7 bg-m-dark rounded overflow-hidden">
                    <div className="h-full bg-m-accent rounded" style={{ width: `${(amount / maxTotal) * 100}%` }} />
                  </div>
                  <span className="w-28 shrink-0 text-sm text-white text-right">{fmt(amount)}</span>
                </Drillable>
              );
            })}
          </div>
        </ChartContainer>
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Ship Via Summary</h3>
        <DataTable
          columns={[
            { key: "ship_via", label: "Ship Via" },
            { key: "total", label: "Merchandise Amount", format: (v: number) => fmt(v) },
            { key: "count", label: "Invoice Count" },
          ]}
          data={shipVia}
          drilldown={(row) => ({ metric: "invoices", shipVia: row.ship_via })}
        />
      </div>
    </div>
  );
}
