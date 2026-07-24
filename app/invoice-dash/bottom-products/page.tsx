"use client";
import { useEffect, useState } from "react";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";

export default function BottomProducts() {
  const [products, setProducts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/products?sort=bottom&limit=10").then((r) => r.json()),
      fetch("/api/vendors?sort=bottom&limit=10").then((r) => r.json()),
    ])
      .then(([p, v]) => {
        setProducts(p.data || p || []);
        setVendors(v.data || v || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const fmt = (n: number) => n != null ? "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 }) : "$0.00";

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div></div>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Bottom Products</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Bottom 10 Products">
          <div className="h-64 flex items-end gap-2 px-4">
            {products.slice(0, 10).map((p: any, i: number) => {
              const maxVal = Math.max(...products.slice(0, 10).map((x: any) => x.total || 0));
              return (
                <div key={i} className="flex-1 flex flex-col items-center">
                  <div className="w-full bg-red-500/70 rounded-t" style={{ height: `${maxVal > 0 ? (p.total / maxVal) * 200 : 0}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{p.product || p.label}</span>
                </div>
              );
            })}
          </div>
        </ChartContainer>
        <ChartContainer title="Bottom 10 Vendors">
          <div className="h-64 flex items-end gap-2 px-4">
            {vendors.slice(0, 10).map((v: any, i: number) => {
              const maxVal = Math.max(...vendors.slice(0, 10).map((x: any) => x.total || 0));
              return (
                <div key={i} className="flex-1 flex flex-col items-center">
                  <div className="w-full bg-red-400/50 rounded-t" style={{ height: `${maxVal > 0 ? (v.total / maxVal) * 200 : 0}px` }}></div>
                  <span className="text-xs text-m-text-muted mt-1 truncate w-full text-center">{v.vendor || v.label}</span>
                </div>
              );
            })}
          </div>
        </ChartContainer>
      </div>
      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Bottom Products Detail</h3>
        <DataTable columns={[{ key: "product", label: "Product" }, { key: "total", label: "Total Sales", format: (v: number) => fmt(v) }, { key: "quantity", label: "Qty" }]} data={products} />
      </div>
    </div>
  );
}