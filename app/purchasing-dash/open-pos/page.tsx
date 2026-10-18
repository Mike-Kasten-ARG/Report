"use client";
// @ts-nocheck

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import PurchasingFilters from "../../components/PurchasingFilters";
import { compactMoney, compactQty } from "../../components/OpenOrderControls";
import { usePurchasingQuery } from "../../lib/usePurchasingQuery";
import ExportButtons from "../../components/ExportButtons";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { mapPoDetailLines } from "../../lib/poLineMap";
import { rowEntityKey, showTenantColumn } from "../../lib/tenantListColumn";

function moneyOrDash(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

export default function PurchasingOpenPosPage() {
  const query = usePurchasingQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(query.q || "");

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/purchasing/open-pos" + query.suffix)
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
  }, [query.suffix]);

  if (loading && !data) {
    return <DashPageSkeleton title="Open POs" kpis={4} charts={0} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Open POs</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const totals = data?.totals || {};
  const detail = data?.detail;
  const truncated = Number(totals.matching || 0) > Number(totals.loaded || 0);
  const rows = data?.rows || [];
  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowClass =
      "border-b border-m-border/50 hover:bg-m-card/50 cursor-pointer" + (query.po === row.poNum ? " bg-m-card" : "");
    rowItems.push(
      <tr
        key={rowEntityKey(row, row.poNum)}
        className={rowClass}
        title="Click for PO lines and receipts"
        onClick={() => setParam("po", row.poNum)}
      >
        {showTenantColumn(rows) ? <td className="px-4 py-3">{row.tenant}</td> : null}
        <td className="px-4 py-3 text-white">{row.poNum}</td>
        <td className="px-4 py-3">{row.vendor}</td>
        <td className="px-4 py-3">{row.buyer}</td>
        <td className="px-4 py-3">{row.branch}</td>
        <td className="px-4 py-3">{row.whse}</td>
        <td className="px-4 py-3">{row.poDate || "—"}</td>
        <td className="px-4 py-3">{moneyOrDash(row.totalValue)}</td>
        <td className="px-4 py-3">{moneyOrDash(row.openValue)}</td>
        <td className="px-4 py-3">{row.status || "—"}</td>
        <td className="px-4 py-3">{row.ageDays == null ? "—" : Number(row.ageDays).toFixed(0)}</td>
      </tr>
    );
  }
  const emptyRows = !rows.length ? <p className="text-sm text-m-text-muted px-4 py-6">No open POs for this filter.</p> : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Open POs</h1>
        <PurchasingFilters
          vendors={catalogs.vendors || []}
          buyers={catalogs.buyers || []}
          warehouses={catalogs.warehouses || []}
          vendor={query.vendor}
          buyer={query.buyer}
          warehouse={query.warehouse}
        />
      </div>
      <p className="text-[11px] text-m-text-muted mb-4">{data?.ruleNote}</p>

      <form
        className="mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          setParam("q", search.trim());
        }}
      >
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted max-w-sm">
          Search PO / vendor / buyer
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-m-accent normal-case tracking-normal"
            placeholder="PO number or vendor"
          />
        </label>
      </form>

      <p className="text-xs text-m-text-muted mb-3">
        {truncated
          ? "Showing " + Number(totals.loaded || 0).toLocaleString("en-US") + " of " + Number(totals.matching || 0).toLocaleString("en-US") + " open POs."
          : Number(totals.loaded || 0).toLocaleString("en-US") + " open POs · " + moneyOrDash(totals.openValue) + " open."}
        {" Click a row for lines and receipts."}
      </p>

      {detail && detail.header ? (
        <div className="bg-m-card rounded-lg p-5 border border-m-accent/40 mb-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <p className="text-[11px] uppercase tracking-widest text-m-accent font-semibold">PO {detail.header.poNum}</p>
              <p className="text-white text-sm mt-1">
                {detail.header.vendor} · {detail.header.buyer || "No buyer"} · {detail.header.branch} / {detail.header.whse}
              </p>
              <p className="text-xs text-m-text-muted mt-1">
                Dated {detail.header.poDate || "—"} · due {detail.header.dueDate || "—"} · status {detail.header.status || "—"} · open {moneyOrDash(detail.header.openValue)}
              </p>
            </div>
            <button
              type="button"
              className="text-xs text-m-text-muted hover:text-white"
              onClick={() => setParam("po", "")}
            >
              Close detail
            </button>
          </div>
          <ChartContainer title="Lines">
            <DataTable
              pageSize={15}
              columns={[
                { key: "prod", label: "Product" },
                { key: "prodDesc", label: "Description" },
                { key: "whse", label: "Whse" },
                { key: "qtyOrd", label: "Qty ord", format: (v) => (v == null ? "—" : compactQty(Number(v))) },
                { key: "qtyRcv", label: "Qty rcv", format: (v) => (v == null ? "—" : compactQty(Number(v))) },
                { key: "qtyOpen", label: "Qty open", format: (v) => (v == null ? "—" : compactQty(Number(v))) },
                { key: "ext", label: "Ext $", format: (v) => moneyOrDash(v) },
                { key: "complete", label: "Complete" },
              ]}
              data={mapPoDetailLines(detail.lines || [], { whse: detail.header.whse })}
            />
          </ChartContainer>
          <div className="mt-4">
            <ChartContainer title="Receipts">
              <DataTable
                pageSize={15}
                columns={[
                  { key: "recDate", label: "Date" },
                  { key: "rcvngNum", label: "Rcvng#" },
                  { key: "prod", label: "Product" },
                  { key: "qty", label: "Qty", format: (v) => (v == null ? "—" : compactQty(Number(v))) },
                  { key: "ext", label: "Ext $", format: (v) => moneyOrDash(v) },
                  { key: "apInvoice", label: "AP invoice" },
                ]}
                data={detail.receipts || []}
              />
            </ChartContainer>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <p className="text-sm text-white font-medium">Open purchase orders</p>
        <ExportButtons path="/api/purchasing/open-pos" suffix={query.suffix} />
      </div>
      <ChartContainer title="Open purchase orders">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                {showTenantColumn(rows) ? <th className="px-4 py-3 text-left text-m-text-muted font-medium">Tenant</th> : null}
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">PO</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Vendor</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Buyer</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Branch</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Whse</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">PO date</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Total $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Open $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Status</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Age</th>
              </tr>
            </thead>
            <tbody>{rowItems}</tbody>
          </table>
          {emptyRows}
        </div>
      </ChartContainer>
    </div>
  );
}
