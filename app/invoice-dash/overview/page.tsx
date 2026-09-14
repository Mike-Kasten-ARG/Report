"use client";
import { useEffect, useState } from "react";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

export default function InvoiceOverview() {
  const { year, month, suffix } = useInvoiceQuery();
  const [kpis, setKpis] = useState<any>(null);
  const [sales, setSales] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      fetch(`/api/kpis${suffix}`).then((r) => r.json()),
      fetch(`/api/sales${suffix}`).then((r) => r.json()),
    ])
      .then(([k, s]) => {
        if (k?.error) {
          setError(k.error);
          setKpis(null);
          setSales([]);
        } else if (s?.error) {
          setError(s.error);
          setKpis(null);
          setSales([]);
        } else {
          setKpis(k);
          setSales(Array.isArray(s) ? s : s.data || []);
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
        <h1 className="text-2xl font-bold text-white mb-6">Invoice Overview</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Overview</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard
          title="Total Revenue"
          value={fmt(kpis?.totalRevenue)}
          subtitle="Sum of nte_invoice_h.mdse_amt"
          trend={kpis?.revenueTrend}
          trendUp={kpis?.revenueTrendUp}
        />
        <KPICard title="Invoice Count" value={kpis?.invoiceCount?.toLocaleString() || "0"} trend={kpis?.invoiceTrend} trendUp={kpis?.invoiceTrendUp} />
        <KPICard title="Avg Invoice Value" value={fmt(kpis?.avgInvoiceValue)} />
        <KPICard title="Active Customers" value={kpis?.activeCustomers?.toLocaleString() || "0"} />
        <KPICard title="Gross Profit %" value={kpis?.grossProfitPct ? kpis.grossProfitPct + "%" : "0%"} />
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">What Total Revenue is summing</h3>
        <DataTable
          columns={[
            { key: "label", label: "Source" },
            { key: "amount", label: "Amount", format: (v: number) => fmt(v) },
            { key: "used", label: "Used for Total Revenue" },
          ]}
          data={[
            {
              label: "nte_invoice_h.mdse_amt (merchandise, one row per invoice)",
              amount: kpis?.comparisons?.mdse_amt ?? kpis?.totalRevenue,
              used: "Yes",
            },
            {
              label: "nte_invoice_h.inv_amount (invoice total incl. freight/tax/misc)",
              amount: kpis?.comparisons?.inv_amount,
              used: "No",
            },
            {
              label: 'nte_invoice_d."LINE.EXT" (line price extension)',
              amount: kpis?.comparisons?.line_ext,
              used: "No",
            },
          ]}
        />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Sales Trend by Salesman">
          <div className="h-64 flex items-end gap-2 px-4">
            {sales.slice(0, 10).map((s: any, i: number) => (
              <div key={i} className="flex-1 flex flex-col items-center">
                <div className="w-full bg-m-accent rounded-t" style={{ height: `${Math.min((s.total / (sales[0]?.total || 1)) * 200, 200)}px` }}></div>
                <span className="text-xs text-m-text-muted mt-2 truncate w-full text-center">{s.salesman || s.label}</span>
                <span className="text-xs text-white">{fmt(s.total)}</span>
              </div>
            ))}
          </div>
        </ChartContainer>
        <ChartContainer title="Monthly Revenue">
          <div className="h-64 flex items-end gap-1 px-4">
            {(kpis?.monthlyRevenue || []).slice(0, 12).map((m: any, i: number) => {
              const maxVal = Math.max(...(kpis?.monthlyRevenue || []).map((x: any) => x.revenue || 0));
              return (
                <div key={i} className="flex-1 flex flex-col items-center">
                  <div className="w-full bg-green-500/70 rounded-t" style={{ height: `${maxVal > 0 ? (m.revenue / maxVal) * 200 : 0}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1">{m.month}</span>
                </div>
              );
            })}
          </div>
        </ChartContainer>
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Sales by Salesman</h3>
        <DataTable
          columns={[
            { key: "salesman", label: "Salesman" },
            { key: "total", label: "Total Sales", format: (v: number) => fmt(v) },
            { key: "count", label: "Invoice Count" },
            { key: "avg", label: "Avg Invoice", format: (v: number) => fmt(v) },
          ]}
          data={sales}
        />
      </div>
    </div>
  );
}
