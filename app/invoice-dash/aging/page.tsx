"use client";
import { useEffect, useState } from "react";
import KPICard from "../../components/KPICard";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

export default function InvoiceAging() {
  const { year, month, suffix } = useInvoiceQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/aging${suffix}`)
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
        <h1 className="text-2xl font-bold text-white mb-6">Invoice Aging</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Aging</h1>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <KPICard title="Current" value={fmt(data?.current)} subtitle="0-30 days past due" />
        <KPICard title="31-60 Days" value={fmt(data?.d31_60)} />
        <KPICard title="61-90 Days" value={fmt(data?.d61_90)} />
        <KPICard title="90+ Days" value={fmt(data?.d90_plus)} />
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <p className="text-m-text-muted text-sm">
          Aging uses invoice header due date and merchandise amount. There is no paid/open flag in the current mapping, so every invoice with a due date is included.
        </p>
      </div>
    </div>
  );
}
