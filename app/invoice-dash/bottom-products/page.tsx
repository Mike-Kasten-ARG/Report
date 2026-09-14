"use client";
import { useEffect, useState } from "react";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import Drillable from "../../components/Drillable";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

export default function BottomProducts() {
  const { year, month, suffix } = useInvoiceQuery();
  const [products, setProducts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const join = suffix ? `${suffix}&` : "?";
    setLoading(true);
    setError(null);
    Promise.all([
      fetch(`/api/products${join}sort=bottom&limit=10`).then((r) => r.json()),
      fetch(`/api/vendors${join}sort=bottom&limit=10`).then((r) => r.json()),
    ])
      .then(([p, v]) => {
        if (p?.error || v?.error) {
          setError(p?.error || v?.error);
          setProducts([]);
          setVendors([]);
        } else {
          setProducts(Array.isArray(p) ? p : p.data || []);
          setVendors(Array.isArray(v) ? v : v.data || []);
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
        <h1 className="text-2xl font-bold text-white mb-6">Bottom Products</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Bottom Products</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Bottom 10 Products">
          <div className="h-64 flex items-end gap-2 px-4">
            {products.slice(0, 10).map((p: any, i: number) => {
              const maxVal = Math.max(...products.slice(0, 10).map((x: any) => Number(x.total) || 0), 1);
              return (
                <Drillable key={i} className="flex-1 flex flex-col items-center" drilldown={{ metric: "lines", product: p.product || p.label }}>
                  <div className="w-full bg-red-500/70 rounded-t" style={{ height: `${(Number(p.total) / maxVal) * 200}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{p.product || p.label}</span>
                </Drillable>
              );
            })}
          </div>
        </ChartContainer>
        <ChartContainer title="Bottom 10 Vendors">
          <div className="h-64 flex items-end gap-2 px-4">
            {vendors.slice(0, 10).map((v: any, i: number) => {
              const maxVal = Math.max(...vendors.slice(0, 10).map((x: any) => Number(x.total) || 0), 1);
              return (
                <Drillable key={i} className="flex-1 flex flex-col items-center" drilldown={{ metric: "lines", vendor: v.vendor || v.label }}>
                  <div className="w-full bg-red-400/50 rounded-t" style={{ height: `${(Number(v.total) / maxVal) * 200}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{v.vendor || v.label}</span>
                </Drillable>
              );
            })}
          </div>
        </ChartContainer>
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Bottom Products Detail</h3>
        <DataTable
          columns={[
            { key: "product", label: "Product" },
            { key: "description", label: "Description" },
            { key: "total", label: "Total Sales", format: (v: number) => fmt(v) },
            { key: "quantity", label: "Qty" },
          ]}
          data={products}
          drilldown={(row) => ({ metric: "lines", product: row.product })}
        />
      </div>
    </div>
  );
}
