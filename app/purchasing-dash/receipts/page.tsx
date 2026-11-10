"use client";
// @ts-nocheck

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import ExportButtons from "../../components/ExportButtons";
import KPICard from "../../components/KPICard";
import PurchasingFilters from "../../components/PurchasingFilters";
import { compactCount, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { usePurchasingQuery } from "../../lib/usePurchasingQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";
import { formatAsOf } from "../../lib/format/display";
import { NO_RECEIPT_DATA_LOADED } from "../../lib/receiptFeed";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

function kpiDays(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toFixed(1) + "d";
}

export default function PurchasingReceiptsPage() {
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

  const openPo = useCallback(
    (po: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("q");
      if (po) params.set("po", po);
      router.push("/purchasing-dash/open-pos" + (params.toString() ? "?" + params.toString() : ""));
    },
    [router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/purchasing/receipts" + query.suffix)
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
    return <DashPageSkeleton title="Receipts" kpis={4} charts={0} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Receipts</h1>
        <UiError error={error} />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const windows = data?.windows || {};
  const totals = data?.totals || {};
  const rows = data?.rows || [];
  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    rowItems.push(
      <tr
        key={row.poNum + "-" + i}
        className="border-b border-m-border/50 hover:bg-m-card/50 cursor-pointer"
        title="Click PO for lines and receipts"
        onClick={() => row.poNum && openPo(row.poNum)}
      >
        <td className="px-4 py-3">{row.recDate || "—"}</td>
        <td className="px-4 py-3 text-white">{row.poNum || "—"}</td>
        <td className="px-4 py-3">{row.rcvngNum || "—"}</td>
        <td className="px-4 py-3">{row.prod || "—"}</td>
        <td className="px-4 py-3">{row.qty == null ? "—" : compactQty(Number(row.qty))}</td>
        <td className="px-4 py-3">{kpiMoney(row.ext)}</td>
        <td className="px-4 py-3">{row.vendor}</td>
        <td className="px-4 py-3">{row.branch}</td>
        <td className="px-4 py-3">{row.whse}</td>
        <td className="px-4 py-3">{row.apInvoice || "—"}</td>
      </tr>
    );
  }
  const receiptFeedLoaded = data?.receiptFeedLoaded === true;
  const emptyRows = !rows.length ? (
    <p className="text-sm text-m-text-muted px-4 py-6">
      {receiptFeedLoaded ? "No receipts for this filter." : NO_RECEIPT_DATA_LOADED}
    </p>
  ) : null;
  const extraCount =
    Number(totals.matching || 0) > Number(totals.loaded || 0)
      ? " of " + Number(totals.matching || 0).toLocaleString("en-US")
      : "";

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Receipts</h1>
        <PurchasingFilters
          vendors={catalogs.vendors || []}
          buyers={catalogs.buyers || []}
          warehouses={catalogs.warehouses || []}
          vendor={query.vendor}
          buyer={query.buyer}
          warehouse={query.warehouse}
          showBuyer={false}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-4">
        {formatAsOf(windows.asOf)}. Click a PO to open its lines and receipts.
      </p>
      <p className="text-[11px] text-m-text-muted mb-6">{data?.ruleNote}</p>

      <form
        className="mb-6"
        onSubmit={(e) => {
          e.preventDefault();
          setParam("q", search.trim());
        }}
      >
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted max-w-sm">
          Search PO / product / rcvng#
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-m-accent normal-case tracking-normal"
          />
        </label>
      </form>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard title="MTD receipts" value={receiptFeedLoaded ? kpiCount(kpis.mtdCount) : NO_RECEIPT_DATA_LOADED} status={!receiptFeedLoaded} drilldown={receiptFeedLoaded ? { dash: "purchasing", metric: "poReceipts", period: "mtd" } : undefined} />
        <KPICard title="MTD received $" value={receiptFeedLoaded ? kpiMoney(kpis.mtdValue) : NO_RECEIPT_DATA_LOADED} status={!receiptFeedLoaded} drilldown={receiptFeedLoaded ? { dash: "purchasing", metric: "poReceivedYtd", period: "mtd" } : undefined} />
        <KPICard title="YTD receipts" value={receiptFeedLoaded ? kpiCount(kpis.ytdCount) : NO_RECEIPT_DATA_LOADED} status={!receiptFeedLoaded} drilldown={receiptFeedLoaded ? { dash: "purchasing", metric: "poReceipts", period: "ytd" } : undefined} />
        <KPICard title="YTD received $" value={receiptFeedLoaded ? kpiMoney(kpis.ytdValue) : NO_RECEIPT_DATA_LOADED} status={!receiptFeedLoaded} drilldown={receiptFeedLoaded ? { dash: "purchasing", metric: "poReceivedYtd", period: "ytd" } : undefined} />
        <KPICard title="Distinct POs" value={receiptFeedLoaded ? kpiCount(kpis.distinctPos) : NO_RECEIPT_DATA_LOADED} status={!receiptFeedLoaded} subtitle="YTD receipts" />
        <KPICard title="Avg PO → first receipt" value={receiptFeedLoaded ? kpiDays(kpis.avgLeadDays) : NO_RECEIPT_DATA_LOADED} status={!receiptFeedLoaded} subtitle="When both dates exist" />
      </div>

      <ChartContainer title="Receipts by month">
        <div className="h-64 mb-8">
          {!receiptFeedLoaded ? (
            <p className="text-sm text-m-text-muted">{NO_RECEIPT_DATA_LOADED}</p>
          ) : !(data?.monthly || []).length ? (
            <p className="text-sm text-m-text-muted">No monthly receipts.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="yearmonth" tick={TICK} />
                <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                <Bar dataKey="received" name="Received $" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </ChartContainer>

      {receiptFeedLoaded ? (
        <p className="text-xs text-m-text-muted mb-3">
          Showing {Number(totals.loaded || 0).toLocaleString("en-US")}
          {extraCount}{" "}
          receipt rows.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <p className="text-sm text-white font-medium">Receipt rows</p>
        <ExportButtons path="/api/purchasing/receipts" suffix={query.suffix} />
      </div>
      <ChartContainer title="Receipt rows">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Date</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">PO</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Rcvng#</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Product</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Qty</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Ext $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Vendor</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Branch</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Whse</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">AP invoice</th>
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
