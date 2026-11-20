"use client";
// @ts-nocheck

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ChartContainer from "../../components/ChartContainer";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import ExportButtons from "../../components/ExportButtons";
import PurchasingFilters from "../../components/PurchasingFilters";
import { compactCount, compactMoney } from "../../components/OpenOrderControls";
import { usePurchasingQuery } from "../../lib/usePurchasingQuery";
import { vendorRollupPeriodLabels } from "../../lib/purchasingQuery";
import { UiError } from "../../components/UiStates";
import { NO_RECEIPT_DATA_LOADED } from "../../lib/receiptFeed";

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

function pctLabel(rate: any) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}

export default function PurchasingVendorsPage() {
  const query = usePurchasingQuery();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const openVendor = useCallback(
    (vendor: string) => {
      const params = new URLSearchParams();
      if (query.year) params.set("year", query.year);
      if (query.month) params.set("month", query.month);
      if (query.branch) params.set("branch", query.branch);
      if (query.warehouse) params.set("warehouse", query.warehouse);
      if (vendor) params.set("vendor", vendor);
      router.push("/purchasing-dash/open-pos" + (params.toString() ? "?" + params.toString() : ""));
    },
    [query.branch, query.month, query.warehouse, query.year, router]
  );

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch("/api/purchasing/vendors" + query.suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else {
          setData(d);
          setError(null);
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [query.suffix]);

  useEffect(() => {
    retry();
  }, [retry]);

  if (error && !data) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Vendors</h1>
        <UiError title="" error={error} onRetry={retry} />
      </div>
    );
  }

  if (loading && !data) {
    return <DashPageSkeleton title="Vendors" kpis={4} tables={1} />;
  }

  const catalogs = data?.catalogs || {};
  const rows = data?.rows || [];
  const period = vendorRollupPeriodLabels(data?.kpiLabel);
  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowFeedLoaded = row.receiptFeedLoaded === true;
    const lead = !rowFeedLoaded
      ? NO_RECEIPT_DATA_LOADED
      : row.avgLeadDays == null
        ? "—"
        : Number(row.avgLeadDays).toFixed(1) + "d";
    rowItems.push(
      <tr
        key={row.vendor}
        className="border-b border-m-border/50 hover:bg-m-card/50 cursor-pointer"
        title="Open this vendor POs"
        onClick={() => openVendor(row.vendor)}
      >
        <td className="px-4 py-3 text-white">{row.vendor}</td>
        <td className="px-4 py-3">{kpiCount(row.openCount)}</td>
        <td className="px-4 py-3">{kpiMoney(row.openValue)}</td>
        <td className="px-4 py-3">{kpiMoney(row.orderedYtd)}</td>
        <td className="px-4 py-3">{rowFeedLoaded ? kpiMoney(row.receivedYtd) : NO_RECEIPT_DATA_LOADED}</td>
        <td className="px-4 py-3">{lead}</td>
        <td className="px-4 py-3">{pctLabel(row.pctComplete)}</td>
        <td className="px-4 py-3">{kpiCount(row.overdueOpens)}</td>
      </tr>
    );
  }
  const emptyRows = !rows.length ? <p className="text-sm text-m-text-muted px-4 py-6">No vendor rollup for this filter.</p> : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Vendors</h1>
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
      <p className="text-[11px] text-m-text-muted mb-6">{data?.ruleNote}</p>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <p className="text-sm text-white font-medium">Vendor purchasing rollup</p>
        <ExportButtons path="/api/purchasing/vendors" suffix={query.suffix} />
      </div>
      <ChartContainer title="Vendor purchasing rollup">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Vendor</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Open POs</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Open $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">{period.orderedHeader}</th>
                <th
                  className="px-4 py-3 text-left text-m-text-muted font-medium"
                  title={period.receivedTooltip}
                >
                  {period.receivedHeader}
                </th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Avg lead</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">% complete</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Overdue opens</th>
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
