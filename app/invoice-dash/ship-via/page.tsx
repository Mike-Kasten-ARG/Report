"use client";
import { useEffect, useState } from "react";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";

export default function ShipVia() {
  const [shipVia, setShipVia] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/shipvia")
      .then((r) => r.json())
      .then((d) => { setShipVia(d.data || d || []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const fmt = (n: number) => n != null ? "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 }) : "$0.00";

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div></div>;

  const total = shipVia.reduce((sum: number, s: any) => sum + (Number(s.total) || 0), 0);

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Ship Via Breakdown</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Ship Via Distribution">
          <div className="flex flex-wrap gap-4 justify-center p-4">
            {shipVia.map((s: any, i: number) => {
              const pct = total > 0 ? ((Number(s.total) / total) * 100).toFixed(1) : "0";
              const colors = ["bg-m-accent", "bg-green-500", "bg-blue-500", "bg-yellow-500", "bg-purple-500", "bg-pink-500", "bg-orange-500"];
              return (
                <div key={i} className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${colors[i % colors.length]}`} />
                  <span className="text-sm text-m-text">{s.ship_via || s.label}: {pct}%</span>
                </div>
              );
            })}
          </div>
        </ChartContainer>
        <ChartContainer title="Ship Via Summary">
          <div className="p-4">
            <DataTable
              columns={[
                { key: "ship_via", label: "Ship Via" },
                { key: "total", label: "Total", format: (v: number) => fmt(v) },
                { key: "count", label: "Count" },
              ]}
              data={shipVia}
              pageSize={5}
            />
          </div>
        </ChartContainer>
      </div>
    </div>
  );
}
