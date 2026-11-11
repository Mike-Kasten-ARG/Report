"use client";
// @ts-nocheck

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ChartContainer from "../../components/ChartContainer";
import ExportButtons from "../../components/ExportButtons";
import KPICard from "../../components/KPICard";
import PurchasingFilters from "../../components/PurchasingFilters";
import { compactCount, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { usePurchasingQuery } from "../../lib/usePurchasingQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

function qtyOpenCell(value: any) {
  if (value == null || !Number.isFinite(Number(value)) || !(Number(value) > 0)) return "—";
  return compactQty(Number(value));
}

function openDollarsOf(row: any) {
  const line = Number(row && row.openLineValue);
  if (Number.isFinite(line) && line > 0) return line;
  return row && row.openValue;
}

export default function PurchasingLateInboundPage() {
  const query = usePurchasingQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const openPo = useCallback(
    (po: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (po) params.set("po", po);
      router.push("/purchasing-dash/open-pos" + (params.toString() ? "?" + params.toString() : ""));
    },
    [router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/purchasing/late-inbound" + query.suffix)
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
    return <DashPageSkeleton title="Late inbound" kpis={4} charts={0} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Late inbound</h1>
        <UiError error={error} />
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const totals = data?.totals || {};
  const truncated = Number(totals.matching || 0) > Number(totals.loaded || 0);
  const loadedSubtitle = truncated ? "Capped list" : "All matching";
  const rows = data?.rows || [];
  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const openAmt = openDollarsOf(row);
    rowItems.push(
      <tr
        key={row.poNum}
        className="border-b border-m-border/50 hover:bg-m-card/50 cursor-pointer"
        title="Click for PO detail"
        onClick={() => openPo(row.poNum)}
      >
        <td className="px-4 py-3 text-white">{row.poNum}</td>
        <td className="px-4 py-3">{row.vendor}</td>
        <td className="px-4 py-3">{row.buyer}</td>
        <td className="px-4 py-3">{row.whse}</td>
        <td className="px-4 py-3">{row.dueDate || "—"}</td>
        <td className="px-4 py-3">{row.whyLate || "—"}</td>
        <td className="px-4 py-3">{row.ageDays == null ? "—" : Number(row.ageDays).toFixed(0)}</td>
        <td className="px-4 py-3">{qtyOpenCell(row.qtyOpen)}</td>
        <td className="px-4 py-3">{kpiMoney(openAmt)}</td>
        <td className="px-4 py-3">{row.products || "—"}</td>
        <td className="px-4 py-3">{row.status || "—"}</td>
      </tr>
    );
  }
  const emptyRows = !rows.length ? <p className="text-sm text-m-text-muted px-4 py-6">No late inbound POs for this filter.</p> : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Late inbound</h1>
        <PurchasingFilters
          vendors={catalogs.vendors || []}
          buyers={catalogs.buyers || []}
          warehouses={catalogs.warehouses || []}
          vendor={query.vendor}
          buyer={query.buyer}
          warehouse={query.warehouse}
        />
      </div>
      <div className="mb-6">
        <p className="text-[11px] text-m-text-muted">{data?.ruleNote}</p>
        {Number(data?.zeroOpenExcluded || 0) > 0 ? (
          <p className="text-[11px] text-m-text-muted mt-2">
            {Number(data.zeroOpenExcluded).toLocaleString("en-US")} open-status POs show $0 header open. They are left off this list until that dollars and status pair is reconciled. They are not stock still due.
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        <KPICard
          title="Late open POs"
          value={kpiCount(totals.matching)}
          valueClassName="text-orange-400"
          subtitle={
            Number(totals.pastPromise || 0) > 0 || Number(totals.agedNoDue || 0) > 0
              ? Number(totals.pastPromise || 0).toLocaleString("en-US") +
                " past promise · " +
                Number(totals.agedNoDue || 0).toLocaleString("en-US") +
                " aged with no promise date. $0 header open is not included."
              : "Open dollars past a promise date, or aged 14+ days when that date is blank. $0 header open is not included."
          }
          drilldown={{ dash: "purchasing", metric: "poLateInbound" }}
        />
        <KPICard
          title="Open $ still due"
          value={kpiMoney(totals.openValue)}
          subtitle="Header open dollars still due. $0 header open is excluded."
          drilldown={{ dash: "purchasing", metric: "poLateInbound" }}
        />
        <KPICard
          title="Rows loaded"
          value={kpiCount(totals.loaded)}
          subtitle={loadedSubtitle}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <p className="text-sm text-white font-medium">Open POs / lines still due</p>
        <ExportButtons path="/api/purchasing/late-inbound" suffix={query.suffix} />
      </div>
      <ChartContainer title="Open POs / lines still due">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">PO</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Vendor</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Buyer</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Whse</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Due</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Why late</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Age</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Qty open</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Open $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Products</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Status</th>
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
